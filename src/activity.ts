import { STORAGE_KEYS } from "./config";
import { copy } from "./copy";
import type { Diff, Json, PlanEntry, PromptSection, Step, Store, ToolStep } from "./host";
import { boundedValue, clean, cleanToolTitle, cut, exactToolKind, extractCommandTitle, extractSearchTitle, extractToolDiffs, extractToolSummary, fields,
  formatMcpToolName, formatWebSearchTitle, humanizeToolName, isGenericCommandTitle, isGenericMcpTitle, isGenericToolTitle,
  isMessageTool, isNativeTool, isPlaceholderToolName, isProxiedMcpTool, isQuestionTool, isSubagentTool, isSwarmTool, isWebSearchName,
  namedBuzzCall, proxiedBuzzCall, sanitizeImageText, shorterOutput, swarmTool, swarmToolTitle, tailKept, webSearchQuery, type Output } from "./tools";
export { cut, cutTail, isWebSearchName } from "./tools";
export type { Diff, PlanEntry, PromptSection, Step } from "./host";

type PromptAuthor = { eventId?: string; authorPubkey?: string; author?: string };
export type Turn = PromptAuthor & {
  id: string; at: number; endedAt?: number; nativeSessionId?: string; asked: string; sections?: PromptSection[];
  newSession?: boolean; error?: string; context?: { used: number; size: number }; steps: Step[];
  outcome: "working" | "done" | "stopped" | "failed" | "unknown";
};
export type Conversation = { key: string; where: string; conversation: boolean; at: number; trimmed?: true; turns: Turn[] };
export type ActivityEvent =
  | ({ type: "start"; where?: string; conversation: boolean; asked: string; newSession?: boolean } & PromptAuthor)
  | { type: "prompt"; sections: PromptSection[] }
  | { type: "session"; id: string }
  | { type: "update"; data: Json }
  | ({ type: "steer"; asked: string; sections?: PromptSection[] } & PromptAuthor)
  | { type: "posted"; text: string; messageId?: string }
  | { type: "notice"; severity: "info" | "warning" | "error"; title: string; description?: string }
  | { type: "finish"; outcome: "done" | "stopped" | "failed"; error?: string; terminalizeSubagents?: boolean; keepCommands?: boolean }
  | { type: "forget" };

export const CONVERSATION_LIMIT = 30;
const settled = new Set(["completed", "failed", "cancelled"]);
const empty: readonly Conversation[] = [];
const maxStored = 1000000;
const trim = (v: unknown) => typeof v === "string" ? v.trim() || undefined : undefined;
const bound = (v: unknown, limit: number) => cut(trim(v) ?? "", limit);
const detail = (v: unknown) => typeof v === "string" ? v : JSON.stringify(v, null, 2);
const isText = (b: Json): b is { type: "text"; text: string } => b?.type === "text" && typeof b.text === "string";
const author = ({ eventId, authorPubkey, author }: PromptAuthor) => ({ ...(eventId && { eventId }), ...(authorPubkey && { authorPubkey }), ...(author && { author }) });
function notice(severity: unknown, title: unknown, description: unknown, at: number): Step | undefined {
  const label = bound(title, 1024), body = bound(description, 4096);
  if (label) return { kind: "notice", severity: severity === "warning" || severity === "error" ? severity : "info", title: label, ...(body && { description: body }), at };
}

export function parsePromptSections(text: string): PromptSection[] {
  const sections: PromptSection[] = [], loose: string[] = [], lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!, tag = /^<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/.exec(line)?.[1];
    if (!tag || tag === "owner-section" || tag === "plugin-section") loose.push(line);
    else {
      const end = lines.indexOf(`</${tag}>`, i + 1);
      if (end < 0) { loose.push(`<${tag}>`, ...lines.slice(i + 1)); break; }
      sections.push({ tag, body: lines.slice(i + 1, end).join("\n") });
      i = end;
    }
  }
  const rest = loose.join("\n").trim();
  if (rest) sections.push({ tag: "text", body: rest });
  return sections;
}

const nonEmpty = (v: unknown) => typeof v === "string" && v.length > 0 ? v : undefined;
const isEmptyCommandField = (v: unknown) => v === "" || v == null;
function rawCommandText(raw: unknown) {
  const obj = fields(raw);
  if (!obj) return;
  const combined = nonEmpty(obj.combinedOutput) ?? nonEmpty(obj.combined_output);
  if (combined !== undefined) return sanitizeImageText(combined);
  const stdout = nonEmpty(obj.stdout), stderr = nonEmpty(obj.stderr);
  const cleanOut = stdout !== undefined ? sanitizeImageText(stdout) : undefined;
  const cleanErr = stderr !== undefined ? sanitizeImageText(stderr) : undefined;
  if (cleanOut !== undefined && cleanErr !== undefined) return cleanOut.endsWith("\n") ? cleanOut + cleanErr : cleanOut + "\n" + cleanErr;
  return cleanOut ?? cleanErr;
}
function isExitMetaOnly(raw: unknown) {
  const obj = fields(raw);
  if (!obj) return false;
  const keys = Object.keys(obj);
  return keys.length > 0 && keys.every(k =>
    k === "exitCode" || k === "exit_code"
    || (k === "combinedOutput" || k === "combined_output" || k === "stdout" || k === "stderr") && isEmptyCommandField(obj[k]));
}

