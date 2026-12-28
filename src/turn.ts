import { AcpError, SetupTimeoutError, isDiskFullError, isMcpInitFailure, isMissingSessionError, isResumeConnectionLoss, verificationChallenge } from "./acp";
import { base64 } from "./prompt";
import { copy } from "./copy";
import type { Json } from "./host";
import { isFinishedReply, isNativeId, logStepAfter, turnFailure, type ChildRoster, type LiveWork, type SessionLog, type TurnFailure } from "./state";
import { isNativeTool, isProxiedMcpTool, isQuestionTool, isSubagentTool, isSwarmTool } from "./tools";
import type { ReleasedCommands } from "./work";

const second = 1000, minute = 60_000, hour = 60 * minute, encoder = new TextEncoder();
export const PROMPT_SILENCE_MS = 15 * minute, SILENCE_OUTCOME_TIMEOUT_MS = 5000, HOLD_PROBE_TIMEOUT_MS = 10000;
export const UNSETTLED_REPLY_VERIFY_MS = 10 * second, UNSETTLED_REPLY_MAX_RETRIES = 2, ADC_MAX_PROCESS_AGE_MS = 45 * minute;
const HOOK_CONTINUE_BASELINE_MAX_RETRIES = 3;
export const CLOCK_SLICE_MS = minute, HOST_SLEEP_TOLERANCE_MS = 10000, HOLD_SILENCE_MS = 30 * minute;
export const SCHEDULE_HOLD_MAX_MS = 4 * hour, OPEN_REPLY_MS = 2 * minute, HOLD_QUIET_MS = 3000;
export const UNREQUESTED_CANCEL_EXIT_GRACE_MS = 3000, CANCEL_WAIT_MS = 15000;
export const PARK_IDLE_MS = 30 * minute, PARK_BUFFER_LIMIT = 4 * 1024 * 1024, PARK_REQUEST_MS = 30000;
export const PARK_WAKE_LIMIT = 8, PIN_MAX_MS = 4 * hour, SILENT_COMPACTION_MIN_TOKENS = 20000;

export type ProcessPhase = "starting" | "ready" | "retiring" | "draining_leaked" | "closed";
export type ProcessRef = { readonly member: string; readonly lane?: string; readonly active: number };
export type ProcessRunRef = { readonly member: string; readonly key: string; readonly execKey?: string };
export type ProcessReservationRef = { readonly member: string; readonly key: string };
export const runUsesProcess = (run: ProcessRunRef, proc: Pick<ProcessRef, "member" | "lane">) =>
  run.member === proc.member && (proc.lane === undefined || (run.execKey ?? run.key) === proc.lane);
export const reservationUsesProcess = (res: ProcessReservationRef, proc: Pick<ProcessRef, "member" | "lane">) =>
  res.member === proc.member && (proc.lane === undefined || res.key === proc.lane);
export function isProcessInUse(
  proc: ProcessRef,
  runs: Iterable<ProcessRunRef>,
  reservations: Iterable<ProcessReservationRef>,
  ignoreRun?: ProcessRunRef,
) {
  if (proc.active > 0) return true;
  for (const r of runs) if (r !== ignoreRun && runUsesProcess(r, proc)) return true;
  for (const res of reservations) if (reservationUsesProcess(res, proc)) return true;
  return false;
}
export type ResumeState = { attempt: "resume" | "reauthed" | "fresh"; process: "original" | "replaced" };
export const initialResumeState = (resume: boolean): ResumeState => ({ attempt: resume ? "resume" : "fresh", process: "original" });
export function resumeStep(state: ResumeState, method: "session/new" | "session/resume", error: unknown, disconnect: unknown) {
  if (verificationChallenge(error)) return { step: "fail" } as const;
  const unauth = error instanceof AcpError && error.code === -32000;
  if (unauth && state.attempt !== "reauthed") return { step: "reauthenticate_then_retry", next: { ...state, attempt: "reauthed" } } as const;
  if (method === "session/new" || unauth || isDiskFullError(error) || isMcpInitFailure(error)) return { step: "fail" } as const;
  const attempt = state.attempt === "reauthed" ? "reauthed" : "fresh";
  if (error instanceof SetupTimeoutError || isResumeConnectionLoss(error, disconnect))
    return state.process === "replaced" ? { step: "fail" } as const : { step: "fresh_on_new_process", next: { process: "replaced", attempt } } as const;
  return { step: "fresh_on_this_process", next: { process: state.process, attempt } } as const;
}
export function settingOutcome(category: string, explicit: boolean, offered: boolean, error?: unknown, empty = false) {
  if (error !== undefined) return category === "thought_level" && error instanceof AcpError && error.code === -32602 ? "skip" : "fail";
  if (category === "model" && empty) return "empty_catalog";
  if (offered) return "apply";
  if (category === "model" && explicit) return "set";
  return explicit && category !== "thought_level" ? "fail" : "skip";
}
export function systemPromptPlacement(caps: Json, text: string, eagerMcpServers: readonly string[] = []) {
  const append = caps._meta?.antigravity?.systemPrompt?.append === true;
  const agy = { ...(append && { systemPrompt: { append: text } }), ...(eagerMcpServers.length && { eagerMcpServers: [...eagerMcpServers] }) };
  const params = Object.keys(agy).length ? { _meta: { antigravity: agy } } : {};
  return append ? { params } : { params, prompt: text };
}
export const sessionCloseStep = (connected: boolean, retiring: boolean, supported: boolean, busy: boolean) =>
  !connected || retiring ? "skip" : supported && !busy ? "close" : "retire";
export const isSilentCompaction = (before?: number, after?: number) =>
  before !== undefined && after !== undefined && Number.isFinite(before) && before >= SILENT_COMPACTION_MIN_TOKENS && after > 0 && after < before / 2;
