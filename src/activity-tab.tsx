import type { Agents } from "@buzz/author";
import type * as ReactNamespace from "react";
import { CONVERSATION_LIMIT, type Activity, type Conversation, type Turn } from "./activity";
import { config, withSignal, type Config, type Runtime } from "./config";
import { copy } from "./copy";
import type { AgentViewProps, Diff, HostTranscript, HostTranscriptItem, HostTranscriptTurn,
  NativeAgentsUi, NativeUi, PromptSection, RelaySession, Step, ToolStep } from "./host";
import { clean, extractToolSummary, fields, isMessageTool, isSwarmTool, namedBuzzCall, proxiedBuzzCall,
  swarmToolTitle, TOOL_CALL, unwrapToolCall } from "./tools";

export type ReadChildSteps = NonNullable<Runtime["readChildSteps"]>;
export type ReadSwarmSteps = NonNullable<Runtime["readSwarmSteps"]>;
export type SessionStatusSource = Pick<Runtime, "sessions" | "subscribe">;
type ViewProps = AgentViewProps<Config>;
type AuthorResolver = (key?: string) => string | undefined;
type Extras = { children: ReadonlyMap<string, readonly Step[]>; swarm?: readonly Step[] };
type Children = ReadonlyMap<string, Extras>;

const hideNotice = (s: Step) => s.kind === "notice" && s.severity === "info" && s.title === copy.activity.childSteps && !s.description;
const outcomes = { done: "ended", stopped: "stopped", failed: "error", unknown: "unknown" } as const;
const settled = new Set(["completed", "failed", "cancelled"]);
const hex = /^[0-9a-f]{64}$/i;
const noChildren: Children = new Map();
const noop = () => undefined;
const swarm = (s: ToolStep) => s.swarm === true || isSwarmTool(undefined, s.name, s.mcp);
const join = (...parts: (number | string | undefined)[]) => parts.join(":");
const subTitleKeys = "Role role SubagentName subagent_name TaskName name title description".split(" ");
function object(value?: string) {
  if (!value?.trimStart().startsWith("{")) return;
  try { return fields(JSON.parse(value)); }
  catch (e) { if (!(e instanceof SyntaxError)) throw e; }
}
function displayTitle(step: ToolStep) {
  const { name } = step, isSwarm = swarm(step);
  if (!(step.subagent || isSwarm) || (name !== "Subagent" && name !== "Swarm" && name !== copy.activity.tool)) return name;
  const input = object(step.input);
  if (isSwarm) return input ? swarmToolTitle("swarm", input).title : name === "Subagent" ? name : "Swarm activity";
  const label = extractToolSummary(input) ?? subTitleKeys.map(k => clean(input?.[k])).find(Boolean);
  return label ? "Subagent: " + label : name === copy.activity.tool ? copy.activity.childSteps : name === "Subagent" ? name : "Subagent: " + name;
}
const sections = (items?: readonly PromptSection[], eventId?: string) =>
  items?.length ? items.map(({ tag, body }) => ({ tag, body }))
    : eventId && hex.test(eventId) ? [{ tag: "buzz-event", body: JSON.stringify({ id: eventId.toLowerCase() }) }] : [];