function renderContent(blocks: Json[]) {
  const lines: string[] = [], diffs: Diff[] = [];
  let cutAny = false;
  for (const b of blocks) {
    if (b?.type === "session") continue;
    if (b?.type === "diff" && typeof b.newText === "string") {
      diffs.push({ path: typeof b.path === "string" ? b.path : "", ...(typeof b.oldText === "string" && { oldText: b.oldText }), newText: b.newText });
      continue;
    }
    const v = b?.type === "content" ? b.content : undefined;
    if (v?.type === "image") lines.push(copy.activity.image);
    else if (isText(v)) {
      const unwrapped = v.text.includes("```")
        ? v.text.trimStart().match(/^\x60{3}[^\n]*\n([\s\S]*?)\n?\x60{3}\s*$/)?.[1] ?? v.text
        : v.text;
      lines.push(sanitizeImageText(unwrapped));
    } else { const bounded = boundedValue(b); lines.push(detail(bounded.value)); cutAny ||= bounded.cut; }
  }
  const output = tailKept(lines.join("\n"));
  output.cut ||= cutAny;
  return { diffs, output };
}
function displayOutput(data: Json, kind?: string, content?: Output) {
  let raw = data.rawOutput;
  if (fields(raw) && !Object.keys(raw).length) raw = undefined;
  let plainDone = false, plainVal: Output | undefined;
  const plain = () => {
    if (!plainDone) {
      plainDone = true;
      plainVal = typeof data.output === "string" ? tailKept(sanitizeImageText(data.output)) : undefined;
    }
    return plainVal;
  };
  const fromContent = content?.text ? content : undefined;
  const fallback = () => {
    if (fromContent) return fromContent;
    const p = plain();
    return p?.text ? p : undefined;
  };
  if (kind === "execute") {
    const cmdText = rawCommandText(raw);
    if (cmdText !== undefined) return tailKept(cmdText);
    const fb = fallback();
    if (fb) return fb;
    if (raw === undefined || isExitMetaOnly(raw)) return;
  } else if (raw === undefined) {
    const p = plain();
    return p?.text ? p : fromContent ?? p;
  } else if (isExitMetaOnly(raw)) {
    const fb = fallback();
    if (fb) return fb;
  }
  const bounded = boundedValue(raw);
  return { text: detail(bounded.value), cut: bounded.cut };
}
function pathsFrom({ locations, content, rawInput, rawOutput }: Json) {
  if (locations === null || Array.isArray(locations) && !locations.length) return [];
  const seen = new Set<string>();
  const add = (p: unknown) => {
    if (seen.size < 20 && typeof p === "string" && p.trim()) seen.add(p);
  };
  if (Array.isArray(locations)) for (const r of locations) { add(r?.path); if (seen.size >= 20) break; }
  if (seen.size < 20 && Array.isArray(content)) for (const r of content) { if (r?.type === "diff") add(r.path); if (seen.size >= 20) break; }
  if (seen.size < 20) {
    const ri = fields(rawInput);
    if (ri) { add(ri.path); add(ri.Path); add(ri.filePath); add(ri.file_path); add(ri.AbsolutePath); add(ri.TargetFile); }
  }
  if (seen.size < 20) {
    const ro = fields(rawOutput);
    if (ro) { add(ro.path); add(ro.Path); add(ro.filePath); add(ro.file_path); add(ro.AbsolutePath); add(ro.TargetFile); }
  }
  if (seen.size) return [...seen];
}

const genericWeb = (label?: string) => !label || /^(?:(?:run|running|ran)\s+)?(?:web[\s_-]?search|search_web|search the web|searched|searching)\??:?$/i.test(label.trim());
function presentation(step: ToolStep, name: string | undefined, title: string | undefined, kind: string | undefined, previous: string | undefined, command: string | undefined, data: Json, externalMcp = false): { title?: string; kind?: string } {
  const genericTool = copy.activity.tool, prior = step.name, specific = prior !== genericTool && !isPlaceholderToolName(prior), rawInput = data.rawInput;
  if (step.swarmTool) {
    const update = swarmToolTitle(step.swarmTool, rawInput);
    return specific && update.title === swarmToolTitle(step.swarmTool, undefined).title ? { kind: update.kind } : update;
  }
  if (isQuestionTool(name, title, externalMcp)) return { title: copy.activity.question };
  if (!externalMcp && (isWebSearchName(name) || !name && (isWebSearchName(cleanToolTitle(title))
      || previous === "fetch" && (prior !== genericTool && genericWeb(prior) || prior.startsWith("Web search: ") || kind === "search")))) {
    if (title && !genericWeb(title)) return { title, kind: "fetch" };
    if (prior !== genericTool && !genericWeb(prior)) return { kind: "fetch" };
    const q = clean(rawInput?.query) ?? clean(rawInput?.Query);
    return { title: q ? formatWebSearchTitle(q) : "Web search", kind: "fetch" };
  }
  const q = !name && webSearchQuery(title, kind ?? step.toolKind, data.locations ?? step.paths, rawInput);
  if (q) return { title: formatWebSearchTitle(q), kind: "fetch" };
  if (prior.startsWith("Web search: ") && title && /^search(?:ed|ing)\??$/i.test(title)) return { kind: "fetch" };
  const mcp = formatMcpToolName(name, title, rawInput);
  if (mcp) {
    if (title && !isGenericMcpTitle(title) && !isGenericCommandTitle(title)) return { title };
    return { title: !specific || isGenericMcpTitle(prior) ? mcp : undefined };
  }
  if (name && exactToolKind(name) === "execute" && name.toLowerCase() !== "manage_task" || title && isGenericCommandTitle(title) || step.toolKind === "execute") {
    const summary = extractToolSummary(rawInput) ?? clean(rawInput?.ToolSummary) ?? clean(rawInput?.description) ?? clean(rawInput?.Description);
    return { title: command ?? (title && !isGenericCommandTitle(title) ? title : summary ? cut(summary, 240) : !specific ? "Run command" : undefined) };
  }
  if (title && !isGenericToolTitle(title)) return { title };
  const search = [name, title].find(v => v && exactToolKind(v) === "search") ?? (prior === "Grep" ? "grep" : prior === "files" ? "glob" : undefined);
  if (search) return { title: !specific || prior === "Grep" || prior === "files" ? extractSearchTitle(search, rawInput) : undefined };
  const id = name ?? title;
  return { title: id && !specific ? humanizeToolName(id) : undefined };
}

const LEAK_MARKER = "The following is a <SYSTEM_MESSAGE>";
const LEAK_CLOSE = "</SYSTEM_MESSAGE>";
const LEAK_INNER_TAG = "<SYSTEM_MESSAGE>";
const LEAK_MAX_BUF = 65_536;
const LEAK_OPENERS_WITH_NL = [
  "\r\nuser\r\n" + LEAK_MARKER,
  "\r\nuser\n" + LEAK_MARKER,
  "\nuser\r\n" + LEAK_MARKER,
  "\nuser\n" + LEAK_MARKER,
];
const LEAK_OPENERS_START = [
  "user\r\n" + LEAK_MARKER,
  "user\n" + LEAK_MARKER,
];
const LEAK_MAX_OPENER = LEAK_OPENERS_WITH_NL[0]!.length;