export async function instructionDigest(text: string) {
  return base64(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export const sendInstructions = (slash: boolean, compacted: boolean, prior: string | undefined, current: string) => !slash && (compacted || prior !== current);
export const isRoomError = (error: unknown) => error === "Too many processes are running" || error === "Too many MCP servers are running";
export { isMissingSessionError };

export type TrackedTool = {
  name?: string; title?: string; kind?: string; status?: string; daemon?: boolean;
  mcp?: boolean; proxied?: boolean; swarmAdd?: boolean; childSession?: string; questions?: unknown; seq?: number;
  progressAt?: number; detached?: "awaited" | "released"; taskId?: string; taskIdConflict?: boolean;
};
type Asking = { id: string; text: string };
type ChildEntry = ChildRoster extends ReadonlyMap<string, infer V> ? V : never;
export type TurnCarryover = { tools: ReadonlyMap<string, TrackedTool>; children: ChildRoster; replyOpen: boolean; last: number; asking?: Asking };
type MutableCarryover = { tools: Map<string, TrackedTool>; children: Map<string, ChildEntry>; replyOpen: boolean; last: number; asking?: Asking };
export type SwarmActivity = { tokens: ReadonlyMap<string, string>; holdsDeadline: boolean };
export type SwarmProbe = { status: "idle" } | { status: "active"; activity: SwarmActivity } | { status: "unknown" };
export const emptyCarryover = (now: number): MutableCarryover => ({ tools: new Map(), children: new Map(), replyOpen: false, last: now });
const cloneCarryover = (c: TurnCarryover): MutableCarryover => ({ ...c, tools: new Map(c.tools), children: new Map(c.children) });

const TEXT_UPDATES = new Set(["agent_message", "agent_message_chunk", "agent_thought", "agent_thought_chunk"]);
const OPEN_UPDATES = new Set(["tool_call", "tool_call_update", "plan", "plan_update", "plan_removed", "compaction_update", "compaction_summary_chunk"]);
const OUT_UPDATES = new Set([
  "agent_message", "agent_message_chunk", "agent_thought", "agent_thought_chunk",
  "tool_call", "tool_call_update", "tool_call_content_chunk",
  "terminal_output_chunk", "terminal_update",
  "plan", "plan_update", "plan_removed",
  "compaction_update", "compaction_summary_chunk",
]);
const isTextUpdate = (k: unknown): k is string => typeof k === "string" && TEXT_UPDATES.has(k);
const isOpenUpdate = (k: unknown): k is string => typeof k === "string" && OPEN_UPDATES.has(k);
const isOutUpdate = (k: unknown): k is string => typeof k === "string" && OUT_UPDATES.has(k);
const isCmdUpdate = (k: unknown): k is string =>
  k === "tool_call_update" || k === "tool_call_content_chunk" || typeof k === "string" && k.startsWith("terminal_");
const DISCOVER_RE = /^(?:run |running )?(?:send_message|manage_subagents|post_message)\??$/i;
const EXACT_TASK_ID_RE = /^[A-Za-z0-9-]+\/task-\d+$/;
const LAUNCH_TASK_ID_RE = /^Tool is running as a background task with task id: ([A-Za-z0-9-]+\/task-\d+)(?:\r?\n|$)/u;
const TASK_ID_FIELDS = ["taskId", "task_id", "backgroundTaskId", "background_task_id"] as const;
const plainObj = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
function addLaunchTaskIds(text: unknown, out: Set<string>) {
  if (typeof text !== "string") return;
  const id = LAUNCH_TASK_ID_RE.exec(text)?.[1];
  if (id) out.add(id);
}
function extractFrameTaskIds(frame: Json): readonly string[] {
  const found = new Set<string>();
  const addStructured = (obj: Record<string, unknown> | undefined) => {
    if (!obj) return;
    for (const k of TASK_ID_FIELDS) {
      const raw = obj[k], v = typeof raw === "string" ? raw.trim() : "";
      if (EXACT_TASK_ID_RE.test(v)) found.add(v);
    }
  };
  addStructured(plainObj(frame._meta?.antigravity));
  if (typeof frame.rawOutput === "string") {
    addLaunchTaskIds(frame.rawOutput, found);
  } else {
    const rawOut = plainObj(frame.rawOutput);
    if (rawOut) {
      addStructured(rawOut);
      addLaunchTaskIds(rawOut.output, found);
      addLaunchTaskIds(rawOut.text, found);
      addLaunchTaskIds(rawOut.message, found);
    }
  }
  const scanContent = (entry: unknown) => {
    if (typeof entry === "string") { addLaunchTaskIds(entry, found); return; }
    const rec = plainObj(entry);
    if (!rec) return;
    addLaunchTaskIds(rec.text, found);
    const inner = plainObj(rec.content);
    if (inner) addLaunchTaskIds(inner.text, found);
  };
  if (Array.isArray(frame.content)) for (const item of frame.content) scanContent(item);
  else scanContent(frame.content);
  return [...found];
}
function mergeTaskId(existing: Pick<TrackedTool, "taskId" | "taskIdConflict">, foundIds: readonly string[]) {
  if (existing.taskIdConflict) return { taskId: undefined, taskIdConflict: true as const };
  const merged = new Set<string>(existing.taskId ? [existing.taskId] : []);
  for (const id of foundIds) merged.add(id);
  if (merged.size > 1) return { taskId: undefined, taskIdConflict: true as const };
  if (merged.size === 1) return { taskId: [...merged][0]!, taskIdConflict: undefined };
  return { taskId: undefined, taskIdConflict: undefined };
}

const finished = (t?: TrackedTool) => t?.status === "completed" || t?.status === "cancelled" || t?.status === "failed";
const running = (t: TrackedTool) => t.status === "running" || t.status === "in_progress";
const plainTool = (t: TrackedTool) => !t.mcp && !t.proxied && (!t.kind || t.kind === "other");
const nativeTool = (t: TrackedTool, name: string) => isNativeTool(name, t.name, t.title, t.kind, t.mcp);
const isSchedule = (t: TrackedTool) => nativeTool(t, "schedule") && !t.daemon;
const isWorkflow = (t: TrackedTool) => nativeTool(t, "run_workflow");
const isCommand = (t: TrackedTool) => t.kind === "execute" && !t.proxied && !t.mcp;
const isDetachableCommand = (t?: TrackedTool) => !!t && isCommand(t) && running(t) && !t.daemon;
const longRunning = (t: TrackedTool) => running(t) && (isSchedule(t) || isWorkflow(t));
const blockingChildren = (children: ChildRoster) => {
  for (const c of children.values()) if (c.status === "running" || c.status === "launched") return true;
  return false;
};
const isDetachedCommand = (t: TrackedTool) => t.detached !== undefined && isCommand(t) && !t.daemon;
const isReleasedDetachedCommand = (t: TrackedTool, now?: number) =>
  isDetachedCommand(t) && (t.detached === "released" || now !== undefined && running(t) && t.progressAt !== undefined && now - t.progressAt >= HOLD_SILENCE_MS);
export function hasReleasedRunningCommand(state: Pick<TurnCarryover, "tools">, now?: number) {
  for (const t of state.tools.values()) if (running(t) && isReleasedDetachedCommand(t, now)) return true;
  return false;
}
const isAwaitedCommand = (t: TrackedTool, now?: number) =>
  running(t) && isCommand(t) && !t.daemon && !isReleasedDetachedCommand(t, now);
const parkedTool = (t: TrackedTool, now?: number) =>
  !t.daemon && !finished(t) && t.status !== "pending" && t.status !== "requiresAction" && t.status !== undefined && !isReleasedDetachedCommand(t, now);
export function hasParkedWork(state: Pick<TurnCarryover, "tools" | "children">, now?: number) {
  if (blockingChildren(state.children)) return true;
  for (const t of state.tools.values()) if (parkedTool(t, now)) return true;
  return false;
}
export function releasedCommands(carry?: TurnCarryover, now?: number): ReleasedCommands | undefined {
  if (!carry?.tools.size) return;
  let toolIds: Set<string> | undefined, taskIds: Set<string> | undefined, taskOwners: Map<string, string> | undefined, activeToolIds: Set<string> | undefined;
  const activeTaskIds = new Set<string>();
  for (const [id, t] of carry.tools) {
    if (isReleasedDetachedCommand(t, now)) {
      (toolIds ??= new Set()).add(id);
    } else if (!finished(t)) {
      (activeToolIds ??= new Set()).add(id);
      if (!t.taskIdConflict && t.taskId) activeTaskIds.add(t.taskId);
    }
  }
  if (!toolIds) return;
  for (const id of toolIds) {
    const t = carry.tools.get(id)!;
    if (!t.taskIdConflict && t.taskId && !activeTaskIds.has(t.taskId)) {
      (taskIds ??= new Set()).add(t.taskId);
      (taskOwners ??= new Map()).set(t.taskId, id);
    }
  }
  return { toolIds, ...(taskIds && { taskIds }), ...(taskOwners && { taskOwners }), ...(activeToolIds && { activeToolIds }) };
}
function releaseSilentDetached(carry: MutableCarryover, now: number) {
  for (const [id, t] of carry.tools) {
    if (t.detached === "awaited" && isReleasedDetachedCommand(t, now)) {
      carry.tools.set(id, { ...t, detached: "released" });
    }
  }
}
function shiftToolProgress(carry: MutableCarryover, delta: number) {
  if (!(delta > 0)) return;
  for (const [id, t] of carry.tools) {
    if (t.progressAt !== undefined) {
      carry.tools.set(id, { ...t, progressAt: t.progressAt + delta });
    }
  }
}
export const pendingQuestion = (s: Pick<TurnCarryover, "asking" | "tools">) => !!s.asking && s.tools.get(s.asking.id)?.status === "pending";
const toolFrame = (f: Json) => (f.sessionUpdate === "tool_call" || f.sessionUpdate === "tool_call_update") && typeof f.toolCallId === "string";
const sleepTime = (now: number, expected: number) => now - expected > HOST_SLEEP_TOLERANCE_MS ? now - expected : 0;
export function scheduleSleepAware(fn: () => void, ms: number, clock: () => number = Date.now) {
  let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = clock() + Math.max(0, ms);
  const armNext = (now: number) => {
    if (cancelled) return;
    const delay = Math.min(CLOCK_SLICE_MS, Math.max(0, deadline - now));
    const expected = now + delay;
    timer = setTimeout(() => {
      timer = undefined;
      if (cancelled) return;
      const fired = clock();
      deadline += sleepTime(fired, expected);
      if (fired >= deadline) { cancelled = true; fn(); }
      else armNext(fired);
    }, delay);
  };
  armNext(clock());
  return () => { cancelled = true; clearTimeout(timer); timer = undefined; };
}
const parkDeadline = (p: Parked) => Math.max(p.at, p.carryover.last) + PARK_IDLE_MS;

function recordFrame(state: MutableCarryover, frame: Json, now: number, seq: number) {
  const kind = frame.sessionUpdate, isTool = toolFrame(frame);
  const prevTool = isTool ? state.tools.get(frame.toolCallId) : undefined;
  const cmdProgress = !state.replyOpen && kind === "tool_call_update" && isDetachableCommand(prevTool) &&
    frame.rawInput?.IsDaemon !== true && (frame.status === undefined || frame.status === "running" || frame.status === "in_progress");
  if (isOutUpdate(kind) || kind === "usage_update") state.last = now;
  if (kind === "usage_update") state.replyOpen = false;
  else if (!cmdProgress && (isOpenUpdate(kind) || (kind === "agent_message_chunk" || kind === "agent_thought_chunk") && typeof frame.content?.text === "string" && !!frame.content.text.trim())) state.replyOpen = true;
  if (!isTool) {
    if (kind === "tool_call_content_chunk" && typeof frame.toolCallId === "string") {
      const existing = state.tools.get(frame.toolCallId);
      if (existing) state.tools.set(frame.toolCallId, { ...existing, progressAt: now });
    }
    if (state.asking && kind === "agent_message_chunk" && frame.content?.type === "text" && typeof frame.content.text === "string")
      state.asking = { ...state.asking, text: state.asking.text + frame.content.text };
    return;
  }
  const id = frame.toolCallId, freshCall = kind === "tool_call" && finished(prevTool);
  const tool: TrackedTool = freshCall ? { seq, status: "pending", progressAt: now } : { seq, ...prevTool, progressAt: now };
  for (const k of ["name", "title", "kind", "status"] as const) if (typeof frame[k] === "string") tool[k] = frame[k];
  const swarm = frame._meta?.antigravity?.swarm, action = swarm?.action ?? frame.rawInput?.action;
  if (swarm?.tool === "swarm") tool.name = "swarm";
  if (typeof action === "string") tool.swarmAdd = action.trim().toLowerCase() === "add";
  if (typeof frame.rawInput?.IsDaemon === "boolean") tool.daemon = frame.rawInput.IsDaemon;
  if (frame.rawInput?.questions !== undefined) tool.questions = frame.rawInput.questions;
  if (frame._meta?.is_mcp_tool_call === true) tool.mcp = true;
  if (isProxiedMcpTool(tool.name, tool.title) ||
    typeof frame.rawInput?.ServerName === "string" && frame.rawInput.ServerName.trim() &&
    typeof frame.rawInput?.ToolName === "string" && frame.rawInput.ToolName.trim()) tool.proxied = true;
  const mergedTask = mergeTaskId(tool, extractFrameTaskIds(frame));
  if (mergedTask.taskIdConflict) { delete tool.taskId; tool.taskIdConflict = true; }
  else if (mergedTask.taskId) tool.taskId = mergedTask.taskId;
  const childId = frame.rawOutput?.conversation_id;
  if (typeof childId === "string" && isNativeId(childId.trim())) tool.childSession = childId.trim();
  state.tools.set(id, tool);
  if (freshCall) {
    if (state.asking?.id === id) state.asking = undefined;
    if (state.children.get(id)?.status === "finished") state.children.delete(id);
  }
  const externalMcp = !!(tool.mcp || tool.proxied);
  if (externalMcp) {
    state.children.delete(id);
    if (state.asking?.id === id) state.asking = undefined;
  }
  if (plainTool(tool) && (isSubagentTool(tool.name, tool.title) || tool.swarmAdd && isSwarmTool(tool.name, tool.title))) {
    const cur = state.children.get(id), sessions = new Set(cur?.sessions);
    if (tool.childSession) sessions.add(tool.childSession);
    state.children.set(id, {
      sessions: [...sessions], status: tool.status === "failed" || tool.status === "cancelled" ? "finished" : cur?.status ?? "launched",
    });
  }
  if (frame.status === "pending" && isQuestionTool(tool.name, tool.title, externalMcp)) state.asking = { id, text: "" };
}
function question(state: TurnCarryover) {
  if (!pendingQuestion(state)) return;
  const asking = state.asking!, raw = state.tools.get(asking.id)?.questions, groups: string[][] = [];
  if (Array.isArray(raw)) for (const row of raw) {
    const prompt = typeof row?.question === "string" && row.question.trim();
    if (!prompt) continue;
    const opts: string[] = Array.isArray(row.options) ? row.options.filter((v: unknown): v is string => typeof v === "string" && !!v.trim()) : [];
    groups.push([prompt, ...opts.map((o, i) => `- [${i + 1}] ${o.trim()}`)]);
  }
  const text = asking.text.trim();
  if (text && groups.flat().every(line => text.split("\n").some(v => v.trim() === line))) return text;
  return groups.map(g => g.join("\n")).join("\n\n") || undefined;
}

export type WarmCloseReason = "idle" | "evicted" | "wake_limit" | "buffer_limit" | "dropped" | "unhealthy" | "disposed" | "replaced";
export type WarmActivityNotice = { reason: "wake_limit" | "buffer_limit" | "dropped"; title: string; description: string; wakes: number; notifyThread: boolean };
export type WarmPhase = "busy" | "acquiring" | "parked_quiet" | "parked_waking" | "closing" | "closed";
export type WarmConversationMeta = { system: string; instructions: string; scope: string; team: string | undefined; topLevel: boolean };
export type Parked = {
  period: string; at: number; carryover: MutableCarryover; frames: { frame: Json; bytes: number }[];
  toolFrameIdx?: Map<string, number>;
  bytes: number; wakes: number; supportsWake: boolean; wakeFromFrame?: boolean;
  pin?: { since?: number; recheck: number; probe?: number; reason?: "live" | "released_command" };
};
type WarmIo = {
  requestWake(period: string): void; recordNotice(notice: WarmActivityNotice): void;
  probeLiveWork(probe: number): void; closeSession(reason: WarmCloseReason): void;
};
function createWarm(io: WarmIo) {
  let phase: WarmPhase = "busy", parking: Parked | undefined, timer: ReturnType<typeof setTimeout> | undefined, timerAt: number | undefined, accepted: string | undefined;
  const isParked = () => phase === "parked_quiet" || phase === "parked_waking";
  const clearTimer = () => { clearTimeout(timer); timer = undefined; timerAt = undefined; };
  function arm(now: number) {
    if (!parking || !isParked()) { clearTimer(); return; }
    const delay = parking.pin?.probe !== undefined ? CLOCK_SLICE_MS : Math.min(CLOCK_SLICE_MS, Math.max(0, Math.max(parkDeadline(parking), parking.pin?.recheck ?? 0) - now));
    const target = now + delay;
    if (timerAt !== undefined && timerAt >= now && timerAt <= target) return;
    clearTimeout(timer);
    timerAt = target;
    timer = setTimeout(() => { timer = undefined; timerAt = undefined; tick(Date.now(), target); }, delay);
  }
  function tick(now: number, expected: number) {
    const p = parking;
    if (!isParked() || !p) return;
    const late = sleepTime(now, expected);
    p.at += late; shiftToolProgress(p.carryover, late); p.carryover.last += late;
    if (p.pin) { p.pin.recheck += late; if (p.pin.since !== undefined) p.pin.since += late; }
    releaseSilentDetached(p.carryover, now);
    if (now < Math.max(parkDeadline(p), p.pin?.recheck ?? 0) || p.pin?.probe !== undefined) return arm(now);
    p.pin = { recheck: now, ...p.pin, probe: now };
    let live = pendingQuestion(p.carryover);
    if (!live) for (const t of p.carryover.tools.values()) if (longRunning(t) || isCommand(t) && parkedTool(t, now)) { live = true; break; }
    if (live) onLiveWork(now, now, "live");
    else { arm(now); io.probeLiveWork(now); }
  }
  function isCurrentWake(period?: string, allowAccepted = false) {
    return !!period && (phase === "parked_waking" ? parking?.period === period
      : allowAccepted && (phase === "acquiring" || phase === "busy") && accepted === period);
  }
  function requestClose(reason: WarmCloseReason) {
    if (phase === "closing" || phase === "closed") return;
    clearTimer(); phase = "closing";
    const l = copy.activity.warmClosed, wakes = parking?.wakes ?? 0;
    const n = reason === "wake_limit" ? { title: l.wakeLimitTitle, description: l.wakeLimitDescription(PARK_WAKE_LIMIT), notifyThread: true }
      : reason === "buffer_limit" ? { title: l.bufferLimitTitle, description: l.bufferLimitDescription, notifyThread: false }
      : reason === "dropped" ? { title: l.droppedWakeTitle, description: l.droppedWakeDescription, notifyThread: false } : undefined;
    if (n) io.recordNotice({ reason: reason as WarmActivityNotice["reason"], wakes, ...n });
    io.closeSession(reason);
  }
  function onLiveWork(probe: number, now: number, work: LiveWork) {
    const p = parking;
    if (!isParked() || !p || p.pin?.probe !== probe) return;
    const deadline = parkDeadline(p), since = p.pin.since ?? now, expired = now - since >= PIN_MAX_MS;
    const releasedCmd = work === "idle" && hasReleasedRunningCommand(p.carryover, now);
    if ((work === "idle" && !releasedCmd || expired) && now >= deadline) return requestClose("idle");
    p.pin = work === "idle" && !releasedCmd ? undefined
      : { since, recheck: expired ? deadline : now + PARK_IDLE_MS, reason: releasedCmd ? "released_command" : "live" };
    arm(now);
  }
  function onHeldRequest(now: number) {
    const p = parking;
    if (!p?.supportsWake || !isParked()) return;
    const first = phase === "parked_quiet";
    if (first && p.wakes >= PARK_WAKE_LIMIT) return requestClose("wake_limit");
    p.carryover.last = Math.max(p.carryover.last, now);
    phase = "parked_waking";
    if (first) p.wakes++;
    arm(now);
    if (first) io.requestWake(p.period);
  }
  function onHeldCancelled(now: number, nextPeriod: string, hasOtherHeld: boolean) {
    const p = parking;
    if (phase !== "parked_waking" || !p || hasOtherHeld || p.wakeFromFrame) return;
    phase = "parked_quiet";
    p.wakes = Math.max(0, p.wakes - 1);
    p.period = nextPeriod;
    arm(now);
  }
  return {
    get phase() { return phase; }, set phase(v: WarmPhase) { phase = v; },
    get parking() { return parking; }, set parking(v: Parked | undefined) { parking = v; },
    get parked() { return isParked(); },
    isCurrentWake, onLiveWork, onHeldRequest, onHeldCancelled, requestClose,
    park(now: number, period: string, carryover: TurnCarryover, wakes: number, supportsWake = true) {
      if (phase !== "busy" && phase !== "acquiring") return;
      parking = { period, at: now, carryover: cloneCarryover(carryover), wakes, supportsWake, frames: [], toolFrameIdx: new Map(), bytes: 0 };
      phase = "parked_quiet"; accepted = undefined;
      arm(now);
    },
    onFrame(now: number, frame: Json) {
      const p = parking;
      if (!p || !isParked() && phase !== "acquiring") return;
      const isTool = toolFrame(frame);
      const evidence = (frame.sessionUpdate === "agent_message_chunk" || frame.sessionUpdate === "agent_message") &&
        typeof frame.content?.text === "string" && !!frame.content.text.trim() || isTool && (frame.status === "completed" || frame.status === "failed");
      const waking = evidence && phase === "parked_quiet" && p.supportsWake;
      if (waking && p.wakes >= PARK_WAKE_LIMIT) return requestClose("wake_limit");
      recordFrame(p.carryover, frame, now, 0);
      p.carryover.last = now;
      if (p.pin && isParked()) p.pin = { recheck: p.pin.recheck, ...(p.pin.reason && { reason: p.pin.reason }) };
      const idx = frame.sessionUpdate === "tool_call_update" && isTool ? p.toolFrameIdx?.get(frame.toolCallId) ?? -1 : -1;
      const old = idx >= 0 ? p.frames[idx] : undefined, data = old ? { ...old.frame, ...frame, sessionUpdate: old.frame.sessionUpdate } : frame;
      const bytes = encoder.encode(JSON.stringify(data)).byteLength, size = p.bytes + bytes - (old?.bytes ?? 0);
      if (size > PARK_BUFFER_LIMIT) { if (isParked()) { if (waking) p.wakes++; requestClose("buffer_limit"); } return; }
      p.bytes = size;
      if (old) p.frames[idx] = { frame: data, bytes };
      else {
        const pos = p.frames.push({ frame: data, bytes }) - 1;
        if (isTool) {
          const map = p.toolFrameIdx ??= new Map();
          if (frame.sessionUpdate === "tool_call" || !map.has(frame.toolCallId)) map.set(frame.toolCallId, pos);
        }
      }
      if (evidence && isParked() && p.supportsWake) p.wakeFromFrame = true;
      if (waking) onHeldRequest(now); else arm(now);
    },
    onWakeDropped(period: string) { if (phase === "parked_waking" && isCurrentWake(period)) requestClose("dropped"); },
    beginAcquire(period?: string) {
      if (!isParked() || period !== undefined && !isCurrentWake(period)) return false;
      clearTimer(); phase = "acquiring"; accepted = period;
      return true;
    },
    activate() {
      if (phase !== "acquiring") return;
      const d = parking; parking = undefined; phase = "busy";
      return d;
    },
    markClosed() { clearTimer(); phase = "closed"; parking = undefined; },
  };
}
export type WarmController = ReturnType<typeof createWarm>;
export const WarmController = function WarmController(this: object, io: WarmIo) {
  return Object.setPrototypeOf(createWarm(io), Object.getPrototypeOf(this));
} as unknown as new (io: WarmIo) => WarmController;
export const createWarmController = (io: ConstructorParameters<typeof WarmController>[0]) => new WarmController(io);

type WarmSlot = {
  ctrl: WarmController; sessionId: string; sameProcess: boolean; processConnected: boolean; processPhase: ProcessPhase;
  serverClosed: boolean; identity: string; cwd: string; conversation?: WarmConversationMeta;
  openWirePrompts?: number; hasLiveWirePrompt?: (at?: number, carry?: TurnCarryover) => boolean; hasOutlivingSteer?: boolean; openHooks?: number;
};
export function hasCarryoverRetiringWork(
  carry: TurnCarryover,
  opts: { liveWirePrompt?: boolean; hasOutlivingSteer?: boolean; openHooks?: number; frames?: number },
  at = Date.now(),
) {
  return !!opts.liveWirePrompt || !!opts.hasOutlivingSteer || !!opts.openHooks || !!opts.frames ||
    hasParkedWork(carry, at) || hasReleasedRunningCommand(carry, at) || pendingQuestion(carry);
}
export function hasRetiringWork(s: { ctrl: WarmController; hasOutlivingSteer?: boolean; openWirePrompts?: number; hasLiveWirePrompt?: (at?: number, carry?: TurnCarryover) => boolean; openHooks?: number }, at = Date.now()) {
  const p = s.ctrl.parking;
  if (!p) return false;
  const liveWirePrompt = s.hasLiveWirePrompt ? s.hasLiveWirePrompt(at, p.carryover) : !!s.openWirePrompts;
  return hasCarryoverRetiringWork(p.carryover, { liveWirePrompt, hasOutlivingSteer: s.hasOutlivingSteer, openHooks: s.openHooks, frames: p.frames.length }, at);
}
export function canReuseWarm(slot: WarmSlot, req: { savedSessionId?: string; identity: string; cwd: string; conversation?: WarmConversationMeta; wakePeriod?: string; requireQuiet?: boolean }, at = Date.now()) {
  const { ctrl } = slot, retiringWake = slot.processPhase === "retiring" && req.wakePeriod !== undefined;
  const retiringLive = slot.processPhase === "retiring" && req.wakePeriod === undefined && !req.requireQuiet && hasRetiringWork(slot, at);
  if (!ctrl.parked || !slot.sameProcess || !slot.processConnected || slot.serverClosed || slot.processPhase !== "ready" && !retiringWake && !retiringLive) return false;
  if (slot.cwd !== req.cwd || slot.identity !== req.identity || slot.sessionId !== req.savedSessionId && !(retiringWake && req.savedSessionId === undefined)) return false;
  if (req.conversation && (!slot.conversation || Object.entries(req.conversation).some(([k, v]) => slot.conversation?.[k as keyof WarmConversationMeta] !== v))) return false;
  if (req.wakePeriod !== undefined && !ctrl.isCurrentWake(req.wakePeriod)) return false;
  return !req.requireQuiet || ctrl.phase === "parked_quiet" && !hasRetiringWork(slot, at);
}
type QuietSlot = { ctrl: WarmController; hasOutlivingSteer?: boolean; openWirePrompts?: number; hasLiveWirePrompt?: (at?: number) => boolean; openHooks?: number };
function baseQuietSlot(s: QuietSlot, at: number) {
  const p = s.ctrl.parking;
  const wireOpen = s.hasLiveWirePrompt ? s.hasLiveWirePrompt(at) : !!s.openWirePrompts;
  return !!p && s.ctrl.phase === "parked_quiet" && !s.hasOutlivingSteer && !wireOpen && !s.openHooks && !p.frames.length &&
    !hasParkedWork(p.carryover, at) && !pendingQuestion(p.carryover) && ![...p.carryover.tools.values()].some(longRunning);
}
export function isQuietSlot(s: QuietSlot, at = Date.now()) {
  const p = s.ctrl.parking;
  return baseQuietSlot(s, at) && !p!.pin && !hasReleasedRunningCommand(p!.carryover, at);
}
function isReleasedCommandSlot(s: QuietSlot, at: number) {
  const p = s.ctrl.parking;
  return baseQuietSlot(s, at) && hasReleasedRunningCommand(p!.carryover, at) &&
    (!p!.pin || p!.pin.probe === undefined && p!.pin.reason === "released_command");
}
export function selectRoom<T extends QuietSlot>(slots: readonly T[], frees: (slot: T) => boolean = () => true, at = Date.now()) {
  const last = (s: T) => Math.max(s.ctrl.parking!.at, s.ctrl.parking!.carryover.last);
  const pickOldest = (candidates: T[]) => candidates.reduce<T | undefined>((old, s) => !old || last(s) < last(old) ? s : old, undefined);
  const eligible = slots.filter(frees);
  return pickOldest(eligible.filter(s => isQuietSlot(s, at)))
    ?? pickOldest(eligible.filter(s => isReleasedCommandSlot(s, at)));
}

export type TurnPhase = "prompting" | "verifying_unsettled_reply" | "probing_silence_work" | "probing_silence_outcome" | "awaiting_resume" | "holding" | "probing_hold_outcome" | "waiting_steers" | "cancelling" | "awaiting_cancel_exit" | "draining_failure" | "ended";
export type TurnEnd = { outcome: "ok" | "stopped" | "failed"; failure?: TurnFailure; retired?: boolean; reportBackground?: true; hookTerminated?: true; detached?: true };
export type HookContinueBaselineContext = { preStopMax?: number; preStopInode?: string; hookContinuedAt: number; continuationsSinceBaseline: number };
export type HookContinueBaselineResult = { status: "resolved"; log: SessionLog } | { status: "ambiguous" } | { status: "failed" };
export type TurnIo = {
  setTimer(ms: number): void; clearTimer(): void;
  hasOpenAgentRequests(children: readonly string[]): boolean; hasOpenHooks?(): boolean; hasSiblingSession(): boolean;
  probeSilenceLog(seq: number, since: number, turnSince: number): void;
  probeUnsettledReply(seq: number, since: number, turnSince: number, includeUser: boolean): void;
  probeHookContinueBaseline?(seq: number, ctx: HookContinueBaselineContext): void;
  probeHoldLog(seq: number, since: number, turnSince: number): void;
  seedSwarm(seq: number): void; probeSwarm(seq: number): void;
  probePendingReply(seq: number, includeUser: boolean): void; captureBaseline(includeUser: boolean): void;
  probeChildren(seq: number, children: ChildRoster): void;
  onAwaitingResume?(delayMs: number): void;
  sendContinue(): void; sendFollowUp(): void; requireRestart(): void;
  terminalizeTools(ids: readonly string[], status: "cancelled" | "failed"): void;
  reportChildFrame(frame: Json): void;
  sendCancel(): void; abortPrompt(): void; cancelOrCloseRpc(): void; retirePrompt(): void;
  releaseRetired(target: "session" | "process"): void;
  disableSteer(): void; drainTools(): void; forgetSession(): void; postQuestion(text: string): void; finish(result: TurnEnd): void;
};
type TurnOptions = { now: number; postPromptStream?: boolean; settleSchedules?: boolean; canDetachCommands?: boolean; hasSwarmProbe?: boolean; carryover?: TurnCarryover; wakes?: number };

export function createTurnMachine(options: TurnOptions, io: TurnIo) {
  let phase: TurnPhase = "prompting", promptSeq = 0, wakes = options.wakes ?? 0;
  let firstBaseline: SessionLog | undefined, holdBaseline: SessionLog | undefined, promptLog: SessionLog | undefined;
  let state: MutableCarryover = options.carryover ? cloneCarryover(options.carryover) : emptyCarryover(options.now);
  let heard = options.now, agentHeard = options.now, toolProgress = options.now;
  let quietUntil: number | undefined, verifyAt: number | undefined, resumeAt: number | undefined, cancelUntil = 0, timerAt: number | undefined;
  let childPoll: { next: number; delay: number; token?: string } | undefined;
  let readingChildren: { seq: number; again: boolean; discovery: boolean } | undefined;
  let childProbe = 0, replyProbe = 0, silenceProbe = 0, verifyProbe = 0, verifyRetries = 0, holdProbe = 0, hookContinueProbe = 0, hookContinueRetries = 0;
  let readingReply: number | undefined, wire = false, steerCount = 0, openTools = 0;
  let advanced = 1, toolEpoch = 1, swarms: Map<string, string> | undefined, swarmSeed = 0, nextSwarmSeed = 0, stopsSwarmWork = false;
  let answered = false, sentTool = false, human = false, steered = false, followUp = false, blankRetried = false, enteredHold = false, compactLog = false, hookTerminated = false;
  let unsettledReplySeen = false, awaitingContinuationOutput = false;
  type WireInputState =
    | { kind: "idle" }
    | { kind: "exact"; anchor: SessionLog; pending: number }
    | { kind: "unanchored"; pending: number }
    | { kind: "uncertain"; pending: number };
  let wireInputs: WireInputState = { kind: "idle" };
  type HookContinueBaselineState = "idle" | "needed" | "acquiring" | "ambiguous" | "failed";
  let hookContinueBaseline: HookContinueBaselineState = "idle";
  let preStopMax: number | undefined, preStopInode: string | undefined, hookContinuedAt: number | undefined, continuationsSinceBaseline = 0;
  let continued: TurnFailure | undefined, drain: TurnEnd | undefined, scheduleStarted: number | undefined;
  const totalUserInputs = (log?: SessionLog) =>
    log === undefined ? undefined
      : log.max < 0 ? 0
      : log.userInputs === undefined ? undefined
      : log.userInputs + (log.type === 14 ? 1 : 0);
  const exactPersistedInputsBetween = (prior: SessionLog, next: SessionLog) => {
    if (prior.inode && next.inode && prior.inode !== next.inode || next.max < prior.max) return;
    if (next.max === prior.max) return 0;
    const a = totalUserInputs(prior), b = totalUserInputs(next);
    return a !== undefined && b !== undefined && b >= a ? b - a : undefined;
  };
  const reconcileWireInputs = (cur: WireInputState, nextLog?: SessionLog, nextAnchor = nextLog): WireInputState => {
    if (cur.kind === "idle" || nextLog === undefined || cur.kind === "uncertain") return cur;
    if (cur.kind === "unanchored") {
      return nextLog.max < 0 && nextAnchor !== undefined
        ? { kind: "exact", anchor: nextAnchor, pending: cur.pending }
        : { kind: "uncertain", pending: cur.pending };
    }
    const delta = exactPersistedInputsBetween(cur.anchor, nextLog);
    if (delta === undefined || nextAnchor === undefined) return { kind: "uncertain", pending: cur.pending };
    return { kind: "exact", anchor: nextAnchor, pending: Math.max(0, cur.pending - delta) };
  };
  const advanceWireInputs = (prev: WireInputState, nextLog: SessionLog | undefined, isSteer: boolean): WireInputState => {
    if (!isSteer) return nextLog !== undefined ? { kind: "exact", anchor: nextLog, pending: 1 } : { kind: "unanchored", pending: 1 };
    const base = reconcileWireInputs(prev, nextLog);
    if (base.kind === "idle") return nextLog !== undefined ? { kind: "exact", anchor: nextLog, pending: 1 } : { kind: "unanchored", pending: 1 };
    return { ...base, pending: base.pending + 1 };
  };
  const reconcileForStop = (wasSteered: boolean, cur: WireInputState, nextLog?: SessionLog, nextAnchor = nextLog) => {
    const next = reconcileWireInputs(cur, nextLog, nextAnchor);
    if (!wasSteered) return { steered: false, wireInputs: next };
    if (next.kind === "exact" && next.pending === 0) return { steered: false, wireInputs: next };
    return { steered: true, wireInputs: next };
  };
  const decrementBlockedSteer = (wasSteered: boolean, cur: WireInputState) => {
    if (!wasSteered || cur.kind === "idle") return { steered: wasSteered, wireInputs: cur };
    const pending = Math.max(0, cur.pending - 1);
    if (cur.kind === "exact" && pending === 0) return { steered: false, wireInputs: { ...cur, pending: 0 } as WireInputState };
    return { steered: true, wireInputs: { ...cur, pending } as WireInputState };
  };
  const hasUncertainSteerInputs = () =>
    steered && (wireInputs.kind !== "exact" || promptLog !== undefined && wireInputs.anchor !== promptLog);
  const requiredInputs = () =>
    !steered ? 0 : wireInputs.kind === "exact" && (promptLog === undefined || wireInputs.anchor === promptLog) ? wireInputs.pending : Infinity;
  const hookContinueCtx = (now: number): HookContinueBaselineContext => ({
    ...(preStopMax !== undefined && { preStopMax }),
    ...(preStopInode !== undefined && { preStopInode }),
    hookContinuedAt: hookContinuedAt ?? now,
    continuationsSinceBaseline: Math.max(1, continuationsSinceBaseline),
  });
  const canArmBaselineVerify = () =>
    !hasUncertainSteerInputs() && (promptLog !== undefined || hookContinueBaseline === "needed" || hookContinueBaseline === "ambiguous" || hookContinueBaseline === "acquiring");

  const mergeSwarms = (base: ReadonlyMap<string, string> | undefined, next?: ReadonlyMap<string, string>) => {
    if (!base?.size && !next?.size) return;
    const merged = new Map(base);
    if (next) for (const [id, tok] of next) merged.set(id, tok);
    return merged;
  };
  const takeSnap = (p: "prompting" | "holding" | "waiting_steers" | "awaiting_resume") => ({
    stamp: toolProgress, heard, agentHeard, wire, promptLog, holdLog: holdBaseline, phase: p, wakes,
    asking: state.asking, swarmSeed, swarms, enteredHold: enteredHold || phase === "probing_hold_outcome",
    compactLog, answered, sentTool, human, steered, wireInputs, hookTerminated, unsettledReplySeen, awaitingContinuationOutput,
    hookContinueBaseline: (hookContinueBaseline === "acquiring" ? "needed" : hookContinueBaseline) as HookContinueBaselineState,
    hookContinueRetries, preStopMax, preStopInode, hookContinuedAt, continuationsSinceBaseline, resumeAt, continued,
  });
  const previous = new Map<number, ReturnType<typeof takeSnap>>();
  const curPhase = () => phase, curReading = () => readingChildren;
  const retiring = () => phase === "probing_silence_outcome";
  const inactive = () => retiring() || phase === "cancelling" || phase === "awaiting_cancel_exit" || phase === "draining_failure" || phase === "ended";
  const isHoldPhase = () => phase === "holding" || phase === "probing_hold_outcome";
  const isWatching = (p = phase) => p === "prompting" || p === "verifying_unsettled_reply" || p === "probing_silence_work";
  const activeChildren = () => {
    const out: string[] = [];
    for (const c of state.children.values()) if (c.status !== "finished") for (const s of c.sessions) out.push(s);
    return out;
  };
  const isActiveChild = (id: string) => {
    for (const c of state.children.values()) if (c.status !== "finished" && c.sessions.includes(id)) return true;
    return false;
  };
  const needsChildCheck = (id: string, c: ChildEntry) =>
    c.status !== "finished" && (!state.tools.has(id) || finished(state.tools.get(id)));
  const turnSince = (b: SessionLog) => Math.min(b.max, firstBaseline?.max ?? Infinity);
  const clearTimer = () => { timerAt = undefined; io.clearTimer(); };
  const cancelVerify = () => {
    verifyAt = undefined;
    verifyRetries = 0;
    if (phase === "verifying_unsettled_reply") { verifyProbe++; phase = "prompting"; }
  };
  const armSilence = (now: number) => arm(now, Math.min(heard + PROMPT_SILENCE_MS, verifyAt ?? Infinity));
  const bumpSilence = (now: number) => { heard = agentHeard = now; armSilence(now); };
  const canVerifyUnsettled = (now: number) => {
    if (wire || hasUncertainSteerInputs() || promptLog === undefined && hookContinueBaseline !== "needed" && hookContinueBaseline !== "ambiguous" || awaitingContinuationOutput || steerCount || state.replyOpen || pendingQuestion(state) || answered && !sentTool && !followUp || curReading()) return false;
    for (const t of state.tools.values()) if (!finished(t) && !isDetachableCommand(t)) return false;
    const b = busy(now);
    return !b.blocked && (!b.command || !!options.canDetachCommands);
  };

  function arm(now: number, at = Infinity) {
    const end = Math.min(at, curReading() ? Infinity : childPoll?.next ?? Infinity);
    if (!Number.isFinite(end)) return;
    const delay = Math.min(CLOCK_SLICE_MS, Math.max(0, end - now));
    const target = now + delay;
    if (timerAt !== undefined && timerAt >= now && timerAt <= target) return;
    timerAt = target;
    io.setTimer(delay);
  }
  function scanChildren(discover = false, repeat = false) {
    if (readingChildren) { readingChildren.again ||= repeat || discover; readingChildren.discovery ||= discover; return; }
    const children = new Map<string, ChildEntry>();
    for (const [id, c] of state.children) if (c.status === "resting" || needsChildCheck(id, c)) children.set(id, c);
    if (!children.size && !discover) return;
    readingChildren = { seq: ++childProbe, again: false, discovery: discover };
    io.probeChildren(childProbe, children);
  }
  function busy(now: number) {
    releaseSilentDetached(state, now);
    let hasSched = false, hasWorkflow = false, command = false, commandDeadline = -Infinity;
    for (const t of state.tools.values()) {
      if (running(t)) {
        if (options.settleSchedules === false && isSchedule(t)) hasSched = true;
        if (isWorkflow(t)) hasWorkflow = true;
      }
      if (!isAwaitedCommand(t, now)) continue;
      command = true;
      const end = t.detached === "awaited" ? (t.progressAt ?? now) + HOLD_SILENCE_MS : toolProgress + HOLD_SILENCE_MS;
      if (end > commandDeadline) commandDeadline = end;
    }
    scheduleStarted = hasSched ? scheduleStarted ?? now : undefined;
    const scheduled = scheduleStarted !== undefined && now < scheduleStarted + SCHEDULE_HOLD_MAX_MS;
    return {
      blocked: blockingChildren(state.children) || openTools > 0 || io.hasOpenAgentRequests(activeChildren()) || !!io.hasOpenHooks?.() ||
        hasWorkflow || scheduled,
      command,
      commandDeadline: command ? commandDeadline : Infinity,
      scheduleDeadline: scheduled ? scheduleStarted! + SCHEDULE_HOLD_MAX_MS : Infinity,
    };
  }
  function stop(result: TurnEnd, now: number) {
    if (phase === "ended") return;
    verifyAt = undefined; resumeAt = undefined; verifyProbe++;
    phase = "ended"; state.last = Math.max(state.last, now);
    clearTimer(); io.disableSteer();
    if (result.failure?.broken) io.forgetSession();
    io.finish(result);
  }
  function terminalize(status: "cancelled" | "failed", keepChildren = false, keepCommands = false) {
    const ids: string[] = [];
    for (const [id, t] of state.tools) {
      if (finished(t)) continue;
      if (keepChildren && state.children.has(id)) continue;
      if (keepCommands && isDetachableCommand(t)) continue;
      ids.push(id);
    }
    if (ids.length) io.terminalizeTools(ids, status);
    if (keepChildren || keepCommands) {
      for (const [id, t] of [...state.tools.entries()]) {
        if (keepChildren && state.children.has(id)) continue;
        if (keepCommands && isDetachableCommand(t)) {
          state.tools.set(id, { ...t, detached: "released" });
          continue;
        }
        state.tools.delete(id);
      }
      if (!keepChildren) state.children.clear();
    } else {
      state.tools.clear();
      state.children.clear();
    }
  }
  function complete(now: number) { clearTimer(); if (steerCount) { phase = "waiting_steers"; return; } stop({ outcome: "ok", ...(hookTerminated && { hookTerminated: true }) }, now); }
  function fail(failure: TurnFailure, now: number, restart: boolean, preserve = true) {
    if (restart) io.requireRestart();
    const keepChildren = preserve && !failure.quota;
    const keepCommands = preserve && !restart && !failure.broken && !failure.signInRequired && !failure.verificationRequired;
    terminalize("failed", keepChildren, keepCommands);
    const res: TurnEnd = { outcome: "failed", failure, ...((hasParkedWork(state, now) || hasReleasedRunningCommand(state, now)) && { reportBackground: true }) };
    if (openTools) { drain = res; phase = "draining_failure"; clearTimer(); io.disableSteer(); io.drainTools(); }
    else stop(res, now);
  }
  function checkReply() { if (readingReply !== undefined) return; clearTimer(); readingReply = ++replyProbe; io.probePendingReply(replyProbe, human); }
  function hold(now: number, entered: boolean) {
    phase = "holding"; wire = true; enteredHold = entered; quietUntil = undefined; toolProgress = state.last = now;
    scanChildren(false, true);
    if (!entered && !curReading()) checkReply(); else evaluate(now);
  }
  function endHold(now: number) {
    if (steerCount) { phase = "waiting_steers"; compactLog = enteredHold; return; }
    if (enteredHold && holdBaseline) { phase = "probing_hold_outcome"; clearTimer(); io.probeHoldLog(++holdProbe, holdBaseline.max, turnSince(holdBaseline)); }
    else complete(now);
  }
  function evaluate(now: number) {
    if (phase !== "holding") return;
    const { blocked, command, commandDeadline, scheduleDeadline } = busy(now);
    if (blocked || curReading() || command && now < commandDeadline) {
      enteredHold = true;
      return arm(now, Math.min(scheduleDeadline, command && commandDeadline > now ? commandDeadline : now + HOLD_SILENCE_MS));
    }
    if (command) return endHold(now);
    quietUntil ??= state.last + (state.replyOpen ? OPEN_REPLY_MS : HOLD_QUIET_MS);
    if (now < quietUntil) return arm(now, quietUntil);
    if (!state.replyOpen) return checkReply();
    io.captureBaseline(human);
    endHold(now);
  }
  function promptBusy(now: number) {
    if (busy(now).blocked) return true;
    for (const t of state.tools.values()) {
      if (!finished(t) && !isReleasedDetachedCommand(t, now) && !(now - agentHeard >= HOLD_SILENCE_MS && running(t) && isCommand(t) && (t.seq ?? 0) < advanced)) return true;
    }
    return false;
  }
  function retire(now: number) {
    cancelVerify();
    clearTimer(); io.retirePrompt(); phase = "probing_silence_outcome";
    if (promptLog) io.probeSilenceLog(++silenceProbe, promptLog.max, turnSince(promptLog));
    else if ((hookContinueBaseline === "ambiguous" || hookContinueBaseline === "needed" || hookContinueBaseline === "acquiring") && io.probeHookContinueBaseline) {
      hookContinueBaseline = "acquiring";
      silenceProbe++;
      io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
    } else onSilenceLog(++silenceProbe, now);
  }
  function errorOutcome(failure: TurnFailure, now: number, restart = true) {
    if (failure.retry && !continued && !hookTerminated) {
      continued = failure;
      clearTimer();
      const delay = failure.resumeDelayMs ?? 0;
      if (delay > 0) {
        phase = "awaiting_resume";
        resumeAt = now + delay;
        io.onAwaitingResume?.(delay);
        arm(now, resumeAt);
      } else {
        phase = "prompting";
        io.sendContinue();
      }
    } else fail(failure, now, restart);
  }
  function settleSteers(now: number) {
    if (phase !== "waiting_steers" || steerCount) return;
    if (hookTerminated) complete(now);
    else if (compactLog) endHold(now);
    else if (options.postPromptStream !== false && (busy(now).blocked || curReading())) hold(now, true);
    else complete(now);
  }
  function finishStopped(now: number, close = false) {
    terminalize("cancelled"); stop({ outcome: "stopped" }, now);
    if (close) { io.abortPrompt(); io.cancelOrCloseRpc(); }
  }
  function onSilenceLog(seq: number, now: number, after?: SessionLog) {
    if (seq !== silenceProbe || !retiring()) return;
    const row = promptLog && logStepAfter(promptLog, after);
    const failure = turnFailure("end_turn", row, undefined) ?? (!stopsSwarmWork && isFinishedReply(row, requiredInputs()) ? undefined : { message: copy.error.silent, broken: false, retry: false });
    if (failure) terminalize("failed");
    io.releaseRetired(io.hasSiblingSession() ? "session" : "process");
    stop(failure ? { outcome: "failed", failure, retired: true } : { outcome: "ok", retired: true, ...(hookTerminated && { hookTerminated: true }) }, now);
  }
  function onToolSettled(now: number) {
    openTools = Math.max(0, openTools - 1);
    if (phase === "probing_hold_outcome") { holdProbe++; phase = "holding"; }
    if (phase === "holding") evaluate(now);
    else if (phase === "draining_failure" && !openTools && drain && !(drain.reportBackground && curReading())) stop(drain, now);
  }

  return {
    get phase() { return phase; }, get promptSeq() { return promptSeq; }, get wakes() { return wakes; },
    get firstBaseline() { return firstBaseline; }, get holdBaseline() { return holdBaseline; },
    get retiring() { return retiring(); }, get inactive() { return inactive(); }, get hookTerminated() { return hookTerminated; },
    onHookTerminated() { if (!inactive()) hookTerminated = true; },
    hasPriorPrompt: (seq: number) => previous.has(seq), activeChildren, isActiveChild, hasOpenQuestion: () => pendingQuestion(state),
    carryover: (): TurnCarryover => {
      const at = state.last;
      const tools = new Map<string, TrackedTool>();
      for (const [id, t] of state.tools) {
        if (finished(t)) continue;
        const progressAt = t.progressAt ?? at;
        const detached = isCommand(t) && !t.daemon
          ? (t.detached === "released" || at - progressAt >= HOLD_SILENCE_MS ? "released" as const : "awaited" as const)
          : t.detached;
        tools.set(id, { ...t, seq: 0, progressAt, ...(detached !== undefined && { detached }) });
      }
      return { ...state, replyOpen: false, tools, children: new Map(state.children) };
    },
    onPromptStarted(now: number, seq: number, baseline?: SessionLog, isHuman = false) {
      if (inactive()) return;
      const prev = phase, hadPrior = promptSeq !== 0 || prev !== "prompting";
      const priorWireInputs = wireInputs;
      if (isHuman && hadPrior)
        previous.set(promptSeq, takeSnap(prev === "waiting_steers" || prev === "awaiting_resume" ? prev : isHoldPhase() ? "holding" : "prompting"));
      else previous.clear();
      steered = isHuman && hadPrior;
      wireInputs = advanceWireInputs(priorWireInputs, baseline, steered);
      const resumeSilence = promptSeq !== 0 && !wire && isWatching(prev);
      cancelVerify();
      resumeAt = undefined;
      if (prev === "awaiting_resume" && isHuman) continued = undefined;
      if (!promptSeq) firstBaseline = baseline;
      promptSeq = seq; promptLog = baseline; holdBaseline = readingReply = state.asking = undefined;
      if (prev === "probing_silence_work") silenceProbe++;
      if (prev === "probing_hold_outcome") holdProbe++;
      wire = answered = sentTool = unsettledReplySeen = awaitingContinuationOutput = false;
      hookContinueBaseline = "idle"; hookContinueRetries = 0; preStopMax = preStopInode = hookContinuedAt = undefined; continuationsSinceBaseline = 0; hookContinueProbe++;
      if (hadPrior) hookTerminated = false;
      phase = "prompting";
      if (isHuman) { human = true; wakes = 0; }
      if (!resumeSilence) {
        heard = agentHeard = state.last = now; swarms = undefined; stopsSwarmWork = false; swarmSeed = ++nextSwarmSeed;
        if (options.hasSwarmProbe) io.seedSwarm(swarmSeed);
      }
      if (!previous.size && state.children.size) scanChildren();
      arm(now, resumeSilence && prev === "probing_silence_work" ? now : heard + PROMPT_SILENCE_MS);
    },
    onPromptBlocked(seq: number, now: number) {
      if (inactive()) return;
      state.last = Math.max(state.last, now);
      if (seq !== promptSeq) {
        const keys = [...previous.keys()], idx = keys.indexOf(seq);
        if (idx <= 0) return;
        const removed = previous.get(seq)!, prior = previous.get(keys[idx - 1]!)!;
        prior.asking = removed.asking ?? prior.asking; prior.answered ||= removed.answered; prior.sentTool ||= removed.sentTool;
        prior.hookTerminated ||= removed.hookTerminated;
        if (removed.awaitingContinuationOutput) { prior.awaitingContinuationOutput = true; prior.unsettledReplySeen = false; }
        if ((removed.hookContinueBaseline === "needed" || removed.hookContinueBaseline === "ambiguous") && prior.promptLog === undefined) {
          prior.hookContinueBaseline = prior.hookContinueBaseline === "needed" || removed.hookContinueBaseline === "needed" ? "needed" : "ambiguous";
          prior.hookContinueRetries = Math.max(prior.hookContinueRetries, removed.hookContinueRetries);
          if (prior.preStopMax === undefined) { prior.preStopMax = removed.preStopMax; prior.preStopInode = removed.preStopInode; }
          if (removed.hookContinuedAt !== undefined)
            prior.hookContinuedAt = prior.hookContinuedAt !== undefined ? Math.max(prior.hookContinuedAt, removed.hookContinuedAt) : removed.hookContinuedAt;
          prior.continuationsSinceBaseline = Math.max(prior.continuationsSinceBaseline, removed.continuationsSinceBaseline);
        }
        if (removed.swarmSeed === prior.swarmSeed) prior.swarms = mergeSwarms(prior.swarms, removed.swarms);
        if (removed.steered) {
          let unbroken = true;
          for (const laterKey of keys.slice(idx + 1)) {
            const later = previous.get(laterKey)!;
            if (!later.steered || later.wireInputs.kind === "idle") { unbroken = false; break; }
            const dec = decrementBlockedSteer(later.steered, later.wireInputs);
            later.steered = dec.steered; later.wireInputs = dec.wireInputs;
          }
          if (unbroken && steered && wireInputs.kind !== "idle") {
            const dec = decrementBlockedSteer(steered, wireInputs);
            steered = dec.steered; wireInputs = dec.wireInputs;
          }
        }
        previous.delete(seq);
        if (phase === "prompting" && !wire) armSilence(now);
        return;
      }
      const row = [...previous].at(-1);
      if (!row) return;
      const [prior, s] = row;
      previous.delete(prior); promptSeq = prior;
      const same = isWatching() && swarmSeed === s.swarmSeed;
      cancelVerify();
      phase = s.phase; heard = same ? Math.max(heard, s.heard) : s.heard; agentHeard = same ? Math.max(agentHeard, s.agentHeard) : s.agentHeard;
      swarmSeed = s.swarmSeed; swarms = same ? mergeSwarms(s.swarms, swarms) : s.swarms;
      toolProgress = Math.max(toolProgress, s.stamp);
      wire = s.wire; promptLog = s.promptLog; holdBaseline = s.holdLog; state.asking ??= s.asking;
      answered ||= s.answered; sentTool ||= s.sentTool; hookTerminated ||= s.hookTerminated; human = s.human; steered = s.steered; wireInputs = s.wireInputs; wakes = s.wakes; compactLog = s.compactLog;
      awaitingContinuationOutput ||= s.awaitingContinuationOutput;
      unsettledReplySeen = awaitingContinuationOutput ? false : s.unsettledReplySeen;
      if (promptLog !== undefined) {
        hookContinueBaseline = "idle"; hookContinueRetries = 0; preStopMax = preStopInode = hookContinuedAt = undefined; continuationsSinceBaseline = 0;
      } else {
        hookContinueBaseline = s.hookContinueBaseline; hookContinueRetries = s.hookContinueRetries; preStopMax = s.preStopMax; preStopInode = s.preStopInode;
        hookContinuedAt = s.hookContinuedAt; continuationsSinceBaseline = s.continuationsSinceBaseline;
      }
      resumeAt = s.resumeAt; continued = s.continued;
      hookContinueProbe++;
      enteredHold = s.enteredHold || toolProgress > s.stamp; quietUntil = readingReply = undefined;
      if (phase === "holding") evaluate(now);
      else if (phase === "waiting_steers") settleSteers(now);
      else if (phase === "awaiting_resume") {
        if (resumeAt !== undefined && now >= resumeAt && !steerCount) { resumeAt = undefined; phase = "prompting"; clearTimer(); io.sendContinue(); }
        else if (resumeAt !== undefined) arm(now, resumeAt);
      }
      else if (wire) { clearTimer(); arm(now); } else armSilence(now);
    },
    onPromptWireSettled(seq: number) { if (seq === promptSeq && !inactive()) { cancelVerify(); wire = true; steered = false; wireInputs = { kind: "idle" }; phase = "prompting"; clearTimer(); } },
    onSyncCarryover(now: number, carryover: TurnCarryover) { state = { ...cloneCarryover(carryover), last: Math.max(carryover.last, now) }; },
    onWakeReplayed(now: number, carryover: TurnCarryover, nextWakes: number, log?: SessionLog) {
      state = { ...cloneCarryover(carryover), last: Math.max(carryover.last, now) };
      wakes = nextWakes; holdBaseline = log; wire = true;
      if (options.postPromptStream === false) complete(now); else hold(now, true);
    },
    onFrame(now: number, frame: Json) {
      const kind = frame.sessionUpdate;
      if (inactive()) {
        if (phase === "draining_failure" && drain?.reportBackground &&
          (state.children.has(frame.toolCallId) || kind === "agent_message" || kind === "agent_message_chunk" || kind === "usage_update")) {
          recordFrame(state, frame, now, advanced); io.reportChildFrame(frame); scanChildren(false, true);
        }
        return;
      }
      const isTool = toolFrame(frame), hasToolId = typeof frame.toolCallId === "string";
      const old = hasToolId ? state.tools.get(frame.toolCallId) : undefined, wasReplyOpen = state.replyOpen;
      const isText = isTextUpdate(kind);
      const emptyText = isText && typeof frame.content?.text === "string" && !frame.content.text.trim();
      if (isTool && !old || isText && !emptyText && frame.content?.text !== "") advanced = ++toolEpoch;
      recordFrame(state, frame, now, toolEpoch);
      const tool = hasToolId ? state.tools.get(frame.toolCallId) : undefined;
      if (isTool && tool && tool.status !== old?.status) {
        if (tool.status === "completed" && isQuestionTool(tool.name, tool.title, tool.mcp)) answered = true;
        const discover = !tool.mcp && !tool.proxied && DISCOVER_RE.test(tool.name ?? tool.title ?? "");
        if ((running(tool) || tool.status === "completed") && (discover || state.children.has(frame.toolCallId) || isSwarmTool(tool.name, tool.title, tool.mcp)))
          scanChildren(discover, true);
      }
      if (kind === "usage_update") scanChildren();
      const progressed = isOutUpdate(kind), ignoreEmpty = emptyText && !wasReplyOpen;
      if (progressed && isWatching() && !wire) {
        const isCmdUpd = isCmdUpdate(kind);
        let moved = false, detachableCmdProgress = false;
        if (isCmdUpd) {
          if (tool) {
            moved = isCommand(tool) && running(tool) && (tool.seq ?? 0) < advanced;
            detachableCmdProgress = !wasReplyOpen && !!options.canDetachCommands && isDetachableCommand(old) && isDetachableCommand(tool);
          } else {
            let hasCmd = false, allOld = true, allDetachable = true;
            for (const r of state.tools.values()) {
              if (!isCommand(r) || !running(r)) continue;
              hasCmd = true;
              if ((r.seq ?? 0) >= advanced) allOld = false;
              if (!isDetachableCommand(r)) allDetachable = false;
            }
            moved = hasCmd && allOld;
            detachableCmdProgress = !wasReplyOpen && !!options.canDetachCommands && hasCmd && allDetachable;
          }
        }
        if (!ignoreEmpty && !detachableCmdProgress) {
          cancelVerify();
          unsettledReplySeen = false;
          awaitingContinuationOutput = false;
          if (hookContinueBaseline === "needed" && io.probeHookContinueBaseline) {
            hookContinueBaseline = "acquiring";
            io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
          }
        }
        if (!moved && !ignoreEmpty) {
          if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
          heard = agentHeard = now;
        }
        if (phase === "prompting") armSilence(now);
      }
      if (kind === "usage_update" && !wire && isWatching()) {
        cancelVerify();
        if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
        if (!awaitingContinuationOutput) {
          unsettledReplySeen = true;
          if (!steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.()) verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
        }
        armSilence(now);
      }
      if ((progressed && !ignoreEmpty || kind === "usage_update") && (isHoldPhase() || phase === "waiting_steers")) {
        if (progressed) toolProgress = now;
        enteredHold = true; quietUntil = readingReply = undefined;
        if (phase !== "waiting_steers") { if (phase === "probing_hold_outcome") holdProbe++; phase = "holding"; evaluate(now); }
      }
    },
    onAgentRequestChanged(now: number, closed: boolean) {
      if (!wire && isWatching()) {
        cancelVerify();
        if (closed) {
          if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
          bumpSilence(now);
        } else if (phase === "prompting") armSilence(now);
      }
      if (closed) state.last = toolProgress = now;
      if (isHoldPhase()) { if (phase === "probing_hold_outcome") holdProbe++; phase = "holding"; evaluate(now); }
    },
    onHookActivity(now: number, closed: boolean) {
      if (inactive()) return;
      if (!wire && isWatching()) {
        cancelVerify();
        if (closed) {
          if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
          heard = agentHeard = now;
          if (unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.())
            verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
          armSilence(now);
        } else if (phase === "prompting") armSilence(now);
      }
      if (closed) state.last = toolProgress = now;
      if (isHoldPhase()) { if (phase === "probing_hold_outcome") holdProbe++; phase = "holding"; evaluate(now); }
    },
    onHookContinued(now: number, freshLog?: SessionLog) {
      if (inactive()) return;
      cancelVerify();
      unsettledReplySeen = false;
      awaitingContinuationOutput = true;
      const hadLog = promptLog !== undefined || hookContinueBaseline !== "idle" ||
        [...previous.values()].some(s => s.promptLog !== undefined || s.hookContinueBaseline !== "idle");
      const advance = (base?: SessionLog) =>
        freshLog && (!base?.inode || !freshLog.inode || freshLog.inode === base.inode)
          ? (!base || freshLog.max >= base.max ? freshLog : base)
          : undefined;
      const prevLog = promptLog;
      promptLog = advance(promptLog);
      const curSteer = reconcileForStop(steered, wireInputs, freshLog, promptLog);
      steered = curSteer.steered; wireInputs = curSteer.wireInputs;
      hookContinueProbe++;
      if (promptLog === undefined && hadLog) {
        if (prevLog !== undefined) { preStopMax = prevLog.max; preStopInode = prevLog.inode; continuationsSinceBaseline = 1; }
        else continuationsSinceBaseline++;
        hookContinuedAt = now;
        hookContinueBaseline = "needed";
        hookContinueRetries = 0;
      } else {
        preStopMax = preStopInode = hookContinuedAt = undefined; continuationsSinceBaseline = 0;
        hookContinueBaseline = "idle";
        hookContinueRetries = 0;
      }
      for (const snap of previous.values()) {
        const snapPrev = snap.promptLog;
        snap.promptLog = advance(snap.promptLog);
        snap.unsettledReplySeen = false;
        snap.awaitingContinuationOutput = true;
        const snapSteer = reconcileForStop(snap.steered, snap.wireInputs, freshLog, snap.promptLog);
        snap.steered = snapSteer.steered; snap.wireInputs = snapSteer.wireInputs;
        if (snap.promptLog === undefined && hadLog) {
          if (snapPrev !== undefined) { snap.preStopMax = snapPrev.max; snap.preStopInode = snapPrev.inode; snap.continuationsSinceBaseline = 1; }
          else snap.continuationsSinceBaseline++;
          snap.hookContinuedAt = now;
          snap.hookContinueBaseline = "needed";
          snap.hookContinueRetries = 0;
        } else {
          snap.preStopMax = snap.preStopInode = snap.hookContinuedAt = undefined; snap.continuationsSinceBaseline = 0;
          snap.hookContinueBaseline = "idle";
          snap.hookContinueRetries = 0;
        }
      }
      if (!wire && isWatching()) {
        if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
        bumpSilence(now);
      }
      if (isHoldPhase()) {
        if (phase === "probing_hold_outcome") holdProbe++;
        if (freshLog) holdBaseline = freshLog;
        phase = "holding"; enteredHold = true; quietUntil = readingReply = undefined;
        evaluate(now);
      }
    },
    onHookContinueBaseline(seq: number, now: number, res: HookContinueBaselineResult) {
      if (seq !== hookContinueProbe || hookContinueBaseline !== "acquiring" || inactive() && !retiring()) return;
      if (res.status === "resolved") {
        hookContinueBaseline = "idle";
        hookContinueRetries = 0;
        preStopMax = preStopInode = hookContinuedAt = undefined; continuationsSinceBaseline = 0;
        const freshLog = res.log;
        promptLog = freshLog.type === 15 && freshLog.status !== 3 && freshLog.max >= 0
          ? { ...freshLog, max: freshLog.max - 1 }
          : freshLog;
        const resolvedSteer = reconcileForStop(steered, wireInputs, freshLog, promptLog);
        steered = resolvedSteer.steered; wireInputs = resolvedSteer.wireInputs;
        if (phase === "probing_silence_outcome") {
          io.probeSilenceLog(silenceProbe, promptLog.max, turnSince(promptLog));
        } else if (phase === "verifying_unsettled_reply") {
          if (canVerifyUnsettled(now)) io.probeUnsettledReply(++verifyProbe, promptLog.max, turnSince(promptLog), human);
          else { phase = "prompting"; armSilence(now); }
        } else if (!wire && phase === "prompting" && unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.() && verifyAt === undefined) {
          verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
          armSilence(now);
        }
        return;
      }
      if (res.status === "ambiguous" || res.status === "failed" && hookContinueRetries + 1 < HOOK_CONTINUE_BASELINE_MAX_RETRIES) {
        if (res.status === "failed") { hookContinueRetries++; hookContinueBaseline = "needed"; }
        else hookContinueBaseline = "ambiguous";
        if (phase === "probing_silence_outcome") {
          onSilenceLog(silenceProbe, now);
        } else if (phase === "verifying_unsettled_reply") {
          phase = "prompting";
          if (canVerifyUnsettled(now) && verifyRetries < UNSETTLED_REPLY_MAX_RETRIES) {
            verifyRetries++;
            verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
          }
          armSilence(now);
        } else if (!wire && phase === "prompting" && unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.() && verifyAt === undefined) {
          verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
          armSilence(now);
        }
        return;
      }
      hookContinueBaseline = "failed";
      if (phase === "probing_silence_outcome") onSilenceLog(silenceProbe, now);
      else if (phase === "verifying_unsettled_reply") { phase = "prompting"; armSilence(now); }
    },
    onChildFrame(now: number, id: string, frame: Json) {
      if (inactive() || !isActiveChild(id) || !isOutUpdate(frame.sessionUpdate)) return;
      toolProgress = now;
      if (isWatching() && !wire) {
        cancelVerify();
        if (phase === "probing_silence_work") { silenceProbe++; phase = "prompting"; }
        bumpSilence(now);
      }
      if (phase === "holding") evaluate(now);
    },
    onReplyProbe(seq: number, now: number, pending: boolean) {
      if (phase !== "holding" || seq !== readingReply) return;
      readingReply = undefined;
      if (pending) { state.replyOpen = enteredHold = true; quietUntil = now + OPEN_REPLY_MS; evaluate(now); }
      else { const b = busy(now); if (b.blocked || b.command || curReading()) evaluate(now); else endHold(now); }
    },
    onChildrenProbe(seq: number, now: number, found?: ChildRoster, token?: string) {
      const req = readingChildren;
      if (req?.seq !== seq || inactive() && phase !== "draining_failure") return;
      readingChildren = undefined;
      if (req.again) scanChildren(req.discovery);
      if (!curReading()) {
        const children = new Map(state.children);
        for (const [id, c] of children) if (needsChildCheck(id, c)) children.set(id, found?.get(id) ?? { ...c, status: "resting" });
        for (const [id, c] of found ?? []) if (!children.has(id) && c.status === "running") children.set(id, c);
        const wasRunning = [...state.children.values()].some(c => c.status === "running");
        state.children = children;
        const delay = childPoll && childPoll.token === token ? childPoll.delay < 2000 ? 2000 : 5000 : 1000;
        childPoll = blockingChildren(children) ? { next: now + delay, delay, token } : undefined;
        if (phase === "holding" && wasRunning && !childPoll) state.last = now;
      }
      if (curPhase() === "holding") { if (!enteredHold && !curReading() && !busy(now).blocked) checkReply(); else evaluate(now); }
      else if (curPhase() === "draining_failure" && !openTools && !curReading() && drain) stop(drain, now);
      else if (curPhase() === "prompting" && !wire) armSilence(now);
      else arm(now);
    },
    onSwarmSeed(seq: number, probe?: SwarmProbe) {
      if (!wire && seq === swarmSeed && isWatching() && probe?.status === "active") swarms = mergeSwarms(probe.activity.tokens, swarms);
    },
    onSwarmProbe(seq: number, now: number, probe: SwarmProbe = { status: "unknown" }) {
      if (seq !== silenceProbe || phase !== "probing_silence_work") return;
      if (probe.status === "unknown") {
        stopsSwarmWork ||= !!swarms?.size;
        if (promptBusy(now)) { phase = "prompting"; heard = now; armSilence(now); }
        else retire(now);
        return;
      }
      if (probe.status === "idle") {
        stopsSwarmWork = false;
        if (promptBusy(now)) { phase = "prompting"; heard = now; armSilence(now); }
        else retire(now);
        return;
      }
      const { activity } = probe;
      const progressed = [...activity.tokens].some(([id, tok]) => swarms?.get(id) !== tok);
      swarms = mergeSwarms(swarms, activity.tokens);
      stopsSwarmWork = activity.holdsDeadline || activity.tokens.size > 0;
      if (progressed || activity.holdsDeadline || promptBusy(now)) {
        if (progressed) agentHeard = now;
        phase = "prompting"; heard = now; armSilence(now);
      } else retire(now);
    },
    onUnsettledReplyProbe(seq: number, now: number, res: { after?: SessionLog; pendingReply?: boolean; swarmActive?: boolean; lagging?: boolean } = {}) {
      if (seq !== verifyProbe || phase !== "verifying_unsettled_reply") return;
      const row = promptLog && logStepAfter(promptLog, res.after);
      const failure = turnFailure("end_turn", row, undefined);
      const b = busy(now);
      const needInputs = requiredInputs();
      const laggingSteer = needInputs > 0 && row?.type === 15 && row.status === 3 && (row.userInputs ?? 0) < needInputs;
      if (!canVerifyUnsettled(now) || res.swarmActive || res.pendingReply || failure || !isFinishedReply(row, needInputs)) {
        phase = "prompting";
        if ((res.lagging || laggingSteer) && canVerifyUnsettled(now) && !failure && !res.swarmActive && !res.pendingReply && verifyRetries < UNSETTLED_REPLY_MAX_RETRIES) {
          verifyRetries++;
          verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
        }
        armSilence(now);
        return;
      }
      if (b.command && options.canDetachCommands) {
        stop({ outcome: "ok", detached: true, ...(hookTerminated && { hookTerminated: true }) }, now);
        return;
      }
      io.retirePrompt();
      stop({ outcome: "ok", retired: true, ...(hookTerminated && { hookTerminated: true }) }, now);
      io.releaseRetired(io.hasSiblingSession() ? "session" : "process");
    },
    onSilenceLog,
    onHoldLog(seq: number, now: number, after?: SessionLog, failure?: TurnFailure) {
      if (phase !== "probing_hold_outcome" || seq !== holdProbe) return;
      const row = holdBaseline && logStepAfter(holdBaseline, after), err = failure ?? turnFailure("end_turn", row, now);
      if (err) return errorOutcome(err, now, !err.keepProcess);
      const b = busy(now);
      if (b.blocked || curReading() || b.command && now < b.commandDeadline) {
        holdBaseline = row ?? holdBaseline; phase = "holding"; enteredHold = true; quietUntil = undefined;
        scanChildren(false, true); evaluate(now);
      } else complete(now);
    },
    onContinuationFailed(seq: number, now: number, survives: boolean) { if (seq === promptSeq && continued && phase === "prompting") fail(continued, now, true, survives); },
    onPromptSettled(seq: number, now: number, reason: string, opts: { requested?: boolean; failure?: TurnFailure; errorMessage?: string; holdBaseline?: SessionLog; keepProcess?: boolean; blankReply?: boolean } = {}) {
      if (seq !== promptSeq || retiring() || phase === "awaiting_resume" || phase === "ended" || phase === "draining_failure" || phase === "awaiting_cancel_exit") return;
      cancelVerify();
      previous.clear();
      if (opts.requested || phase === "cancelling") return finishStopped(now);
      if (reason === "cancelled") { phase = "awaiting_cancel_exit"; cancelUntil = now + UNREQUESTED_CANCEL_EXIT_GRACE_MS; io.disableSteer(); return arm(now, cancelUntil); }
      if (opts.failure) return errorOutcome(opts.failure, now, !(opts.keepProcess || opts.failure.keepProcess));
      const msg = reason === "error" ? opts.errorMessage || copy.error.providerTurnFailed
        : reason === "max_tokens" ? copy.error.maxTokens : reason === "max_turn_requests" ? copy.error.maxTurnRequests : undefined;
      if (msg) return fail({ message: msg, broken: false, retry: false }, now, false);
      steered = false; wireInputs = { kind: "idle" };
      if (hookTerminated) return complete(now);
      const ask = question(state);
      if (ask) { io.postQuestion(ask); return complete(now); }
      if (answered && !sentTool && !followUp) { followUp = true; clearTimer(); return io.sendFollowUp(); }
      if (opts.blankReply && !sentTool && !blankRetried && !curReading() && !busy(now).blocked && !busy(now).command) {
        blankRetried = true;
        clearTimer();
        return io.sendFollowUp();
      }
      if (options.postPromptStream === false) return complete(now);
      state.replyOpen = false; holdBaseline = opts.holdBaseline;
      const b = busy(now); hold(now, b.blocked || b.command);
    },
    onTick(now: number, expected: number) {
      timerAt = undefined;
      if (childPoll && now >= childPoll.next && !inactive()) { childPoll.next = now + childPoll.delay; scanChildren(); }
      const sleep = sleepTime(now, expected);
      if (sleep) shiftToolProgress(state, sleep);
      if (phase === "cancelling" || phase === "awaiting_cancel_exit") {
        cancelUntil += sleep;
        if (now < cancelUntil) arm(now, cancelUntil); else finishStopped(now, phase === "cancelling");
      } else if (phase === "awaiting_resume") {
        if (resumeAt !== undefined) resumeAt += sleep;
        if (resumeAt !== undefined && now < resumeAt) arm(now, resumeAt);
        else if (!steerCount) { resumeAt = undefined; phase = "prompting"; clearTimer(); io.sendContinue(); }
      } else if (phase === "holding") evaluate(now);
      else if (phase === "prompting" && !wire) {
        if (sleep) { heard = agentHeard = now; if (verifyAt !== undefined) verifyAt += sleep; }
        if (verifyAt !== undefined && now >= verifyAt) {
          verifyAt = undefined;
          if (canVerifyUnsettled(now)) {
            if (promptLog === undefined) {
              if ((hookContinueBaseline === "needed" || hookContinueBaseline === "ambiguous") && io.probeHookContinueBaseline) {
                phase = "verifying_unsettled_reply";
                hookContinueBaseline = "acquiring";
                return io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
              }
            } else {
              phase = "verifying_unsettled_reply";
              return io.probeUnsettledReply(++verifyProbe, promptLog.max, turnSince(promptLog), human);
            }
          }
        }
        if (now >= heard + PROMPT_SILENCE_MS) {
          if (promptBusy(now)) heard = now;
          else if (options.hasSwarmProbe) { phase = "probing_silence_work"; return io.probeSwarm(++silenceProbe); }
          else return retire(now);
        }
        armSilence(now);
      }
    },
    onSteerQueued(now?: number) {
      if (inactive()) return;
      steerCount++;
      cancelVerify();
      if (now !== undefined && !wire && phase === "prompting") armSilence(now);
    },
    onSteerSettled(now: number) {
      steerCount = Math.max(0, steerCount - 1);
      if (phase === "awaiting_resume" && !steerCount && resumeAt !== undefined) {
        if (now >= resumeAt) { resumeAt = undefined; phase = "prompting"; clearTimer(); io.sendContinue(); return; }
        arm(now, resumeAt);
      }
      if (!wire && phase === "prompting" && !steerCount && unsettledReplySeen && !awaitingContinuationOutput && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.()) {
        verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
        armSilence(now);
      }
      settleSteers(now);
    },
    onToolStarted() { openTools++; sentTool = true; },
    onToolSettled,
    onToolsDrained(now: number) { openTools = 0; onToolSettled(now); },
    onTransportFailed(now: number, message: string = copy.error.processDisconnected) {
      if (phase === "cancelling") return finishStopped(now);
      if (inactive() && phase !== "awaiting_cancel_exit") return;
      cancelVerify();
      terminalize("failed"); stop({ outcome: "failed", failure: { message, broken: false, retry: false } }, now);
    },
    onStop(now: number) {
      if (phase === "ended" || phase === "cancelling" || retiring()) return;
      const watching = isWatching();
      cancelVerify();
      if (!watching) { io.sendCancel(); return finishStopped(now); }
      phase = "cancelling"; cancelUntil = now + CANCEL_WAIT_MS;
      io.disableSteer(); io.sendCancel(); arm(now, cancelUntil);
    },
  };
}