function visible(steps: readonly Step[]) {
  const posts = new Map<string, number>(), eventIds = new Set<string>();
  let hasPosted = false;
  for (const s of steps) {
    if (s.kind !== "text" || !s.posted) continue;
    hasPosted = true;
    const t = s.text.trim();
    if (t) posts.set(t, (posts.get(t) ?? 0) + 1);
    if (s.messageId) eventIds.add(s.messageId.toLowerCase());
  }
  if (!hasPosted) return steps;
  const duplicate = (step: ToolStep) => {
    if (step.status !== "completed" || !posts.size && !eventIds.size) return false;
    const name = step.name.trim(), hasProxy = !!step.input?.includes("ServerName");
    const bareCall = namedBuzzCall(name, undefined);
    if (!step.messageTool && !hasProxy && (!bareCall || bareCall.tool !== TOOL_CALL && !isMessageTool(bareCall.tool))) return false;
    const input = object(step.input), call = (hasProxy ? proxiedBuzzCall(input) : undefined) ?? namedBuzzCall(name, input);
    if (!step.messageTool && !isMessageTool(call?.tool)) return false;
    const out = object(step.result);
    if (out && (out.isError === true || out.ok === false || typeof out.error === "string")) return false;
    const text = [call?.input, unwrapToolCall({ tool: TOOL_CALL, input }).input, input?.Arguments].map(v => clean(fields(v)?.text)).find(Boolean);
    const count = text ? posts.get(text) ?? 0 : 0;
    if (text && count > 0) { posts.set(text, count - 1); return true; }
    const msg = (out && [out.messageId, out.eventId, out.id].find(v => typeof v === "string" && hex.test(v))) ?? step.result?.match(/\b([0-9a-f]{64})\b/i)?.[1];
    return typeof msg === "string" && eventIds.has(msg.toLowerCase());
  };
  const result: Step[] = [];
  for (const s of steps) {
    const prev = result.at(-1);
    if (s.kind === "text" && prev?.kind === "text" && s.posted !== prev.posted && s.text.trim() === prev.text.trim()) {
      if (s.posted) result[result.length - 1] = s;
    } else if (s.kind !== "tool" || !duplicate(s)) result.push(s);
  }
  return result;
}
function hasShortened(input: string, result: string, paths: readonly string[], diffs: readonly Diff[]) {
  const marker = copy.activity.shortened;
  if (input.includes(marker) || result.includes(marker)) return true;
  for (const p of paths) if (p.includes(marker)) return true;
  for (const d of diffs) if (d.path.includes(marker) || d.newText.includes(marker) || d.oldText?.includes(marker)) return true;
  return false;
}
function prompt(id: string, at: number, text: string, row: { author?: string; authorPubkey?: string; sections?: PromptSection[]; eventId?: string }, steer: boolean, resolve?: AuthorResolver): HostTranscriptItem {
  const author = row.author || resolve?.(row.authorPubkey);
  return { id, at, type: "prompt", text, ...(author && { author }), ...(row.authorPubkey && { authorPubkey: row.authorPubkey }), sections: sections(row.sections, row.eventId), steer };
}
function item(scope: string, time: number, step: Step, index: number, resolve?: AuthorResolver, children?: readonly Step[], childrenLabel?: string, seenToolIds?: Set<string>): HostTranscriptItem {
  const id = join(scope, index), at = step.at ?? time;
  switch (step.kind) {
    case "asked": return prompt(id, at, step.text, step, true, resolve);
    case "thought": return { id, at, type: "thought", text: step.text };
    case "text": return { id, at, type: "message", text: step.text, ...(step.posted && { posted: true }), ...(step.messageId && { messageId: step.messageId }) };
    case "plan": return { id, at, type: "plan", entries: step.entries.map(({ content, status }) => ({ content, status })) };
    case "notice": {
      const body = [step.title, step.description].filter(Boolean).join("\n");
      return { id, at, type: "status", text: step.severity === "info" ? body : `${copy.activity.notice[step.severity]}: ${body}` };
    }
    case "tool": {
      let toolId = step.occ !== undefined ? join(scope, "tool", step.id, step.occ) : join(scope, "tool", step.id);
      if (seenToolIds) {
        if (seenToolIds.has(toolId)) {
          let dup = 1;
          while (seenToolIds.has(join(toolId, dup))) dup++;
          toolId = join(toolId, dup);
        }
        seenToolIds.add(toolId);
      }
      const childSeen = children?.length ? new Set<string>() : undefined;
      const { diffs = [], paths = [], input = "", result = "" } = step;
      return {
        id: toolId, at, type: "tool", toolCallId: step.id, title: displayTitle(step), kind: step.toolKind ?? "",
        status: step.status === "cancelled" ? "terminated" : step.status, input, output: result, paths, diffs,
        ...(step.at !== undefined && step.completedAt !== undefined && step.completedAt >= step.at && { completedAt: step.completedAt }),
        truncated: step.outputCut === true || hasShortened(input, result, paths, diffs),
        ...(children?.length && { children: children.map((c, i) => item(toolId, at, c, i, resolve, undefined, undefined, childSeen)), ...(childrenLabel && { childrenLabel }) }),
      };
    }
  }
}
function project(shown: Conversation, start: number, children: Children, resolve?: AuthorResolver) {
  const [channel, root] = shown.key.split("/");
  return shown.turns.slice(start).map((turn, idx): HostTranscriptTurn => {
    const offset = start + idx, prev = shown.turns[offset - 1];
    const continued = offset === 0 && !!shown.trimmed && !turn.newSession;
    const newSession = !!turn.newSession || offset === 0 && !continued || !!(prev?.nativeSessionId && turn.nativeSessionId && prev.nativeSessionId !== turn.nativeSessionId);
    const triggers = new Set(turn.eventId ? [turn.eventId] : []), extras = turn.nativeSessionId ? children.get(turn.nativeSessionId) : undefined;
    const steps = visible(turn.steps), used = new Set<string>();
    let lastSwarm: ToolStep | undefined;
    for (const s of steps) if (s.kind === "tool" && swarm(s)) lastSwarm = s;
    const seenToolIds = new Set<string>();
    const items = [prompt(join(turn.id, "prompt"), turn.at, turn.asked, turn, false, resolve)];
    for (const [i, step] of steps.entries()) {
      if (step.kind === "asked" && step.eventId) triggers.add(step.eventId);
      let nested: Step[] | undefined, label: string | undefined;
      if (extras && step.kind === "tool" && (step.subagent || swarm(step))) {
        nested = [];
        for (const c of extras.children.get(step.id) ?? []) if (!hideNotice(c)) { if (c.kind === "tool") used.add(c.id); nested.push(c); }
        if (step === lastSwarm) for (const c of extras.swarm ?? []) if (!hideNotice(c) && (c.kind !== "tool" || !used.has(c.id))) nested.push(c);
        label = swarm(step) ? "Swarm activity" : copy.activity.childSteps;
      }
      items.push(item(turn.id, turn.at, step, i, resolve, nested, label, seenToolIds));
    }
    return {
      turnId: turn.id, channelId: shown.conversation ? channel ?? shown.key : null, threadRootId: shown.conversation ? root ?? null : undefined,
      triggeringEventIds: [...triggers], ...(turn.nativeSessionId && { sessionId: turn.nativeSessionId }), newSession,
      ...(continued && { continued: true }), config: [], startedAt: turn.at,
      ...(turn.outcome !== "working" && { ...(turn.endedAt !== undefined && turn.endedAt >= turn.at && { endedAt: turn.endedAt }), outcome: outcomes[turn.outcome] }),
      ...(turn.error && { error: turn.error }), ...(turn.context && { context: turn.context }), partial: false, items,
    };
  });
}
export const toTranscript = (shown: Conversation, children = noChildren, resolve?: AuthorResolver): HostTranscript => ({ turns: project(shown, 0, children, resolve) });
export function transcriptRevision(shown?: Conversation) {
  const turn = shown?.turns.at(-1);
  if (!turn || !shown) return "0";
  const { context, steps } = turn;
  let settledTools = 0, postedTexts = 0, plan: Extract<Step, { kind: "plan" }> | undefined;
  for (const s of steps) {
    if (s.kind === "tool") { if (settled.has(s.status)) settledTools++; }
    else if (s.kind === "text") { if (s.posted) postedTexts++; }
    else if (s.kind === "plan" && !plan) plan = s;
  }
  let planRev = "";
  if (plan) {
    let done = 0;
    for (const e of plan.entries) if (e.status === "completed") done++;
    planRev = join(plan.entries.length, done);
  }
  return join(shown.turns.length, turn.id, turn.nativeSessionId, turn.outcome, steps.length,
    settledTools, postedTexts, planRev, context && `${context.used}/${context.size}`, turn.error);
}
const tokenUnits = ["k", "M", "B"] as const;
function tokens(n: number) {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n), whole = Math.round(abs);
  if (whole < 1000) return String(n < 0 && whole > 0 ? -whole : whole);
  let unit = 0, step = 100, tenths = Math.round(abs / step);
  while (tenths >= 10000 && unit < tokenUnits.length - 1) {
    unit++;
    step *= 1000;
    tenths = Math.round(abs / step);
  }
  const int = Math.floor(tenths / 10), frac = tenths % 10;
  return `${n < 0 ? "-" : ""}${int}${frac ? "." + frac : ""}${tokenUnits[unit]}`;
}
export const formatContextNote = (ctx?: { used: number; size: number }) =>
  ctx && ctx.size > 0 ? `Context: ${tokens(ctx.used)} / ${tokens(ctx.size)} tokens (${Math.round(ctx.used / ctx.size * 100)}%)` : undefined;