function extractLeakedDescription(body: string) {
  const inner = body.indexOf(LEAK_INNER_TAG);
  const raw = (inner >= 0 ? body.slice(inner + LEAK_INNER_TAG.length) : body).trim();
  if (!raw) return "";
  if (raw.startsWith("[Message]")) {
    const contentAt = raw.indexOf(" content=");
    if (contentAt >= 0) return raw.slice(contentAt + 9).trim();
  }
  return raw;
}
function findLeakOpener(text: string, from: number, allowStart: boolean) {
  let cursor = from;
  for (;;) {
    const markerAt = text.indexOf(LEAK_MARKER, cursor);
    if (markerAt < 0) return;
    let uEnd = markerAt;
    if (uEnd > from && text.charCodeAt(uEnd - 1) === 10) {
      uEnd--;
      if (uEnd > from && text.charCodeAt(uEnd - 1) === 13) uEnd--;
      const uStart = uEnd - 4;
      if (uStart >= from && text.slice(uStart, uEnd) === "user") {
        if (uStart === from && allowStart) return { start: uStart, end: markerAt + LEAK_MARKER.length };
        if (uStart > from && text.charCodeAt(uStart - 1) === 10) {
          const nlStart = uStart - 1 > from && text.charCodeAt(uStart - 2) === 13 ? uStart - 2 : uStart - 1;
          return { start: nlStart, end: markerAt + LEAK_MARKER.length };
        }
      }
    }
    cursor = markerAt + 1;
  }
}
function partialLeakPrefixAt(text: string, allowStart: boolean) {
  const min = Math.max(0, text.length - (LEAK_MAX_OPENER - 1));
  for (let i = min; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    const openers = i === 0 && allowStart
      ? (ch === 10 || ch === 13 ? LEAK_OPENERS_WITH_NL : LEAK_OPENERS_START)
      : (ch === 10 || ch === 13 ? LEAK_OPENERS_WITH_NL : undefined);
    if (!openers) continue;
    const suffix = text.slice(i);
    if (openers.some(op => suffix.length < op.length && op.startsWith(suffix))) return i;
  }
  return -1;
}
export type LeakScannerState =
  | { mode: "text"; held: string; heldBlank: boolean; atStart: boolean; afterLeak: boolean }
  | { mode: "block"; buf: string; total: number; tail: string; at: number };
export const createLeakScanner = (): LeakScannerState => ({ mode: "text", held: "", heldBlank: false, atStart: true, afterLeak: false });
export function stepLeakScanner(
  initial: LeakScannerState,
  chunk: string,
  at: number,
  openText: () => boolean,
  onText: (text: string, stripLeadingNl: boolean) => boolean,
  onNotice?: (body: string, noticeAt: number) => boolean,
  maxBuf = LEAK_MAX_BUF,
) {
  let state = initial, rest = chunk, emitted = false;
  while (rest.length > 0) {
    if (state.mode === "block") {
      const probe = state.tail + rest;
      const closeAt = probe.indexOf(LEAK_CLOSE);
      if (closeAt < 0) {
        if (state.buf.length < maxBuf) state.buf += rest.slice(0, maxBuf - state.buf.length);
        state.total += rest.length;
        state.tail = probe.slice(-(LEAK_CLOSE.length - 1));
        rest = "";
        break;
      }
      const addLen = closeAt - state.tail.length;
      if (addLen < 0) {
        const keep = state.total + addLen;
        if (keep < state.buf.length) state.buf = state.buf.slice(0, Math.max(0, keep));
      } else if (addLen > 0 && state.buf.length < maxBuf) {
        state.buf += rest.slice(0, Math.min(addLen, maxBuf - state.buf.length));
      }
      if (onNotice?.(state.buf, state.at)) emitted = true;
      rest = probe.slice(closeAt + LEAK_CLOSE.length);
      state = { mode: "text", held: "", heldBlank: false, atStart: true, afterLeak: true };
      continue;
    }
    const { held, heldBlank, atStart, afterLeak } = state;
    const combined = held + rest;
    rest = "";
    const open = findLeakOpener(combined, 0, atStart);
    if (open) {
      if (open.start > 0) {
        const before = heldBlank && !openText() ? combined.slice(Math.min(held.length, open.start), open.start) : combined.slice(0, open.start);
        if (onText(before, afterLeak)) emitted = true;
      }
      state = { mode: "block", buf: "", total: 0, tail: "", at };
      rest = combined.slice(open.end);
      continue;
    }
    const partialAt = partialLeakPrefixAt(combined, atStart);
    if (partialAt < 0) {
      const out = heldBlank && !openText() ? combined.slice(held.length) : combined;
      if (onText(out, afterLeak)) emitted = true;
      state = { mode: "text", held: "", heldBlank: false, atStart: !openText() && atStart && !out.trim(), afterLeak: afterLeak && !out.trim() };
      break;
    }
    if (partialAt > 0) {
      const before = heldBlank && !openText() ? combined.slice(Math.min(held.length, partialAt), partialAt) : combined.slice(0, partialAt);
      if (onText(before, afterLeak)) emitted = true;
      const tail = combined.slice(partialAt);
      const blank = !openText() && !tail.trim();
      state = { mode: "text", held: tail, heldBlank: blank, atStart: blank && atStart, afterLeak: afterLeak && !before.trim() };
    } else {
      const blank = !openText() && !combined.trim();
      state = { mode: "text", held: combined, heldBlank: blank, atStart, afterLeak };
    }
  }
  return { state, emitted };
}

const leakScanners = new WeakMap<Turn, LeakScannerState>();
const hasOpenText = (steps: readonly Step[]) => {
  const prev = steps.at(-1);
  return prev?.kind === "text" && !prev.posted;
};
function pushMessageText(steps: Step[], chunk: string, at: number, stripLeadingNl: boolean) {
  if (!chunk) return false;
  const prev = steps.at(-1);
  if (prev?.kind === "text" && !prev.posted) {
    prev.text += chunk;
    return true;
  }
  const normalized = stripLeadingNl ? chunk.replace(/^(?:\r?\n)+/, "") : chunk;
  if (!normalized.trim()) return false;
  steps.push({ kind: "text", text: normalized, at });
  return true;
}
function pushLeakedNotice(steps: Step[], body: string, at: number) {
  const desc = extractLeakedDescription(body);
  const item = notice("info", copy.activity.systemMessage, desc || undefined, at);
  if (!item) return false;
  steps.push(item);
  return true;
}
function feedLeakScanner(turn: Turn, chunk: string, at: number) {
  const { state, emitted } = stepLeakScanner(
    leakScanners.get(turn) ?? createLeakScanner(),
    chunk,
    at,
    () => hasOpenText(turn.steps),
    (text, stripLeadingNl) => pushMessageText(turn.steps, text, at, stripLeadingNl),
    (body, noticeAt) => pushLeakedNotice(turn.steps, body, noticeAt),
  );
  leakScanners.set(turn, state);
  return emitted;
}
function flushLeakScanner(turn: Turn, at: number, drop = false) {
  const state = leakScanners.get(turn);
  if (!state) return false;
  let emitted = false;
  if (state.mode === "block") {
    emitted = pushLeakedNotice(turn.steps, state.buf, state.at);
  } else if (state.held && !(state.heldBlank && !hasOpenText(turn.steps))) {
    emitted = pushMessageText(turn.steps, state.held, at, state.afterLeak);
  }
  if (drop) leakScanners.delete(turn);
  else leakScanners.set(turn, createLeakScanner());
  return emitted;
}

type StepMeta = { code?: number; proxied?: boolean; longRunning?: boolean; question?: boolean; nativeDiffs?: boolean; toolName?: string };
const stepMeta = new WeakMap<ToolStep, StepMeta>();
const metaFor = (step: ToolStep) => {
  let meta = stepMeta.get(step);
  if (!meta) { meta = {}; stepMeta.set(step, meta); }
  return meta;
};
const TEXT_EXIT_FAILURE_RE = /^[ \t]*(?:error:[ \t]*)?(?:(?:command|process)[ \t]+)?exit(?:ed)?(?:[ \t]+with)?[ \t]+code[ \t]+[1-9]\d*\.?[ \t]*\r?$/im;
type TerminalOutcome = Exclude<Turn["outcome"], "working">;
const terminalStatus: Record<TerminalOutcome, "completed" | "cancelled" | "failed"> = {
  done: "completed",
  stopped: "cancelled",
  failed: "failed",
  unknown: "cancelled",
};
const isActiveTool = (s: Step): s is ToolStep =>
  s.kind === "tool" && (s.status === "pending" || s.status === "in_progress" || s.status === "running");
function terminalizeSteps(turn: Turn, outcome: TerminalOutcome, at?: number, terminalizeSubagents = false, keepCommands = false) {
  const status = terminalStatus[outcome];
  for (const s of turn.steps) {
    if (!isActiveTool(s)) continue;
    const meta = stepMeta.get(s), isMcp = !!(s.mcp || meta?.proxied);
    if (outcome === "done" && !isMcp && (s.subagent || s.swarm || s.toolKind === "execute" || meta?.longRunning || meta?.question)) continue;
    if ((outcome === "stopped" || outcome === "failed") && !terminalizeSubagents && !isMcp && (s.subagent || s.swarm)) continue;
    if (outcome === "failed" && keepCommands && !isMcp && s.toolKind === "execute") continue;
    s.status = status;
    if (at !== undefined) s.completedAt ??= at;
  }
}
type PlanStep = Extract<Step, { kind: "plan" }>;
const planSteps = new WeakMap<Turn, PlanStep>();
const settledJson = new WeakMap<Turn, string>();
function append(turn: Turn, tools: Map<string, ToolStep>, data: Json, at: number) {
  const { sessionUpdate: kind, content, rawInput } = data, { steps } = turn;
  const get = (id: string, name: string, fresh = false) => {
    let step = tools.get(id);
    if (!step || fresh && settled.has(step.status)) {
      const occ = step ? (step.occ ?? 0) + 1 : undefined;
      step = { kind: "tool", id, ...(occ !== undefined && { occ }), name, status: "pending", at };
      tools.set(id, step);
      steps.push(step);
    }
    return step;
  };
  if (kind === "agent_message_chunk") {
    if (!isText(content) || !content.text) return false;
    return feedLeakScanner(turn, content.text, at);
  }
  if (kind === "agent_thought_chunk") {
    if (!isText(content) || !content.text) return false;
    flushLeakScanner(turn, at);
    const prev = steps.at(-1);
    if (prev?.kind === "thought") prev.text += content.text;
    else if (content.text.trim()) steps.push({ kind: "thought", text: content.text, at });
    else return false;
    return true;
  }
  if (kind === "usage_update") {
    if (!Number.isFinite(data.used) || !Number.isFinite(data.size)) return false;
    turn.context = { used: data.used, size: data.size };
    return true;
  }
  if (kind === "notice") {
    flushLeakScanner(turn, at);
    const item = notice(data.severity, data.title, data.description, at);
    if (!item) return false;
    steps.push(item);
    return true;
  }
  if (kind === "plan" || kind === "plan_update") {
    if (!Array.isArray(data.entries)) return false;
    flushLeakScanner(turn, at);
    const entries: PlanEntry[] = data.entries.flatMap(r => {
      const c = r && typeof r === "object" ? bound(r.content, 1024) : "";
      return c ? [{ content: c, status: bound(r.status, 64) || "pending" }] : [];
    });
    if (!entries.length) return false;
    const lastStep = steps.at(-1);
    const plan = lastStep?.kind === "plan" ? lastStep
      : planSteps.get(turn) ?? steps.find((s): s is PlanStep => s.kind === "plan");
    if (plan) { plan.entries = entries; planSteps.set(turn, plan); }
    else { const created: PlanStep = { kind: "plan", entries, at }; steps.push(created); planSteps.set(turn, created); }
    return true;
  }
  if (kind === "compaction_update" || kind === "compaction_summary_chunk") {
    if (typeof data.compactionId !== "string" || !data.compactionId) return false;
    flushLeakScanner(turn, at);
    const step = get("compaction:" + data.compactionId, copy.activity.compaction);
    if (kind === "compaction_summary_chunk") {
      step.status = "in_progress";
      if (isText(content)) step.result = (step.result ?? "") + content.text;
    } else {
      step.status = settled.has(data.status) ? (data.status === "completed" ? "completed" : "failed") : "in_progress";
      if (settled.has(step.status)) step.completedAt ??= at;
      const parts: string[] = Array.isArray(data.summary) ? data.summary.filter(isText).map(b => b.text) : [];
      if (typeof data.error === "string" && data.error) parts.push(data.error);
      if (parts.length) step.result = parts.join("\n");
    }
    return true;
  }
  if (kind !== "tool_call" && kind !== "tool_call_update" || typeof data.toolCallId !== "string" || !data.toolCallId) return false;
  flushLeakScanner(turn, at);
  const step = get(data.toolCallId, copy.activity.tool, kind === "tool_call");
  const name = trim(data.name), title = trim(data.title), rawKind = trim(data.kind);
  const command = extractCommandTitle(rawInput, data.rawOutput), previous = step.toolKind;
  const inferred = rawKind ?? previous ?? (command ? "execute" : exactToolKind(name ?? title ?? ""));
  if (inferred) step.toolKind = inferred;
  const meta = metaFor(step);
  if (name) meta.toolName = name;
  else if (!meta.toolName && title) meta.toolName = title;
  if (data._meta?.is_mcp_tool_call === true) step.mcp = true;
  if (isProxiedMcpTool(name, title) ||
    typeof rawInput?.ServerName === "string" && rawInput.ServerName.trim() &&
    typeof rawInput?.ToolName === "string" && rawInput.ToolName.trim()) {
    meta.proxied = true;
  }
  const externalMcp = !!(step.mcp || meta.proxied);
  if (externalMcp) {
    delete step.subagent;
    delete step.swarm;
    delete step.swarmTool;
    delete meta.longRunning;
    delete meta.question;
  }
  const swarm = swarmTool(name, title, externalMcp);
  if (swarm) step.swarmTool = swarm;
  if (isSwarmTool(name, title, externalMcp)) { step.swarmTool ??= "swarm"; step.swarm = step.subagent = true; }
  else if (!externalMcp && isSubagentTool(name, title)) step.subagent = true;
  else if (isNativeTool("schedule", name, title, step.toolKind, externalMcp) || isNativeTool("run_workflow", name, title, step.toolKind, externalMcp)) meta.longRunning = true;
  else if (isQuestionTool(name, title, externalMcp)) meta.question = true;
  const buzz = isProxiedMcpTool(name, title) ? proxiedBuzzCall(rawInput) : undefined;
  if (buzz ? isMessageTool(buzz.tool)
    : !!name && isMessageTool(namedBuzzCall(name, rawInput)?.tool) ||
      !!title && isMessageTool(namedBuzzCall(cleanToolTitle(title), rawInput)?.tool)) step.messageTool = true;
  const display = presentation(step, name, title, rawKind, previous, command, data, externalMcp);
  if (display.title) step.name = display.title;
  if (display.kind) step.toolKind = display.kind;
  const raw = fields(data.rawOutput), code = raw?.exitCode ?? raw?.exit_code;
  if (Number.isInteger(code)) meta.code = code;
  if (typeof data.status === "string") step.status = data.status;
  if (step.toolKind === "execute" && step.status === "completed" && meta.code) step.status = "failed";
  if (rawInput !== undefined) step.input = detail(rawInput);
  const paths = pathsFrom(data);
  if (paths?.length) step.paths = paths; else if (paths) delete step.paths;
  const parsed = Array.isArray(content) && content.length ? renderContent(content) : undefined;
  if (parsed?.diffs.length) {
    step.diffs = parsed.diffs;
    meta.nativeDiffs = true;
  } else if (!meta.nativeDiffs && rawInput !== undefined) {
    const toolName = name ?? meta.toolName ?? title ?? "";
    const fallback = extractToolDiffs(toolName, rawInput)
      ?? (!externalMcp && step.toolKind === "edit"
        ? extractToolDiffs(
          /^write\b/i.test(toolName) || fields(rawInput)?.EmptyFile === true ? "write_file" : "edit_file",
          rawInput,
        )
        : undefined);
    if (fallback?.length) step.diffs = fallback;
  }
  const result = displayOutput(data, step.toolKind, parsed?.output);
  if (result) { step.result = result.text; if (result.cut) step.outputCut = true; else delete step.outputCut; }
  if (step.toolKind === "execute" && step.status === "completed" && meta.code === undefined && step.result && TEXT_EXIT_FAILURE_RE.test(step.result)) {
    step.status = "failed";
  }
  if (settled.has(step.status)) step.completedAt ??= at;
  return true;
}