type Source = { id: string; calls: Set<string>; swarm: boolean; settled: boolean; endedAt?: number; revision: (string | boolean)[][] };
function sources(turns: readonly Turn[]) {
  const map = new Map<string, Source>();
  for (const turn of turns) {
    const id = turn.nativeSessionId;
    if (!id) continue;
    for (const s of turn.steps) {
      if (s.kind !== "tool" || !(s.subagent || swarm(s))) continue;
      const src: Source = map.get(id) ?? { id, calls: new Set(), swarm: false, settled: true, revision: [] }, sw = swarm(s);
      src.calls.add(s.id);
      src.swarm ||= sw;
      src.settled &&= turn.outcome !== "working" && settled.has(s.status);
      if (turn.endedAt !== undefined) src.endedAt = Math.max(src.endedAt ?? turn.endedAt, turn.endedAt);
      src.revision.push([turn.id, turn.outcome, s.id, s.status, sw]);
      map.set(id, src);
    }
  }
  return [...map.values()];
}
const refreshAt = (s?: Source) => s?.settled && s.endedAt !== undefined ? s.endedAt + 2500 : undefined;
type Entry = { conversation: Conversation; revision: string; at: number; controller: AbortController; promise: Promise<Extras>; complete?: { value: Extras; at: number } };
function childCache(readChild?: ReadChildSteps, readSwarm?: ReadSwarmSteps) {
  const cache = new Map<string, Entry>();
  const discard = (key: string, entry: Entry) => { if (!entry.complete) entry.controller.abort(); cache.delete(key); };
  const keyFor = (c: Conversation, id: string) => `${c.key}\0${id}`;
  function fetch(conversation: Conversation, src: Source, signal: AbortSignal, live: boolean) {
    const key = keyFor(conversation, src.id), revision = JSON.stringify(src.revision), at = Date.now();
    const entry = cache.get(key), after = refreshAt(src);
    if (entry && entry.revision === revision && !(after !== undefined && entry.at < after && at >= after)) {
      if (!entry.complete) return withSignal(entry.promise, AbortSignal.any([signal, entry.controller.signal]));
      if (src.settled || !live && at - entry.complete.at < 1000) return Promise.resolve(entry.complete.value);
    }
    if (entry) discard(key, entry);
    const controller = new AbortController();
    let failed = false;
    const swarmSteps = src.swarm && readSwarm ? readSwarm(src.id, controller.signal).catch(e => {
      if (controller.signal.aborted) throw e;
      failed = true;
      console.warn("Could not read Antigravity swarm steps:", e);
      return undefined;
    }) : undefined;
    const promise = Promise.all([readChild?.(src.id, src.calls, controller.signal) ?? new Map<string, readonly Step[]>(), swarmSteps]).then(([children, swarm]) => {
      const value = { children, ...(swarm?.length && { swarm }) };
      if (cache.get(key) === next) { if (failed) cache.delete(key); else next.complete = { value, at: Date.now() }; }
      return value;
    }, e => { if (cache.get(key) === next) cache.delete(key); throw e; });
    const next: Entry = { conversation, revision, at, controller, promise };
    cache.set(key, next);
    return withSignal(promise, AbortSignal.any([signal, controller.signal]));
  }
  return {
    prune(keep: readonly Conversation[]) { if (!cache.size) return; const active = new Set(keep); for (const [k, e] of cache) if (!active.has(e.conversation)) discard(k, e); },
    clear() { for (const [k, e] of cache) discard(k, e); },
    async read(conversation: Conversation, signal: AbortSignal, start?: number) {
      if (!readChild && !readSwarm) return noChildren;
      signal.throwIfAborted();
      const plan = sources(conversation.turns.slice(start ?? 0));
      if (!plan.length) return noChildren;
      const keys = new Set(plan.map(s => keyFor(conversation, s.id)));
      for (const [k, e] of cache) if (e.conversation.key === conversation.key && (e.conversation !== conversation || start === undefined && !keys.has(k))) discard(k, e);
      const live = start !== undefined;
      const results = await Promise.all(plan.map(src => fetch(conversation, src, signal, live)));
      signal.throwIfAborted();
      const out = new Map<string, Extras>();
      for (let i = 0; i < plan.length; i++) out.set(plan[i]!.id, results[i]!);
      return out;
    },
  };
}