const shortenKeys = new Set("asked text body input title description path oldText newText error content".split(" "));
function maxShrinkableLen(turn: Turn) {
  let maxLen = turn.asked.length;
  if (turn.error && turn.error.length > maxLen) maxLen = turn.error.length;
  if (turn.sections) for (const sec of turn.sections) if (sec.body.length > maxLen) maxLen = sec.body.length;
  for (const s of turn.steps) {
    switch (s.kind) {
      case "asked":
        if (s.text.length > maxLen) maxLen = s.text.length;
        if (s.sections) for (const sec of s.sections) if (sec.body.length > maxLen) maxLen = sec.body.length;
        break;
      case "thought": case "text":
        if (s.text.length > maxLen) maxLen = s.text.length;
        break;
      case "plan":
        for (const e of s.entries) if (e.content.length > maxLen) maxLen = e.content.length;
        break;
      case "notice":
        if (s.title.length > maxLen) maxLen = s.title.length;
        if (s.description && s.description.length > maxLen) maxLen = s.description.length;
        break;
      case "tool":
        if (s.input && s.input.length > maxLen) maxLen = s.input.length;
        if (s.result && s.result.length > maxLen) maxLen = s.result.length;
        if (s.paths) for (const p of s.paths) if (p.length > maxLen) maxLen = p.length;
        if (s.diffs) for (const d of s.diffs) {
          if (d.path.length > maxLen) maxLen = d.path.length;
          if (d.newText.length > maxLen) maxLen = d.newText.length;
          if (d.oldText && d.oldText.length > maxLen) maxLen = d.oldText.length;
        }
        break;
    }
  }
  return maxLen;
}
function fitTurn(turn: Turn, limit: number) {
  let raw = turn.outcome !== "working" ? settledJson.get(turn) : undefined;
  if (raw === undefined) {
    raw = JSON.stringify(turn);
    if (turn.outcome !== "working") settledJson.set(turn, raw);
  }
  if (raw.length <= limit) return raw;
  const stringify = (max: number) => {
    const shrink = (v: string) => {
      if (v.length <= max) return v;
      const short = cut(v, max) + "\n" + copy.activity.shortened;
      return short.length >= v.length && JSON.stringify(short).length >= JSON.stringify(v).length ? v : short;
    };
    return JSON.stringify(turn, (key, val) => {
      if (val?.kind === "tool" && typeof val.result === "string") {
        const out = shorterOutput({ text: val.result, cut: val.outputCut === true }, max);
        return out.text === val.result ? val : { ...val, result: out.text, outputCut: true };
      }
      if (key === "paths" && Array.isArray(val)) return val.map(p => typeof p === "string" ? shrink(p) : p);
      return typeof val === "string" && shortenKeys.has(key) ? shrink(val) : val;
    });
  };
  let best = stringify(0), low = 1, high = Math.min(limit, maxShrinkableLen(turn));
  if (best.length > limit) return;
  while (low <= high) {
    const cap = (low + high) >>> 1, next = stringify(cap);
    if (next.length > limit) high = cap - 1; else { best = next; low = cap + 1; }
  }
  return best;
}

const agentPrefix = (agent: string) => STORAGE_KEYS.activityPrefix + encodeURIComponent(agent) + "/";
const convoStorageKey = (agent: string, convoId: string) => agentPrefix(agent) + encodeURIComponent(convoId);
const decodeConvoKey = (key: string) => {
  if (!key.startsWith(STORAGE_KEYS.activityPrefix)) return;
  const rest = key.slice(STORAGE_KEYS.activityPrefix.length), slash = rest.indexOf("/");
  if (slash <= 0) return;
  try { return { agent: decodeURIComponent(rest.slice(0, slash)), convoId: decodeURIComponent(rest.slice(slash + 1)) }; } catch { return; }
};
const decodeAgentKey = (key: string) => {
  if (!key.startsWith(STORAGE_KEYS.activityPrefix)) return;
  const rest = key.slice(STORAGE_KEYS.activityPrefix.length), slash = rest.indexOf("/");
  try { return decodeURIComponent(slash >= 0 ? rest.slice(0, slash) : rest); } catch { return; }
};
function parseEntries(raw: string | null | undefined) {
  const out = new Map<string, Conversation[]>();
  if (!raw) return out;
  const saved: [string, Omit<Conversation, "turns">, Turn[]][] = JSON.parse(raw);
  for (const [agent, meta, turns] of saved) {
    for (const t of turns) {
      if (t.outcome === "working" || t.outcome === "unknown") {
        t.outcome = "unknown";
        terminalizeSteps(t, "unknown");
      }
    }
    const list = out.get(agent) ?? [];
    list.push({ ...meta, turns });
    out.set(agent, list);
  }
  return out;
}
function encodeEntries(items: { agent: string; row: Conversation }[]) {
  const recent = [...items].sort((a, b) => b.row.at - a.row.at);
  let remaining = maxStored - 2;
  const encoded: string[] = [];
  for (const { agent, row: { turns, ...meta } } of recent) {
    const prefix = `[${JSON.stringify(agent)},`;
    const full = `${prefix}${JSON.stringify(meta)},[`, partial = `${prefix}${JSON.stringify({ ...meta, trimmed: true })},[`;
    let budget = remaining - partial.length - 2;
    const kept: string[] = [];
    for (let i = turns.length - 1; i >= 0 && budget > 0; i--) {
      const comma = kept.length ? 1 : 0, res = fitTurn(turns[i]!, budget - comma);
      if (res) { budget -= res.length + comma; kept.push(res); }
    }
    if (kept.length) {
      const res = (kept.length < turns.length ? partial : full) + kept.reverse().join(",") + "]]";
      remaining -= res.length + 1;
      encoded.push(res);
    }
  }
  return `[${encoded.join(",")}]`;
}
function mergeTurns(local: readonly Turn[], remote: readonly Turn[]) {
  const byId = new Map<string, Turn>();
  for (const t of remote) byId.set(t.id, t);
  for (const t of local) {
    const r = byId.get(t.id);
    if (!r || t.outcome === "working" || (t.endedAt ?? t.at) > (r.endedAt ?? r.at) ||
      (t.endedAt ?? t.at) === (r.endedAt ?? r.at) && (t.outcome !== "unknown" && r.outcome === "unknown" || t.steps.length >= r.steps.length))
      byId.set(t.id, t);
  }
  const turns = [...byId.values()].sort((a, b) => a.at - b.at);
  let trimmed = false;
  while (turns.length > 50) {
    const oldest = turns.findIndex(t => t.outcome !== "working");
    if (oldest < 0) break;
    turns.splice(oldest, 1); trimmed = true;
  }
  return { turns, trimmed };
}
function mergeConversation(local: Conversation, remote: Conversation): Conversation {
  const { turns, trimmed } = mergeTurns(local.turns, remote.turns);
  const newer = local.at >= remote.at ? local : remote;
  return { ...newer, at: Math.max(local.at, remote.at), ...(local.trimmed || remote.trimmed || trimmed ? { trimmed: true } : {}), turns };
}
const capConversations = (rows: readonly Conversation[]) =>
  [...rows].sort((a, b) => b.at - a.at).filter((r, i) => i < CONVERSATION_LIMIT || r.turns.some(t => t.outcome === "working"));