export const activityStyles = `.agy-act,.agy-list{display:flex;flex-direction:column;min-width:0}
.agy-act{gap:var(--space-6);color:var(--text-standard)}
.agy-list{margin:0;padding:0;list-style:none}
.agy-item{padding-block:var(--space-3);border-bottom:1px solid var(--border-standard)}
.agy-item:first-child{padding-block-start:0}.agy-item:last-child{border:0;padding-block-end:0}
.agy-copy{flex:1 1 12rem;display:grid;gap:var(--space-1);min-width:0;overflow-wrap:anywhere}
.agy-ch{display:inline-flex;align-items:center;gap:var(--space-1);min-width:0;max-width:100%;font-size:var(--text-label-sm);line-height:var(--text-label-sm--line-height);font-weight:500}
.agy-ico{flex-shrink:0}.agy-title{display:block;min-width:0;overflow-wrap:anywhere}`;

const icons = {
  chat: ["M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1"],
  lock: ["M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z", "M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0", "M8 11v-4a4 4 0 1 1 8 0v4"],
  hash: ["M5 9l14 0", "M5 15l14 0", "M11 4l-4 16", "M17 4l-4 16"],
};
export function createActivityTab(React: typeof ReactNamespace, activity: Activity, agents: Agents, agentsUi: NativeAgentsUi, ui: NativeUi,
  readChild?: ReadChildSteps, readSwarm?: ReadSwarmSteps, sessions?: SessionStatusSource) {
  const h = React.createElement, { Transcript, Subview, useOpenTranscript } = agentsUi, words = copy.activity;
  const div = (className: string, ...body: ReactNamespace.ReactNode[]) => h("div", { className }, ...body);
  const span = (className: string, ...body: ReactNamespace.ReactNode[]) => h("span", { className }, ...body);
  const useLive = <T,>(listen: (fn: () => void) => () => void, read: () => T, deps: readonly unknown[]) => {
    const get = React.useCallback(read, deps);
    return React.useSyncExternalStore(React.useCallback(listen, deps), get, get);
  };
  const useSub = <T,>(src: { subscribe(fn: () => void): () => void } | undefined, read: () => T, deps: readonly unknown[]) =>
    useLive(fn => src?.subscribe(fn) ?? noop, read, deps);
  const button = (label: string, onClick: () => void, aria?: string, ghost = false) =>
    h(ui.Button, { variant: ghost ? "ghost" : "subtle", size: "sm", onClick, "aria-label": aria }, label);
  const note = (text: ReactNamespace.ReactNode) => h("p", { className: "agy-note" }, text);
  const time = (at: number) => h(ui.RelativeTime, { time: Math.floor(at / 1000), format: "short" });
  const group = (body: ReactNamespace.ReactNode) => h(ui.SettingsGroup, { layout: "rows" }, body);
  const sec = (id: string, heading: string, body: ReactNamespace.ReactNode) =>
    h("section", { "aria-labelledby": id, className: "agy-section" }, h("h3", { id, className: "agy-hd" }, heading), group(body));
  const title = (row: Conversation) => {
    if (!row.conversation) return row.where || words.standalone;
    const [ch = row.key, root] = row.key.split("/");
    return `${row.where.replace(/^#+/, "").trim() || ch.slice(0, 8)} · ${root ? "thread " + root.slice(0, 8) : "channel"}`;
  };

  function TranscriptView({ agent, row, working, cache, session, openConversation }: {
    agent: ViewProps["agent"]; row: Conversation; working: boolean; cache: ReturnType<typeof childCache>;
    session?: RelaySession; openConversation?: ViewProps["openConversation"];
  }) {
    const { profiles, names } = session ?? {};
    const trackChildren = !!(readChild || readSwarm);
    let structRev = "";
    for (const t of row.turns) {
      structRev += `${t.id}\x01${t.nativeSessionId ?? ""}\x01${t.outcome}\x01${t.endedAt ?? ""}\x01${t.steps.length}`;
      if (trackChildren && t.outcome === "working" && t.nativeSessionId) {
        for (const s of t.steps) {
          if (s.kind === "tool" && (s.subagent || swarm(s))) structRev += `\x02${s.id}:${s.status}:${swarm(s) ? 1 : 0}`;
        }
      }
      structRev += "\x00";
    }
    const keys = React.useMemo(() => {
      const seen = new Set<string>();
      for (const t of row.turns) {
        if (t.authorPubkey && !t.author && hex.test(t.authorPubkey)) seen.add(t.authorPubkey.toLowerCase());
        for (const s of t.steps) if (s.kind === "asked" && s.authorPubkey && !s.author && hex.test(s.authorPubkey)) seen.add(s.authorPubkey.toLowerCase());
      }
      return [...seen].sort();
    }, [row, structRev]);
    const wanted = keys.join(",");
    React.useEffect(() => {
      if (!profiles || !wanted) return;
      const list = wanted.split(","), epoch = () => join(profiles.generation?.() ?? 0, profiles.evictions?.() ?? 0);
      let seen = "", failed = false, active = true;
      const refresh = () => {
        seen = epoch(); failed = false;
        void profiles.ensure(list).catch(e => { failed = active; console.warn("Could not load author profiles:", e); });
      };
      const stop = profiles.subscribe(() => { if (failed || seen !== epoch()) refresh(); });
      refresh();
      return () => { active = false; stop(); };
    }, [profiles, wanted]);
    const people = useSub(profiles, () => profiles?.snapshot(), [profiles]);
    const nameRev = useSub(names, () => names?.snapshot() ?? 0, [names]);
    const resolve = React.useCallback((key?: string) => {
      if (!key || !hex.test(key)) return;
      const norm = key.toLowerCase(), p = people?.get(norm) ?? people?.get(key);
      return names?.resolve(norm)?.trim() || p?.verified?.displayName?.trim() || (p && !p.nameIsFallback ? p.name?.trim() || undefined : undefined);
    }, [people, names, nameRev]);
    const plan = React.useMemo(() => trackChildren ? sources(row.turns) : [], [row, structRev, trackChildren]);
    const planRev = React.useMemo(() => plan.length ? JSON.stringify(plan.map(s => [s.id, s.revision])) : trackChildren ? "[]" : "", [plan, trackChildren]);
    const due = refreshAt(plan.find(s => s.id === row.turns.at(-1)?.nativeSessionId));
    const [refreshed, setRefreshed] = React.useState<number>();
    React.useEffect(() => {
      if (due === undefined || due <= Date.now()) return;
      const timer = setTimeout(() => setRefreshed(due), due - Date.now());
      return () => clearTimeout(timer);
    }, [row, due]);
    const local = () => activity.conversations(agent.key).includes(row);
    const load = async (signal: AbortSignal, start?: number) => {
      signal.throwIfAborted();
      if (!local()) return;
      const res = await cache.read(row, signal, start);
      signal.throwIfAborted();
      return local() ? res : undefined;
    };
    const read = React.useCallback(async (signal: AbortSignal) => { const res = await load(signal); return res && toTranscript(row, res, resolve); }, [agent.key, row, cache, resolve]);
    const readLatest = React.useCallback(async (signal: AbortSignal, held: readonly HostTranscriptTurn[]) => {
      signal.throwIfAborted();
      if (!held.length) return;
      const ids = new Set(held.map(t => t.turnId));
      let start = row.turns.length - 1;
      while (start >= 0 && !ids.has(row.turns[start]!.id)) start--;
      const res = start >= 0 ? await load(signal, start) : undefined;
      return res && project(row, start, res, resolve);
    }, [agent.key, row, cache, resolve]);
    const notes = React.useCallback((t: HostTranscript) => { const s = formatContextNote(t.turns.at(-1)?.context); return s ? note(s) : null; }, []);
    const authorRev = keys.map(k => `${k}=${resolve(k) ?? ""}`).join("\0");
    const readAgain = join(transcriptRevision(row), planRev, authorRev, refreshed === due ? refreshed : undefined);
    return h(Transcript, { agent, read, readLatest, readKey: `${agent.key}\0${row.key}`, readAgain, working,
      reading: words.reading, failed: words.failed, notes, openConversation, missing: note(words.missing(CONVERSATION_LIMIT)) });
  }

  return function ActivityTab({ agent, conversation, initialTranscript, close, openConversation }: ViewProps) {
    const rows = useSub(activity, () => activity.conversations(agent.key), [agent.key]);
    const status = useSub(sessions, () => sessions?.sessions(agent.key).map(r => `${r.key}\x01${r.busy === false ? 0 : 1}`).join("\0") ?? "", [agent.key, sessions]);
    const sessionStates = React.useMemo(() => {
      const map = new Map<string, string>();
      for (const r of status ? status.split("\0") : []) {
        const i = r.lastIndexOf("\x01"), k = r.slice(0, i);
        if (i < 1) continue;
        if (r.slice(i + 1) === "1") map.set(k, copy.sessions.working);
        else if (!map.has(k)) map.set(k, words.idle);
      }
      return map;
    }, [status]);
    const statusFor = (row: Conversation) => sessionStates.get(row.key) ?? (row.turns.some(t => t.outcome === "working") ? copy.sessions.working : undefined);
    const relay = agents?.relay?.(agent.key), conn = useSub(relay, () => relay?.snapshot(), [relay]);
    const session = conn?.status === "ready" ? conn.session : undefined, channels = session?.channels;
    React.useEffect(() => { const done: unknown = channels?.ensureList?.(); return typeof done === "function" ? done as () => void : undefined; }, [channels]);
    const listed = useLive(fn => channels?.subscribeList(fn) ?? noop, () => channels?.list(), [channels]);
    const channelMap = React.useMemo(() => new Map(listed?.channels.map(c => [c.id, c])), [listed]);
    const [cache] = React.useState(() => childCache(readChild, readSwarm));
    React.useEffect(() => { cache.prune(rows); }, [rows, cache]);
    React.useEffect(() => () => cache.clear(), [agent.key, cache]);

    const scope = config(agent.config).scope, channel = conversation?.channelId, root = conversation?.rootId;
    const here = channel ? rows.find(r => scope === "thread" && root && r.key === `${channel}/${root}`) ?? rows.find(r => r.key === channel) : undefined;
    const nav = useOpenTranscript(conversation, title, initialTranscript && { initial: here, ...initialTranscript }, close);
    const shown = nav.open && rows.find(r => r.key === nav.open?.key);
    React.useEffect(() => { if (nav.open && !shown) nav.back({ keepOwner: true }); }, [nav.open, nav, shown]);
    const hereId = React.useId(), recentId = React.useId();

    const label = (row: Conversation) => {
      if (!row.conversation) return { name: row.where };
      const id = row.key.split("/")[0] ?? row.key, sum = channelMap.get(id) ?? channels?.get?.(id), fallback = row.where.replace(/^#/, "").trim();
      if (!sum && row.where === "DM") return { name: "DM", icon: "chat" as const };
      const icon = sum?.channelType === "dm" || sum?.channelType === "solo" ? "chat" : sum?.private ? "lock" : sum || fallback ? "hash" : undefined;
      return { name: sum?.name?.trim() || fallback || id.slice(0, 8), icon } as const;
    };
    const channelLabel = (row: Conversation, tip?: string) => {
      const { name, icon } = label(row);
      return h("span", { className: "agy-ch", title: tip ?? name },
        icon && h("svg", { "aria-hidden": true, className: "agy-ico", "data-channel-icon": icon, width: 16, height: 16, viewBox: "0 0 24 24",
          fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" }, ...icons[icon].map((d, i) => h("path", { d, key: i }))),
        span("agy-title", name));
    };
    const rowView = (row: Conversation, aria: string, details: ReactNamespace.ReactNode[], tip?: string) => {
      const meta = details.filter(v => v !== undefined && v !== "").flatMap((v, i) => i ? [" · ", v] : [v]);
      return div("agy-row", span("agy-copy", channelLabel(row, tip), span("agy-note", ...meta)),
        button(words.viewTranscript, () => nav.show(row), `${words.viewTranscript}: ${aria}`));
    };
    const panel = shown && h(TranscriptView, { key: shown.key, row: shown, agent, session, cache, working: statusFor(shown) === copy.sessions.working, openConversation });
    const placeLabel = scope === "channel" || !root || here && !here.key.includes("/") ? "channel" : "thread";
    const same: Conversation[] = [], other: Conversation[] = [], chPrefix = channel ? channel + "/" : "";
    for (const r of rows) {
      if (r === here) continue;
      if (channel && r.conversation && (r.key === channel || r.key.startsWith(chPrefix))) same.push(r);
      else other.push(r);
    }
    const recent = same.length ? same.concat(other) : other;
    return h("div", { className: "agy-act", "data-agy-activity": "overview" },
      conversation && sec(hereId, "This " + placeLabel, here
        ? rowView(here, label(here).name, [statusFor(here), h(React.Fragment, { key: "time" }, "Last active ", time(here.at))])
        : div("agy-row", span("agy-field", span("agy-hd", words.noSessionHere(copy.type.title)), span("agy-note", words.startHint(placeLabel))))),
      sec(recentId, words.recentConversations, recent.length ? h("ul", { className: "agy-list" }, ...recent.map(row => {
        const rt = row.key.split("/")[1], desc = title(row);
        return h("li", { className: "agy-item", key: row.key }, rowView(row, desc, [row.conversation ? rt ? "Thread " + rt.slice(0, 8) : "Channel" : words.standalone, statusFor(row), time(row.at)], desc));
      })) : note(conversation ? words.emptyRecent : words.empty)),
      shown && h(Subview, { title: title(shown), backLabel: words.backToProfile, onBack: nav.back, children: h("div", { className: "agy-act", "data-agy-activity": "transcript" }, panel) }));
  };
}