function createActivity(store?: Store) {
  const records = new Map<string, Conversation[]>(), tools = new WeakMap<Turn, Map<string, ToolStep>>(), listeners = new Set<() => void>();
  const lastMeta = new Map<string, { raw: string | null; at: number; applied: boolean }>(), syncedRev = new Map<string, number>();
  const revs = new Map<string, number>(), dirty = new Map<string, { agent: string; key: string; rev: number }>();
  const forgotten = new Map<string, Set<string>>(), chains = new Map<string, Promise<boolean>>(), pendingSaves = new Map<string, Promise<boolean>>();
  const prunedGen = new Map<string, number>();
  let retentionRunning = false;
  let retentionPending: { agents: Set<string>; protectKey: string; promise: Promise<void>; resolve: () => void } | undefined;
  let prunePending: ((pubkey: string) => boolean) | undefined, pruning = false, disposed = false;

  const isWorking = (agent: string, convoId: string) => !!records.get(agent)?.some(r => r.key === convoId && r.turns.some(t => t.outcome === "working"));
  const markDirty = (agent: string, convoId: string) => {
    const sk = convoStorageKey(agent, convoId), rev = (revs.get(sk) ?? 0) + 1;
    revs.set(sk, rev); dirty.set(sk, { agent, key: convoId, rev });
  };
  const chainKey = (key: string, task: () => Promise<boolean>) => {
    const next = (chains.get(key) ?? Promise.resolve(true)).then(task, task);
    chains.set(key, next);
    const clear = () => { if (chains.get(key) === next) chains.delete(key); };
    void next.then(clear, clear);
    return next;
  };

  const setAgentRow = (agent: string, convoId: string, nextRow?: Conversation) => {
    const rest = (records.get(agent) ?? []).filter(r => r.key !== convoId);
    const next = nextRow ? capConversations([nextRow, ...rest]) : rest;
    if (next.length) records.set(agent, next); else records.delete(agent);
  };
  const applyRemoteKey = (agent: string, convoId: string, storageKey: string, raw: string | null) => {
    const prev = lastMeta.get(storageKey);
    if (prev?.applied && prev.raw === raw) return;
    let remote: Conversation | undefined;
    if (raw) {
      try { remote = parseEntries(raw).get(agent)?.find(r => r.key === convoId); }
      catch (e) { lastMeta.set(storageKey, { raw, at: 0, applied: true }); console.warn("Could not load saved Antigravity activity:", e); return; }
    }
    lastMeta.set(storageKey, { raw, at: remote?.at ?? 0, applied: true });
    const local = records.get(agent)?.find(r => r.key === convoId);
    const keepLocal = dirty.has(storageKey) || !!local?.turns.some(t => t.outcome === "working");
    const nextRow = forgotten.get(agent)?.has(convoId) ? undefined
      : local && remote ? mergeConversation(local, remote)
      : keepLocal ? local : remote;
    setAgentRow(agent, convoId, nextRow);
  };
  const syncAgent = (agent: string) => {
    if (!store) return;
    const rev = store.revision?.();
    if (rev !== undefined && syncedRev.get(agent) === rev) return;
    const prefix = agentPrefix(agent), keys = new Set(store.keys(prefix));
    for (const k of lastMeta.keys()) if (k.startsWith(prefix)) keys.add(k);
    for (const k of keys) {
      const ids = decodeConvoKey(k);
      if (ids && ids.agent === agent) applyRemoteKey(agent, ids.convoId, k, store.get(k));
    }
    if (rev !== undefined) syncedRev.set(agent, rev);
  };
  const runRetention = async (agents: Set<string>, protectKey: string) => {
    const revsAtScan = new Map(revs);
    let all: Record<string, string>;
    try { all = await store!.scan(STORAGE_KEYS.activityPrefix); } catch { return; }
    const parsed: { key: string; agent: string; convoId: string; at: number; size: number; working: boolean; raw: string }[] = [];
    for (const [k, raw] of Object.entries(all)) {
      const ids = decodeConvoKey(k);
      if (!ids) continue;
      const meta = lastMeta.get(k);
      let at: number;
      if (meta && meta.raw === raw) {
        at = meta.at;
      } else {
        try { at = parseEntries(raw).get(ids.agent)?.[0]?.at ?? 0; } catch { at = 0; }
        lastMeta.set(k, { raw, at, applied: false });
      }
      parsed.push({ key: k, agent: ids.agent, convoId: ids.convoId, at, size: raw.length, working: isWorking(ids.agent, ids.convoId), raw });
    }
    parsed.sort((a, b) => b.at - a.at);
    let total = 0;
    const agentCounts = new Map<string, number>();
    const rest: { item: (typeof parsed)[number]; overAgent: boolean }[] = [];
    for (const item of parsed) {
      let overAgent = false;
      if (agents.has(item.agent)) {
        const count = (agentCounts.get(item.agent) ?? 0) + 1;
        agentCounts.set(item.agent, count);
        overAgent = count > CONVERSATION_LIMIT;
      }
      if (item.key === protectKey || item.working) total += item.size;
      else rest.push({ item, overAgent });
    }
    const drop: typeof parsed = [];
    for (const { item, overAgent } of rest) {
      if (overAgent || total + item.size > maxStored) drop.push(item);
      else total += item.size;
    }
    for (const item of drop) {
      const revBefore = revsAtScan.get(item.key) ?? 0;
      const touched = () => (revs.get(item.key) ?? 0) !== revBefore || dirty.has(item.key) || isWorking(item.agent, item.convoId);
      await chainKey(item.key, async () => {
        if (touched()) return true;
        try { if (await store!.read(item.key) !== item.raw) return true; } catch { return true; }
        if (touched()) return true;
        if (await store!.remove(item.key)) {
          lastMeta.set(item.key, { raw: null, at: 0, applied: true });
          if ((revs.get(item.key) ?? 0) === revBefore && !isWorking(item.agent, item.convoId)) setAgentRow(item.agent, item.convoId);
        }
        return true;
      });
    }
  };
  const drainRetention = async () => {
    if (retentionRunning || !retentionPending) return;
    retentionRunning = true;
    try {
      while (retentionPending) {
        const batch = retentionPending;
        retentionPending = undefined;
        try { await runRetention(batch.agents, batch.protectKey); }
        finally { batch.resolve(); }
      }
    } finally {
      retentionRunning = false;
    }
  };
  const enforceRetention = (agent: string, protectKey: string) => {
    if (!store) return Promise.resolve();
    if (!retentionPending) {
      let resolve!: () => void;
      const promise = new Promise<void>(r => { resolve = r; });
      retentionPending = { agents: new Set([agent]), protectKey, promise, resolve };
      void drainRetention();
      return promise;
    }
    retentionPending.agents.add(agent);
    retentionPending.protectKey = protectKey;
    return retentionPending.promise;
  };
  const saveConvo = (agent: string, convoId: string): Promise<boolean> => {
    if (!store) return Promise.resolve(true);
    const key = convoStorageKey(agent, convoId);
    const existing = pendingSaves.get(key);
    if (existing) return existing;
    const gen = prunedGen.get(agent) ?? 0;
    let wrote = false;
    const run = async () => {
      pendingSaves.delete(key);
      if ((prunedGen.get(agent) ?? 0) !== gen) return true;
      let remoteRaw: string | null;
      try { remoteRaw = await store.read(key); }
      catch (e) { console.warn("Could not read saved Antigravity activity:", e); return false; }
      if ((prunedGen.get(agent) ?? 0) !== gen) return true;
      applyRemoteKey(agent, convoId, key, remoteRaw);
      const snapRev = revs.get(key) ?? 0;
      const row = records.get(agent)?.find(r => r.key === convoId);
      if (!row || forgotten.get(agent)?.has(convoId)) {
        if (!await store.remove(key)) return false;
        lastMeta.set(key, { raw: null, at: 0, applied: true });
      } else {
        const encoded = encodeEntries([{ agent, row }]);
        if (!await store.set(key, encoded)) return false;
        lastMeta.set(key, { raw: encoded, at: row.at, applied: true });
        wrote = true;
      }
      if (dirty.get(key)?.rev === snapRev) dirty.delete(key);
      if ((revs.get(key) ?? 0) === snapRev) {
        forgotten.get(agent)?.delete(convoId);
        if (!forgotten.get(agent)?.size) forgotten.delete(agent);
      }
      return true;
    };
    const job = chainKey(key, run).then(async ok => { if (ok && wrote) await enforceRetention(agent, key); return ok; });
    pendingSaves.set(key, job);
    return job;
  };
  if (store) {
    const legacy = store.get(STORAGE_KEYS.activity, false);
    if (legacy !== null) {
      try {
        const migrated: Promise<boolean>[] = [];
        for (const [agent, rows] of parseEntries(legacy)) {
          syncAgent(agent);
          for (const row of rows) {
            const local = records.get(agent)?.find(r => r.key === row.key);
            setAgentRow(agent, row.key, local ? mergeConversation(local, row) : row);
            markDirty(agent, row.key);
            migrated.push(saveConvo(agent, row.key));
          }
        }
        if (migrated.length) void Promise.all(migrated).then(ok => { if (ok.every(Boolean)) void store.remove(STORAGE_KEYS.activity); });
        else void store.remove(STORAGE_KEYS.activity);
      } catch (e) { console.warn("Could not load saved Antigravity activity:", e); }
    }
  }

  const changed = (persist: boolean, agent?: string, convoId?: string) => {
    if (persist && store && agent !== undefined && convoId !== undefined) void saveConvo(agent, convoId);
    for (const fn of listeners) fn();
  };
  const groupKeys = (keys: Iterable<string>, includeRecords: boolean) => {
    const byAgent = new Map<string, string[]>();
    if (includeRecords) for (const a of records.keys()) byAgent.set(a, []);
    for (const k of keys) { const a = decodeAgentKey(k); if (a) (byAgent.get(a) ?? byAgent.set(a, []).get(a)!).push(k); }
    return byAgent;
  };
  const removeAgents = (byAgent: Map<string, string[]>, hasAgent: (pubkey: string) => boolean) => {
    let removed = false;
    for (const [agent, keys] of byAgent) {
      if (typeof agent !== "string" || !hasAgent(agent.split("@", 1)[0]!)) {
        prunedGen.set(agent, (prunedGen.get(agent) ?? 0) + 1);
        records.delete(agent); forgotten.delete(agent); syncedRev.delete(agent);
        for (const [dk, item] of [...dirty]) if (item.agent === agent) dirty.delete(dk);
        for (const k of keys) { lastMeta.set(k, { raw: null, at: 0, applied: true }); void store!.remove(k); }
        removed = true;
      }
    }
    if (removed) changed(false);
  };
  const drainPrune = () => {
    if (pruning || disposed || !store || !prunePending) return;
    pruning = true;
    const check = prunePending; prunePending = undefined;
    void store.scan(STORAGE_KEYS.activityPrefix).then(
      all => { if (!disposed) removeAgents(groupKeys(Object.keys(all), false), check); },
      e => { console.warn("Could not scan saved Antigravity activity:", e); },
    ).then(() => { pruning = false; drainPrune(); });
  };
  const conversations = (agent: string): readonly Conversation[] => { syncAgent(agent); return records.get(agent) ?? empty; };
  return {
    conversations,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    prune: (hasAgent: (pubkey: string) => boolean) => {
      if (disposed) return;
      if (store) {
        removeAgents(groupKeys(store.keys(STORAGE_KEYS.activityPrefix), true), hasAgent);
        prunePending = hasAgent; drainPrune();
        return;
      }
      const prev = records.size;
      for (const k of records.keys()) if (typeof k !== "string" || !hasAgent(k.split("@", 1)[0]!)) records.delete(k);
      if (records.size !== prev) changed(false);
    },
    record: (agent: string, key: string, event: ActivityEvent, runId?: string) => {
      if (disposed) return;
      const list = conversations(agent);
      let convo = list.find(r => r.key === key);
      if (event.type === "forget") {
        if (convo) {
          const rest = list.filter(r => r !== convo);
          if (rest.length) records.set(agent, rest); else records.delete(agent);
          if (store) {
            const drop = forgotten.get(agent) ?? new Set<string>();
            drop.add(key); forgotten.set(agent, drop);
            markDirty(agent, key);
          }
          changed(true, agent, key);
        }
        return;
      }
      const at = Date.now();
      if (event.type === "start") {
        if (!convo) {
          if (event.where === undefined) return;
          convo = { key, where: event.where, conversation: event.conversation, at, turns: [] };
        }
        const turn: Turn = { id: runId ?? crypto.randomUUID(), at, asked: event.asked, outcome: "working", steps: [], ...author(event), ...(event.newSession && { newSession: true }) };
        convo.turns.push(turn);
        tools.set(turn, new Map());
      } else {
        if (!convo) return;
        const last = convo.turns.at(-1);
        const turn = !runId || last?.id === runId ? last : convo.turns.find(t => t.id === runId);
        if (!turn || event.type !== "notice" && turn.outcome !== "working") return;
        switch (event.type) {
          case "notice": {
            flushLeakScanner(turn, at);
            const step = notice(event.severity, event.title, event.description, at);
            if (!step) return;
            turn.steps.push(step);
            settledJson.delete(turn);
            break;
          }
          case "session": turn.nativeSessionId = event.id; break;
          case "prompt": if (!event.sections.length) return; turn.sections = event.sections; break;
          case "update": if (!append(turn, tools.get(turn)!, event.data, at)) return; break;
          case "steer":
            flushLeakScanner(turn, at);
            turn.steps.push({ kind: "asked", text: event.asked, at, ...author(event), ...(event.sections?.length && { sections: event.sections }) });
            break;
          case "posted": {
            flushLeakScanner(turn, at);
            const text = event.text.trim(), last = turn.steps.at(-1);
            if (!text) return;
            if (last?.kind === "text" && !last.posted && last.text.trim() === text) {
              last.posted = true;
              if (event.messageId) last.messageId = event.messageId;
            } else turn.steps.push({ kind: "text", text: event.text, posted: true, at, ...(event.messageId && { messageId: event.messageId }) });
            break;
          }
          case "finish": {
            flushLeakScanner(turn, at, true);
            terminalizeSteps(turn, event.outcome, at, event.terminalizeSubagents === true, event.keepCommands === true);
            turn.outcome = event.outcome;
            turn.endedAt = at;
            const error = bound(event.error, 4096);
            if (error) turn.error = error;
            tools.delete(turn);
            break;
          }
        }
      }
      if (convo.turns.length > 50) {
        const oldest = convo.turns.findIndex(t => t.outcome !== "working");
        if (oldest >= 0) { convo.turns.splice(oldest, 1); convo.trimmed = true; }
      }
      convo.at = at;
      records.set(agent, list[0] === convo && list.length <= CONVERSATION_LIMIT
        ? (listeners.size ? list.slice() : list as Conversation[])
        : capConversations([convo, ...list.filter(r => r !== convo)]));
      if (store) { markDirty(agent, key); forgotten.get(agent)?.delete(key); }
      changed(event.type !== "update", agent, key);
    },
    dispose: () => {
      if (store) for (const { agent, key } of [...dirty.values()]) void saveConvo(agent, key);
      disposed = true; prunePending = undefined; listeners.clear();
    },
  };
}
export type Activity = ReturnType<typeof createActivity>;
export const Activity = function Activity(this: object, store?: Store) {
  return Object.setPrototypeOf(createActivity(store), Object.getPrototypeOf(this));
} as unknown as new (store?: Store) => Activity;
