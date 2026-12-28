import type { Delivery, HarnessConversation, HarnessKit, McpHandler, StandaloneTurn, TurnFolderErrorCode, TurnResult } from "@buzz/author";
import { AccountVerificationRequired, AcpError, AgyError, ModelUnavailableError, ProcessExited, SetupTimeoutError, SignInRequired, acpErrorText, authFailure, createAcp, isCrashLogCandidate, isDiskFullError, isMcpInitFailure, isMissingSessionError,
  isNoBrowserError, isPromptBlockedError, isSignInRequired, signInDetail, verificationChallenge, type Acp, type Spawn } from "./acp";
import { Account, AuthOfflineError, SESSION_CLOSE_TIMEOUT_MS, choices, setupCall, turnAdmission, upgradeAuthOffline } from "./account";
import { createLeakScanner, parsePromptSections, stepLeakScanner, type Activity, type ActivityEvent, type LeakScannerState } from "./activity";
import { AGENT_PLATFORM, DEFAULT_MODEL_ID, STORAGE_KEYS, config as settings, configuredModel, isRouteModel, isWorkspaceValid, needsAdcAgeRecycle, outdatedAcpVersion, resolveAcpAuthMethod, slots, supportsPostPromptStream, usesBrowser, usesSavedModel, withSignal,
  type Config, type Runtime as RuntimeContract, type SessionPlace } from "./config";
import { copy } from "./copy";
import { AttachmentError, combineUsage, flushUsage, hasUsage, promptContent, readRecord, recordUsage, records, trimUsage, usdCost } from "./delivery-data";
export { USAGE_LIMIT } from "./delivery-data";
import { EMPTY_HOOK_EFFECTS, HOOK_BRIDGE_UNAVAILABLE_PRE, HOOK_DISPATCH_FAILED_PRE, HOOK_EMPTY, HOOK_SESSION_UNAVAILABLE_PRE,
  INITIAL_HOOK_BRIDGE, drainPreInvocation, extractAgyPostToolResult, extractAgyToolCall, extractBearerToken,
  interpretUserPromptSubmit, normalizeHookTool, parseHookBridgeRequest, queueHookEffects, translatePostToolUseOutput,
  translatePreToolUseOutput, translateStopOutput, type HookBridgeServer, type HookBridgeState, type HookContext, type PendingHookEffects } from "./hooks";
import type { AgentIdentity, Auth, Json, ServeMcp, SessionUsage, Store } from "./host";
import { BUZZ_TOOL_PREFIX_LINE, DEFERRED_TOOLS_LINE, NO_REPLY, isMessageTool, lostReply,
  noteCall, noteFrame, proxyBuzzTools, unwrapToolCall, type ReplyFacts } from "./mcp";
import { advertisedCommands, defuseQuotedSlashCommands, defuseSlashCommands, isDirectOwnerEvent, isSlashCommand, logoutCommand, type FolderHost } from "./prompt";
export { logoutCommand } from "./prompt";
import { SessionFilesReader } from "./session-files";
import { ACP_QUOTA_EXCEEDED, AUTH_GRANT_RE, classifyAcpRpcError, classifyErrorText, classifyProcessExit, dataFolderPath, decode, hasHttpStatus, hasTranscriptCompletedPlannerResponse, hasUserBuzzMcp, isConnectionLostMessage, isCorroboratedLostConnection, isPermissionDeniedError, isSilentEmptyTurn, isWrongArchError, lines, logStepAfter, logTurnStart, mayClear, mcpServerNames,
  mcpWaitMode, mergePendingReplyBaseline, parseSessionLog, providerFailureMessage, safeAuthReason, shouldReleaseFolder, transcriptPlannerFinalState, turnFailure, upgradeDiskFull,
  type HeldFolder, type LaunchPlan, type PendingReplyBaseline, type SessionLog, type TurnFailure } from "./state";
import { cut, multiplexedChildSessionId, stepFromUpdate, stepSignature, updateStepsPlans, type ToolSnapshot } from "./tools";
import { ADC_MAX_PROCESS_AGE_MS, HOLD_PROBE_TIMEOUT_MS, PARK_REQUEST_MS, PARK_WAKE_LIMIT, PROMPT_SILENCE_MS, SILENCE_OUTCOME_TIMEOUT_MS,
  WarmController, canReuseWarm, createTurnMachine, emptyCarryover, hasCarryoverRetiringWork, hasParkedWork, hasReleasedRunningCommand, hasRetiringWork, initialResumeState, instructionDigest, isProcessInUse, isQuietSlot, isRoomError,
  isSilentCompaction, releasedCommands, resumeStep, scheduleSleepAware, selectRoom, sendInstructions, sessionCloseStep, settingOutcome, systemPromptPlacement,
  type ProcessPhase, type ResumeState, type TurnCarryover, type TurnEnd, type WarmCloseReason, type WarmConversationMeta } from "./turn";

export type GuardedWake = (member: string, wake: { channel: string; root?: string; topLevel?: true; text: string },
  options: { current: () => boolean }) => Promise<{ status: "delivered" | "dropped" }>;
export type AgyHost = FolderHost & {
  spawn: Spawn; serve: ServeMcp;
  resolveDirectory(path: string, options?: { create?: boolean }): Promise<string>;
  probeDirectory?(path: string): Promise<string | null>;
  conversationFolder?(member: string, place: SessionPlace): string | undefined;
  dispatchHook(event: string, input: unknown, context: HookContext): Promise<unknown>;
  read?(path: string, cwd: string): Promise<Uint8Array>;
  setupFolder?(input: string): Promise<string | null>;
  sessionLog?(input: string): Promise<string | null>;
  sessionFiles?(input: string): Promise<string | null>;
  mcpWait?(input: string): Promise<string | null>;
  wake?: GuardedWake; initialized?(version: unknown): void;
};

type Saved = {
  id: string; key: string; at: number; identity: string; cwd?: string; cursor?: string; defaults: Record<string, string>;
  wholeUnderThreadScope?: boolean; answeredModel?: string; lastInstructionsDigest?: string; lastUsdCost?: number;
};
type Metrics = { context?: number; cost?: number; compactions?: number };
type AssistantTextState = {
  lastAssistantText: string; resetAssistantText: boolean; lastAssistantTextCapped: boolean; assistantLeak: LeakScannerState;
};
type PendingHookSession = AssistantTextState & {
  id: string; member: string; cwd: string;
  hookEffects: Map<string, PendingHookEffects>; notices: string[];
};
type RunResult = TurnResult & { readonly stopped?: true; readonly signedOut?: true; readonly connectionLost?: true; readonly errorCode?: TurnFolderErrorCode };
type Proc = {
  member: string; lane?: string; ephemeral?: boolean; agent: AgentIdentity; auth: Auth; authMethod?: string; generation: number; identity: string; rpc: Acp; phase: ProcessPhase;
  ready: Promise<Json>; authenticating?: Promise<void>; version?: string; profile?: string; folder?: HeldFolder;
  crashProbe?: { error: unknown; promise: Promise<unknown> };
  hookSecret?: string; hookUrl?: string;
  active: number; startedAt: number; sessions: Map<string, Session>; pendingSessions: Map<string, PendingHookSession>;
  openHooks: Map<string, number>; updating: Map<string, string[]>; openingMetrics: Map<string, Metrics>;
  resumingReset: Map<string, () => void>;
};
type WirePrompt = { detachedTools?: ReadonlySet<string> };
type Session = {
  member: string; key: string; lane: string; id: string; proc: Proc; caps: Json; cwd: string;
  server?: Awaited<ReturnType<AgyHost["serve"]>>; serverClosed?: boolean; close?: Promise<void>; ctrl: WarmController;
  meta: WarmConversationMeta; options: Json[]; lastLearnedOptions?: Json[]; lastLearnedFallback?: string; defaults: Record<string, string>; place?: HarnessConversation; agent?: Delivery["agent"];
  wakeRoot?: string; commands?: string[]; context?: number; cost?: number; compactions: number; coveredCompactions: number;
  modelBound?: boolean; turnPromptSentAt?: number; compacting?: boolean;
  answeredModel?: string; digest?: string; baseline?: PendingReplyBaseline; baselineTask?: Promise<void>; baselineAbort?: AbortController; log?: SessionLog;
  mcpReady?: { task: Promise<boolean>; abort: AbortController };
  frame?: (frame: Json, replay: boolean) => void; progress?: (sid: string, frame?: Json, closed?: boolean) => void;
  handler?: McpHandler; tools?: (message: unknown, held?: boolean) => Promise<unknown>;
  disconnect?: () => void; named?: Delivery["named"];
  hookEffects: Map<string, PendingHookEffects>; pendingHookNotices: string[];
  lastAssistantText: string; resetAssistantText: boolean; lastAssistantTextCapped: boolean; assistantLeak: LeakScannerState; hookNotice?: (reason: string, root: boolean) => void;
  hookActivity?: (closed: boolean) => void; hookContinued?: () => Promise<void>;
  heldCalls: Map<string | number, { result: Promise<unknown>; release(active: boolean, cancelled?: boolean): void }>;
  heldPermissions: Set<(active: boolean, cancelled?: boolean) => void>; readonly hasOutlivingSteer: boolean; outlivingSteers: number;
  wirePrompts: Set<WirePrompt>; readonly openWirePrompts: number; hasLiveWirePrompt(at?: number, carry?: TurnCarryover): boolean; openHooks: number;
};
type Run = {
  member: string; key: string; execKey?: string; started: number; readonly renewalAtStart: number; verificationAtStart: number; stop: AbortController; result: Promise<RunResult>;
  compact?: boolean; whole?: boolean; folderFallback?: boolean; ephemeral?: boolean; prompted?: boolean;
  place?: HarnessConversation; owner?: Delivery; wakeRoot?: string; reply: ReplyFacts;
  generation?: number; terminalize?: boolean; keepCommands?: boolean; hookTerminated?: boolean;
  steer?(delivery: Delivery, place: HarnessConversation): { result: Promise<RunResult>; stop(): Promise<void> } | undefined;
};
type ToolLog = (event: ActivityEvent) => void;
type Lane = { previous?: Promise<unknown>; release(): void };
type SteerRes = { member: string; key: string; at: number; cancel(): void; flush?: () => void };
type PromptHooks = {
  delivery?: Delivery; human?: boolean; continuation?: number; followUp?: boolean; hasBefore?: boolean; before?: SessionLog;
  canWrite?(): boolean; written?(abort: () => void, seq: number): void; blocked?(err?: unknown): void; settled?(res: Json | undefined, err?: unknown, cur?: boolean): void;
};
type PreServe = {
  readonly promise: Promise<Awaited<ReturnType<AgyHost["serve"]>>>;
  claim(): void;
  bind(slot: Session | undefined, fallback: McpHandler): void;
  isClosed(): boolean;
};
type DriveArgs = {
  delivery?: Delivery; handler?: McpHandler; saved?: Saved; fresh?: boolean; resumed: boolean; recovered?: boolean;
  placement?: { prompt?: string }; standalone?: StandaloneTurn["prompt"]; period?: string; lost?: AbortSignal; compact?: boolean; usageWake?: string;
};

const stopped: RunResult = { ok: true, stopped: true };
const wakeStamp = "\nAntigravity wake: ", HEX64 = /^[0-9a-f]{64}$/i, now = () => Date.now();
const TURN_FOLDER_MESSAGES: Readonly<Record<TurnFolderErrorCode, string>> = {
  "assigned-folder-unavailable": "The assigned conversation folder could not be verified. Check it and retry.",
  "fallback-workspace-unavailable": "The agent workspace could not be verified. Check it and retry.",
  "fallback-session-unavailable": "The agent could not start this turn. Check its configuration and retry.",
  "folder-fallback-target-changed": "The message's agent conversation changed. Review it and send a new message.",
};
const turnFolderErrorCode = (err: unknown): TurnFolderErrorCode | undefined => {
  const code = err && typeof err === "object" && "code" in err ? (err as { code?: unknown }).code : undefined;
  return typeof code === "string" && Object.hasOwn(TURN_FOLDER_MESSAGES, code) ? code as TurnFolderErrorCode : undefined;
};
const failed = (error: string, signedOut = false, errorCode?: TurnFolderErrorCode, connectionLost?: boolean): RunResult => {
  const lostConn = !signedOut && !errorCode && (connectionLost ?? isConnectionLostMessage(error));
  return { ok: false, error, ...(signedOut && { signedOut: true }), ...(lostConn && { connectionLost: true }), ...(errorCode && { errorCode }) };
};
const signedOutRenewal = new WeakMap<RunResult, number>();
const failedOut = (error: string, signedOut: boolean, renewalAtStart: number, errorCode?: TurnFolderErrorCode, connectionLost?: boolean): RunResult => {
  const res = failed(error, signedOut, errorCode, connectionLost);
  if (signedOut) signedOutRenewal.set(res, renewalAtStart);
  return res;
};
const isReusableFailure = (f?: TurnFailure) =>
  !!f && (f.keepProcess === true || !f.broken && !f.retry && !f.signInRequired && !f.connectionLost &&
    f.message !== copy.error.emptyTurn && f.message !== copy.error.connectionLost &&
    f.message !== copy.error.diskFull && f.message !== copy.error.wrongArchitecture &&
    f.message !== copy.error.permissionDenied && f.message !== copy.error.silent);
const laneKey = (m: string, k: string) => JSON.stringify([m, k]);
const sessionKey = (m: string, k: string) => STORAGE_KEYS.memberPrefix(m, "session") + k;
const procId = (a: Auth, c: Config) => JSON.stringify([a.method, a.project, a.location, c.workspace]);
const agentIdentity = (a?: { pubkey?: string; relay?: string }): AgentIdentity | undefined =>
  typeof a?.pubkey === "string" && a.pubkey && typeof a.relay === "string" && a.relay ? { pubkey: a.pubkey, relay: a.relay } : undefined;
const sameAgent = (a: AgentIdentity, b: AgentIdentity) => a.pubkey === b.pubkey && a.relay === b.relay;
const foreground = (p: Proc) => p.phase === "ready" || p.phase === "starting";
const retireProc = (p: Proc) => { if (p.phase === "ready") p.phase = "retiring"; };
const safeWarnError = (err: unknown) =>
  err instanceof AcpError ? `${err.message} (${err.method} ${err.code})`
  : err instanceof Error ? providerFailureMessage(err.message)
  : providerFailureMessage(String(err));
const warning = (task: string) => (err: unknown) => console.warn(`Antigravity ${task}: ${safeWarnError(err)}`);
const closeRpc = (rpc: Acp, task = "close", err?: Error) => { void rpc.close(err).catch(warning(task)); };
const cancellation = () => new DOMException("Stopped", "AbortError");
const anySig = (a: AbortSignal, b?: AbortSignal) => b ? AbortSignal.any([a, b]) : a;
const commands = (v: unknown): string[] => Array.isArray(v) ? v.map(r => typeof r?.name === "string" ? r.name.trim().toLowerCase() : "") : [];
const eventText = ({ trigger }: Delivery) => trigger.type === "mention" ? trigger.event.content : "text" in trigger ? trigger.text : trigger.slug;
const isWake = ({ trigger }: Delivery) => trigger.type === "plugin" && "plugin" in trigger && trigger.plugin === "com.squareup.antigravity";
const wakePeriod = (d: Delivery) => isWake(d) && "text" in d.trigger ? d.trigger.text.split(wakeStamp)[1] : undefined;
const mcpError = (id: unknown, message: string = copy.error.parkedToolUnavailable) => ({ jsonrpc: "2.0", id, error: { code: -32000, message } });
const optVal = (s: Session, cat: string) => s.options.find(r => r.category === cat)?.currentValue;
const sameLane = (r: { member: string; key: string }, m: string, k?: string) => r.member === m && (k === undefined || r.key === k);
const usagePlace = (k: string) => { const [channel = k, root] = k.split("/"); return { channel, root }; };
const isMetaUpdate = (k: unknown) => k === "available_commands_update" || k === "config_option_update" || k === "current_mode_update";
const AGENT_TEXT_UPDATES = new Set(["agent_message", "agent_message_chunk", "agent_thought", "agent_thought_chunk"]);
const isToolUpdateKind = (k: unknown) => k === "tool_call" || k === "tool_call_update" || k === "tool_call_content_chunk";
const WRITING_SIG = stepSignature({ tool: "Writing reply" }), THINKING_SIG = stepSignature({ tool: "Thinking" });
const explicitModelOf = (model?: string) => model === undefined ? undefined : model === DEFAULT_MODEL_ID ? "" : configuredModel(model);
const selected = (d: Delivery) => {
  const c = settings(d.config), cfgModel = configuredModel(c.model), model = explicitModelOf(d.model) ?? cfgModel;
  return { model, effort: d.effort ?? (model === cfgModel ? c.effort : "") };
};
const applyRoutePick = (d: Delivery, picked: { model?: string; effort?: string }): Delivery => ({
  ...d, model: picked.model === DEFAULT_MODEL_ID ? "" : (picked.model ?? ""), effort: picked.effort, route: undefined,
});
function steerSelectionConsistent(
  next: Delivery, nextCfg: Config, orig: { model: string; effort: string },
  opts: { period?: string; curModel?: string; curEffort?: string; defaultModel?: string; defaultEffort?: string },
) {
  if (!next.model && (!!next.route || isRouteModel(nextCfg.model))) {
    return !next.effort || next.effort === (opts.period ? opts.curEffort : orig.effort);
  }
  const wanted = selected(next);
  return opts.period
    ? (wanted.model || opts.defaultModel || opts.curModel) === opts.curModel &&
      (wanted.effort || opts.defaultEffort || opts.curEffort) === opts.curEffort
    : wanted.model === orig.model && wanted.effort === orig.effort;
}
function threadRootFromTags(tags: readonly (readonly string[])[]) {
  let root: string | undefined, reply: string | undefined;
  for (const [kind, id, , rel] of tags) if (kind === "e" && id && HEX64.test(id)) {
    if (rel === "root") root = id.toLowerCase();
    if (rel === "reply") reply = id.toLowerCase();
  }
  return reply ? root ?? reply : undefined;
}
const placedRoot = (d: Pick<Delivery, "place" | "placement">) =>
  d.place ? ("topLevel" in d.place ? undefined : d.place.root)
    : d.placement ? ("topLevel" in d.placement ? undefined : d.placement.root) : undefined;
const parseJson = <T>(raw: string | null) => {
  try { const v = raw === null ? undefined : JSON.parse(raw); return v && typeof v === "object" && !Array.isArray(v) ? v as T : undefined; } catch { return; }
};
function author(d: Delivery) {
  const ev = "event" in d.trigger ? d.trigger.event as { id?: unknown; pubkey?: unknown } | undefined : undefined;
  return { ...(typeof ev?.id === "string" && ev.id && { eventId: ev.id }), ...(typeof ev?.pubkey === "string" && ev.pubkey && { authorPubkey: ev.pubkey }) };
}
function targetRoot(d: Delivery, place: HarnessConversation) {
  if (place.root || place.topLevel) return place.root;
  const placed = placedRoot(d);
  if (placed) return placed;
  const { trigger } = d;
  if (trigger.type !== "mention") return "root" in trigger ? trigger.root : undefined;
  return threadRootFromTags(trigger.event.tags) ?? (HEX64.test(trigger.event.id) ? trigger.event.id : undefined);
}
function steerText(text: string) {
  const tag = "new-message-arrived-while-you-were-working", open = "\n<buzz-event>\n", close = "\n</buzz-event>";
  const once = (v: string) => text.includes(v) && text.indexOf(v) === text.lastIndexOf(v);
  const src = once(open) && once(close) ? text.replace(open, `\n<${tag}>\n`).replace(close, `\n</${tag}>`) : `<${tag}>\n${text.trim()}\n</${tag}>`;
  return src + "\n\nNote: A new message arrived while you were working. Continue your in-progress work and incorporate the new message if it's relevant; if it's unrelated, you may briefly acknowledge it and carry on.";
}
function deadline<T>(signal: AbortSignal, ms: number, task: (signal: AbortSignal) => Promise<T>, error: unknown = new DOMException("Probe timed out", "TimeoutError")): Promise<T> {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(error), ms), combined = AbortSignal.any([signal, ctrl.signal]);
  let run: Promise<T>;
  try { run = task(combined); } catch (thrown) { clearTimeout(timer); return Promise.reject(thrown); }
  return new Promise<T>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); combined.removeEventListener("abort", onAbort); };
    const onAbort = () => { stop(); reject(combined.reason); };
    if (combined.aborted) onAbort(); else combined.addEventListener("abort", onAbort, { once: true });
    run.then(v => { stop(); resolve(v); }, r => { stop(); reject(r); });
  });
}

class ReplaceProcess extends Error { constructor(readonly saved: Saved, readonly next: ResumeState, readonly original: unknown) { super(copy.error.processDisconnected); } }
class Retired extends AgyError { constructor() { super(copy.error.processDisconnected); } }
class AccountChanged extends AgyError { constructor(readonly lost: boolean) { super(lost ? copy.error.signInRequired : copy.error.signInChanged); } }
class AccountChanging extends AgyError { constructor() { super(copy.error.signInChanging); } }
class PromptSkipped extends Error { constructor(readonly withdrawn: boolean) { super("ACP prompt was skipped before writing"); } }
class FallbackTurnError extends AgyError { constructor(readonly code: TurnFolderErrorCode) { super(TURN_FOLDER_MESSAGES[code]); } }
class TurnProviderError extends AgyError { constructor(message: string, readonly connectionLost: boolean) { super(message); } }
class UnconfirmedSignInRequired extends Error { constructor(readonly causeError: unknown, readonly fallbackError?: unknown) { super(); } }
const isAmbiguousSignInError = (err: unknown) =>
  err instanceof UnconfirmedSignInRequired
  || isNoBrowserError(err)
  || err instanceof AcpError && err.method !== "logout" && !verificationChallenge(err) && err.code === -32000 && !AUTH_GRANT_RE.test(acpErrorText(err));

function createRuntime(host: AgyHost, account: Account, kit: HarnessKit, store: Store, activity?: Activity["record"], signInLink = "") {
  const members = new Map<string, Config>(), processes = new Set<Proc>(), warm = new Map<string, Session>();
  const runs = new Set<Run>(), reservations = new Set<SteerRes>(), listeners = new Set<() => void>();
  const lanes = new Map<string, Promise<unknown>>(), tools = new Map<string, Set<Promise<unknown>>>(), newSessions = new Set<string>();
  const savedCache = new Map<string, Saved | null>(), savedRevs = new Map<string, number>(), savedStoreRev = new Map<string, number>();
  const conversationCache = new Map<string, { rev: number; value: readonly { key: string; at: number }[] }>();
  const hookProcs = new Map<string, Proc>(), bridgeAbort = new AbortController();
  const readLimit = slots(8), setupFolder = host.setupFolder?.bind(host) ?? account.setupFolder;
  let disposed = false, hookBridge: HookBridgeState = INITIAL_HOOK_BRIDGE;

  const upgradeProcDiskFull = (proc: Proc | undefined, err: unknown, signal?: AbortSignal) => {
    if (!isCrashLogCandidate(err)) return Promise.resolve(err);
    if (proc?.crashProbe && proc.crashProbe.error === err) return signal ? withSignal(proc.crashProbe.promise, signal) : proc.crashProbe.promise;
    return upgradeDiskFull(setupFolder, proc?.folder?.folder, err, signal);
  };
  const readFile = (path: string, cwd: string, signal?: AbortSignal) => readLimit(() => host.read!(path, cwd), signal);
  const files = new SessionFilesReader(host.sessionFiles, host.read ? readFile : undefined);
  const changed = () => { for (const cb of listeners) cb(); };
  const warmOf = (m: string, k: string) => warm.get(laneKey(m, k));
  const findRuns = (m: string, k?: string) => [...runs].filter(r => sameLane(r, m, k));
  const hasRun = (m: string, k?: string) => { for (const r of runs) if (sameLane(r, m, k)) return true; return false; };
  const hasRes = (m: string, k?: string) => { for (const r of reservations) if (sameLane(r, m, k)) return true; return false; };
  const writeSaved = (sk: string, value: Saved | null, job: Promise<boolean>, onFail?: () => void) => {
    const rev = (savedRevs.get(sk) ?? 0) + 1, had = savedCache.has(sk), prev = savedCache.get(sk);
    savedRevs.set(sk, rev); savedCache.set(sk, value); savedStoreRev.delete(sk);
    return job.then(ok => {
      if (!ok) {
        if (savedRevs.get(sk) === rev) { savedStoreRev.delete(sk); if (had) savedCache.set(sk, prev!); else savedCache.delete(sk); }
        onFail?.();
      }
      return ok;
    });
  };
  const saved = (m: string, k: string) => { const sk = sessionKey(m, k); return savedCache.has(sk) ? (savedCache.get(sk) ?? undefined) : readRecord<Saved>(store, sk); };
  const save = (m: string, k: string, row: Saved) => writeSaved(sessionKey(m, k), row, store.set(sessionKey(m, k), JSON.stringify(row)));
  const forget = (m: string, k: string, id?: string) => {
    if (id !== undefined && saved(m, k)?.id !== id) return Promise.resolve(true);
    const job = writeSaved(sessionKey(m, k), null, store.remove(sessionKey(m, k)), changed);
    changed();
    return job;
  };
  async function readSaved(m: string, k: string, signal?: AbortSignal) {
    const sk = sessionKey(m, k), storeRev = store.revision?.();
    if (storeRev !== undefined && savedStoreRev.get(sk) === storeRev && savedCache.has(sk)) return savedCache.get(sk) ?? undefined;
    const rev = savedRevs.get(sk) ?? 0;
    store.get(sk);
    const revBefore = store.revision?.();
    try {
      const parsed = parseJson<Saved>(await withSignal(store.read(sk), signal));
      if ((savedRevs.get(sk) ?? 0) !== rev) return saved(m, k);
      savedCache.set(sk, parsed ?? null);
      if (revBefore !== undefined && store.revision?.() === revBefore) savedStoreRev.set(sk, revBefore);
      return parsed;
    } catch (err) { signal?.throwIfAborted(); warning("session read")(err); return saved(m, k); }
  }
  const patchSaved = (s: Session, fn: (row: Saved) => Saved | undefined) => {
    const row = saved(s.member, s.key), next = row?.id === s.id ? fn(row) : undefined;
    if (next) save(s.member, s.key, next);
  };
  const clearDigest = (s: Session) => patchSaved(s, r => {
    if (r.lastInstructionsDigest === undefined) return;
    const next = { ...r }; delete next.lastInstructionsDigest; return next;
  });
  const saveCost = (s: Session) => patchSaved(s, r =>
    s.cost !== undefined && s.cost > 0 && r.lastUsdCost !== s.cost ? { ...r, lastUsdCost: s.cost } : undefined);
  const hasSibling = (p: Proc, id: string) => p.active > 1 || p.sessions.size > (p.sessions.has(id) ? 1 : 0);
  const touchWarm = (s: Session) => { warm.delete(s.lane); warm.set(s.lane, s); };
  const invalidateBaseline = (s: Session) => { s.baselineAbort?.abort(); s.baselineAbort = undefined; };
  const setTitle = (s: Session, v: unknown) => {
    if (typeof v !== "string" || !v.trim() || !s.named) return;
    const cb = s.named; s.named = undefined; cb(v.trim());
  };
  const learn = (s: Session, v: unknown, fallback?: string) => {
    if (!Array.isArray(v)) return;
    s.options = v;
    if (s.lastLearnedOptions === v && s.lastLearnedFallback === fallback) return;
    s.lastLearnedOptions = v; s.lastLearnedFallback = fallback;
    account.learn(s.proc.auth, s.options, fallback);
  };
  const assigned = (m: string, place?: Pick<HarnessConversation, "channel" | "root">) =>
    place ? host.conversationFolder?.(m, { channelId: place.channel, ...(place.root && { root: place.root }) }) : undefined;
  const viable = (s: Session, proc: Proc, row: Saved | undefined, cwd: string, conv?: WarmConversationMeta, period?: string, quiet = false) =>
    canReuseWarm({
      ctrl: s.ctrl, sessionId: s.id, sameProcess: s.proc === proc, processConnected: proc.rpc.connected,
      processPhase: proc.phase, serverClosed: !!s.serverClosed, identity: s.proc.identity, cwd: s.cwd, conversation: s.meta,
      openWirePrompts: s.openWirePrompts, hasLiveWirePrompt: (at, carry) => s.hasLiveWirePrompt(at, carry), hasOutlivingSteer: s.hasOutlivingSteer, openHooks: s.openHooks,
    }, { savedSessionId: row?.id, identity: proc.identity, cwd, conversation: conv, wakePeriod: period, requireQuiet: quiet });
  const handleMetaFrame = (s: Session, data: Json) => {
    if (data.sessionUpdate === "available_commands_update") s.commands = commands(data.availableCommands);
    if (data.sessionUpdate === "session_info_update") { setTitle(s, data.title); return true; }
    return false;
  };
  const clearAssistantText = (s: AssistantTextState) => {
    s.lastAssistantText = ""; s.resetAssistantText = false; s.lastAssistantTextCapped = false; s.assistantLeak = createLeakScanner();
  };
  const appendAssistantChunk = (s: AssistantTextState, chunk: string, stripLeadingNl: boolean) => {
    if (!chunk) return false;
    const open = Boolean(s.lastAssistantText && !s.resetAssistantText);
    if (open) {
      if (!s.lastAssistantTextCapped) {
        const combined = s.lastAssistantText + chunk;
        s.lastAssistantText = cut(combined, 16_384);
        if (combined.length >= 16_384) s.lastAssistantTextCapped = true;
      }
      return true;
    }
    const normalized = stripLeadingNl ? chunk.replace(/^(?:\r?\n)+/, "") : chunk;
    if (!normalized.trim()) return false;
    s.lastAssistantText = cut(normalized, 16_384);
    s.resetAssistantText = false;
    s.lastAssistantTextCapped = normalized.length >= 16_384;
    return true;
  };
  const flushAssistantText = (s: AssistantTextState) => {
    const leak = s.assistantLeak;
    if (leak.mode === "text" && leak.held && !(leak.heldBlank && !(s.lastAssistantText && !s.resetAssistantText))) {
      appendAssistantChunk(s, leak.held, leak.afterLeak);
    }
    s.assistantLeak = createLeakScanner();
  };
  const readAssistantText = (s: AssistantTextState) => {
    const leak = s.assistantLeak;
    if (leak.mode !== "text" || !leak.held) return s.lastAssistantText;
    const open = Boolean(s.lastAssistantText && !s.resetAssistantText);
    if (open) return s.lastAssistantTextCapped ? s.lastAssistantText : cut(s.lastAssistantText + leak.held, 16_384);
    if (leak.heldBlank) return s.lastAssistantText;
    const normalized = leak.afterLeak ? leak.held.replace(/^(?:\r?\n)+/, "") : leak.held;
    return normalized.trim() ? cut(normalized, 16_384) : s.lastAssistantText;
  };
  const trackAssistantText = (s: AssistantTextState, data: Json) => {
    const kind = data.sessionUpdate;
    if ((kind === "agent_message" || kind === "agent_message_chunk") && typeof data.content?.text === "string" && data.content.text) {
      s.assistantLeak = stepLeakScanner(
        s.assistantLeak,
        data.content.text,
        0,
        () => Boolean(s.lastAssistantText && !s.resetAssistantText),
        (text, stripLeadingNl) => appendAssistantChunk(s, text, stripLeadingNl),
        undefined,
        0,
      ).state;
    } else if (kind === "tool_call") {
      flushAssistantText(s);
      s.resetAssistantText = true;
    }
  };
  const parkFrame = (s: Session, data: Json, fallback?: string) => {
    if (data.sessionUpdate === "config_option_update") learn(s, data.configOptions, fallback);
    else if (data.sessionUpdate !== "available_commands_update" && data.sessionUpdate !== "current_mode_update") {
      invalidateBaseline(s); s.ctrl.onFrame(now(), data);
    }
  };
  const trackTool = <T>(m: string, task: Promise<T>) => {
    const pending = tools.get(m) ?? new Set<Promise<unknown>>();
    tools.set(m, pending); pending.add(task);
    return task.finally(() => { pending.delete(task); if (!pending.size) tools.delete(m); });
  };
  const releaseHeld = (s: Session, active: boolean) => {
    s.proc.rpc.holdPermissions(s.id);
    for (const rel of [...s.heldPermissions]) rel(active);
    for (const call of [...s.heldCalls.values()]) call.release(active);
  };
  const teardownSlot = (s: Session) => {
    saveCost(s); invalidateBaseline(s); s.baselineTask = undefined; s.mcpReady?.abort.abort(); s.mcpReady = undefined; releaseHeld(s, false);
    s.hookEffects.clear(); s.pendingHookNotices.length = 0; s.outlivingSteers = 0; s.wirePrompts.clear(); s.openHooks = 0;
    clearAssistantText(s); s.hookNotice = s.hookActivity = s.hookContinued = undefined;
    s.disconnect = s.handler = s.tools = s.frame = s.progress = s.named = undefined;
  };
  const cancelReservations = (m?: string, k?: string) => {
    const matched = [...reservations].filter(r => (m === undefined || r.member === m) && (k === undefined || r.key === k));
    for (const r of matched) r.cancel();
    for (const r of matched) r.flush?.();
  };
  const resultFor = (run: Run, d: Delivery, res: RunResult): RunResult =>
    run.owner === d || !res.ok || res.stopped ? res : { ok: res.ok };
  const cancelNative = (s: Session) => {
    if (!disposed && s.proc.rpc.connected) void s.proc.rpc.notify("session/cancel", { sessionId: s.id }).catch(err => {
      if (!disposed) warning("cancel")(err);
    });
  };
  const finishRec = (rec: ToolLog, outcome: "done" | "stopped" | "failed", error?: string, term?: boolean, keepCommands?: boolean) =>
    rec({ type: "finish", outcome, ...(error && { error }), ...(term && { terminalizeSubagents: true }), ...(keepCommands && { keepCommands: true }) });
  const closeUnhealthy = (s: Session) => closeSlot(s, "unhealthy");

  function closeIdle(p: Proc) {
    if (!p.rpc.connected || p.phase === "closed" || p.active) return;
    let parked = false;
    for (const s of warm.values()) if (s.proc === p && s.ctrl.phase !== "closed") { parked = true; break; }
    if (p.phase === "retiring" && parked) return;
    if (p.phase !== "retiring" && p.phase !== "draining_leaked" && (parked || isProcessInUse(p, runs, reservations))) return;
    closeRpc(p.rpc);
  }
  function evict(p: Proc, reason: WarmCloseReason) {
    for (const s of warm.values()) if (s.proc === p && s.ctrl.parked) void closeSlot(s, reason);
  }
  function leak(p: Proc) {
    if (!p.rpc.connected || p.phase === "draining_leaked") return;
    p.phase = "draining_leaked"; evict(p, "unhealthy"); closeIdle(p);
  }
  function closeSlot(s: Session, reason: WarmCloseReason): Promise<void> {
    if (s.ctrl.phase !== "closing" && s.ctrl.phase !== "closed") s.ctrl.requestClose(reason);
    return s.close ?? Promise.resolve();
  }
  function disposeSlot(s: Session) {
    if (s.close) return s.close;
    const { proc, lane, id, caps, server } = s;
    teardownSlot(s);
    s.close = Promise.resolve().then(async () => {
      await closeNative(proc, caps, id);
      if (server) await server.close().catch(warning("tools close"));
      s.ctrl.markClosed();
      if (warm.get(lane) === s) warm.delete(lane);
      if (proc.sessions.get(id) === s) { proc.sessions.delete(id); proc.updating.delete(id); }
      closeIdle(proc);
      if (!disposed) changed();
    });
    return s.close;
  }
  function parkWait<T>(s: Session, setup: (done: (active: boolean, cancelled?: boolean) => void) => () => void, settle: (active: boolean) => T | Promise<T>, signal?: AbortSignal) {
    if (signal?.aborted) return Promise.resolve(settle(false));
    return new Promise<T>(resolve => {
      let settled = false, cleanup: (() => void) | undefined;
      const done = (active: boolean, cancelled = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        cleanup?.();
        if (cancelled) s.ctrl.onHeldCancelled(now(), crypto.randomUUID(), s.heldPermissions.size > 0 || s.heldCalls.size > 0);
        resolve(settle(active));
      };
      const onAbort = () => done(false, true);
      const timer = setTimeout(() => done(false), PARK_REQUEST_MS);
      signal?.addEventListener("abort", onAbort, { once: true });
      cleanup = setup(done);
      invalidateBaseline(s);
      s.ctrl.onHeldRequest(now());
    });
  }
  function held(s: Session, message: unknown, id: string | number) {
    const prev = s.heldCalls.get(id);
    if (prev) return prev.result;
    let entry!: { result: Promise<unknown>; release(active: boolean, cancelled?: boolean): void };
    const result = parkWait<unknown>(s, done => {
      entry = { release: done, result: Promise.resolve() };
      s.heldCalls.set(id, entry);
      return () => { if (s.heldCalls.get(id) === entry) s.heldCalls.delete(id); };
    }, active => active && s.tools ? s.tools(message, true).catch(() => mcpError(id)) : mcpError(id));
    entry.result = result;
    return result;
  }
  function holdPermission(s: Session, signal?: AbortSignal) {
    if (!(s.ctrl.parked || s.ctrl.phase === "acquiring") || !s.ctrl.parking?.supportsWake) return Promise.resolve(false);
    return parkWait(s, done => {
      s.heldPermissions.add(done);
      return () => { s.heldPermissions.delete(done); };
    }, active => active, signal);
  }
  function captureBaseline(s: Session, includeUser: boolean) {
    if (!host.sessionFiles || disposed) return;
    const task = (s.baselineTask ?? Promise.resolve()).then(async () => {
      if (s.close || disposed || s.baselineTask !== task) return;
      const stop = new AbortController();
      s.baselineAbort = stop;
      try {
        const next = await deadline(stop.signal, HOLD_PROBE_TIMEOUT_MS, sig => files.baseline(s.id, s.cwd, sig, includeUser));
        if (next && !stop.signal.aborted) s.baseline = mergePendingReplyBaseline(s.baseline, next);
      } catch { return; }
      finally { if (s.baselineAbort === stop) s.baselineAbort = undefined; }
    });
    s.baselineTask = task;
    void task.finally(() => { if (s.baselineTask === task) s.baselineTask = undefined; });
  }
  function park(s: Session, carry: TurnCarryover, wakes: number) {
    saveCost(s); s.tools = s.handler = s.disconnect = s.progress = undefined;
    flushAssistantText(s); s.resetAssistantText = true;
    const supportsWake = !!host.wake && supportsPostPromptStream(s.proc.version);
    s.proc.rpc.holdPermissions(s.id, supportsWake ? signal => holdPermission(s, signal) : undefined);
    s.frame = frame => { if (!handleMetaFrame(s, frame)) parkFrame(s, frame); };
    touchWarm(s);
    s.ctrl.park(now(), crypto.randomUUID(), carry, wakes, supportsWake);
    changed();
  }
  function parkAfter(s: Session, healthy: boolean, signal: AbortSignal, carry: TurnCarryover, wakes: number, run?: Run) {
    const at = now(), work = hasParkedWork(carry, at);
    const needsWake = work || [...carry.tools.values()].some(t => t.detached !== "released" && (t.status === "running" || t.status === "in_progress"));
    if (disposed || !healthy || signal.aborted || !s.place || run?.ephemeral || s.serverClosed || !s.proc.rpc.connected ||
      warm.get(s.lane) !== s || !s.caps.sessionCapabilities?.close ||
      s.proc.phase !== "ready" && !(s.proc.phase === "retiring" && hasCarryoverRetiringWork(carry, {
        liveWirePrompt: s.hasLiveWirePrompt(at, carry), hasOutlivingSteer: s.hasOutlivingSteer, openHooks: s.openHooks,
      }, at)) || needsWake && !host.wake) return false;
    if (run?.place && run.owner) { s.place = run.place; s.agent = run.owner.agent; s.wakeRoot = targetRoot(run.owner, run.place); }
    park(s, carry, wakes);
    return true;
  }
  function reserve(lane: string): Lane {
    const previous = lanes.get(lane);
    let release!: () => void;
    const gate = new Promise<void>(r => { release = () => r(); });
    lanes.set(lane, gate);
    void gate.then(() => { if (lanes.get(lane) === gate) lanes.delete(lane); });
    return { previous, release };
  }
  function enqueue(member: string, key: string, outer: AbortSignal | undefined, flags: Partial<Run>,
    exec: (run: Run, signal: AbortSignal, previous?: Promise<unknown>) => Promise<RunResult>, reserved?: Lane) {
    const lane = reserved ?? reserve(laneKey(member, key)), stop = new AbortController(), signal = anySig(stop.signal, outer);
    const run: Run = { member, key, started: now(), renewalAtStart: account.renewals, verificationAtStart: account.verificationSeq, stop, reply: NO_REPLY, ...flags, result: Promise.resolve(stopped) };
    const previous = lane.previous?.catch(() => undefined);
    runs.add(run);
    run.result = exec(run, signal, previous ? withSignal(previous, signal) : undefined).finally(() => {
      runs.delete(run);
      for (const p of processes) if (p.member === member) closeIdle(p);
      changed();
    });
    void (previous ? Promise.allSettled([previous, run.result]) : run.result).then(lane.release, lane.release);
    return run;
  }
  function failureInfo(err: unknown, generation?: number) {
    const errorCode = turnFolderErrorCode(err);
    const verification = !errorCode ? verificationChallenge(err) : undefined;
    if (verification && generation !== undefined) account.noteVerification(generation, verification.url);
    const authOffline = !errorCode && !verification && err instanceof AuthOfflineError;
    const signIn = !errorCode && !verification && !authOffline && isSignInRequired(err), cleared = signIn && generation !== undefined ? account.invalidate(generation) : undefined;
    const signedOut = signIn || err instanceof AccountChanged && err.lost;
    const detail = signIn ? signInDetail(err) : "";
    const exitFailure = err instanceof ProcessExited ? classifyProcessExit(err.code, err.stderr) : undefined;
    const wrongArch = !exitFailure && isWrongArchError(err);
    const permDenied = !exitFailure && !wrongArch && isPermissionDeniedError(err);
    const mcpInit = isMcpInitFailure(err);
    const diskFull = !exitFailure && !wrongArch && !permDenied && !mcpInit && isDiskFullError(err);
    const acpQuota = !errorCode && !verification && !signIn && !authOffline && err instanceof AcpError && err.code === ACP_QUOTA_EXCEEDED
      ? classifyAcpRpcError(err.code, err.data, acpErrorText(err), now()) : undefined;
    const base = errorCode ? (err instanceof Error && err.message ? err.message : TURN_FOLDER_MESSAGES[errorCode])
      : verification ? copy.error.accountVerification
      : authOffline ? copy.error.authOffline
      : signIn ? (detail ? `${copy.error.signInRequired} ${detail}` : copy.error.signInRequired)
      : exitFailure ? exitFailure.message
      : wrongArch ? copy.error.wrongArchitecture
      : permDenied ? copy.error.permissionDenied
      : mcpInit ? copy.error.mcpServerInitFailed
      : diskFull ? copy.error.diskFull
      : acpQuota ? acpQuota.message
      : err instanceof AgyError ? err.message : copy.error.turnFailed;
    const message = errorCode ? base : copy.error.withSettingsLink(base, signInLink);
    const failedModel = err instanceof ModelUnavailableError ? err.model.trim() : "";
    const acpText = err instanceof AcpError ? acpErrorText(err) : "";
    const connectionLost = !signedOut && !verification && !errorCode && (
      authOffline
      || (err instanceof TurnProviderError ? err.connectionLost
        : err instanceof AcpError ? !acpQuota && !exitFailure && !wrongArch && !permDenied && !mcpInit && !diskFull && !hasHttpStatus(acpText, undefined, err.data) && isConnectionLostMessage(acpText)
        : isConnectionLostMessage(base))
    );
    return {
      message,
      errorCode,
      signedOut,
      connectionLost,
      failedModel: failedModel && failedModel.length <= 200 ? failedModel : undefined,
      notify: !(err instanceof AccountChanged || err instanceof AccountChanging || signIn && cleared === false),
      stopped: err instanceof AccountChanged && !err.lost,
    };
  }
  async function resolveUnconfirmedSignIn(err: unknown, generation: number | undefined, signal?: AbortSignal) {
    if (!isAmbiguousSignInError(err)) return err;
    if (signal?.aborted || disposed) return err;
    const fallback = err instanceof UnconfirmedSignInRequired && err.fallbackError !== undefined ? err.fallbackError : new AgyError(copy.error.turnFailed);
    if (generation !== undefined && generation !== account.generation) return new AccountChanged(account.lastChange === "lost");
    if (generation === undefined) return fallback;
    const status = await account.confirmSignedOut(generation, signal);
    if (signal?.aborted || disposed) return err;
    if (generation !== account.generation) return new AccountChanged(account.lastChange === "lost");
    if (status === "offline") return new AuthOfflineError();
    if (status === "signed-out") return err instanceof UnconfirmedSignInRequired ? err.causeError : err;
    return fallback;
  }
  function scanMcp(proc: Proc, signal: AbortSignal) {
    const path = proc.profile;
    if (!path || !host.read || !host.mcpWait) return;
    return withSignal(readFile(path + "/config/mcp_config.json", path, signal), signal).then(bytes => {
      const text = new TextDecoder().decode(bytes), names = mcpServerNames(text);
      return { names: names.filter(n => n !== "buzz"), buzz: hasUserBuzzMcp(text) };
    }, () => ({ names: [] as string[], buzz: false }));
  }
  function placeKey(member: string, place: SessionPlace & { isolated?: boolean }) {
    const { channelId: channel, root } = place;
    if (!root || members.get(member)?.scope === "channel" && !place.isolated) return channel;
    const thread = `${channel}/${root}`;
    if (place.isolated || saved(member, thread) || hasRun(member, thread)) return thread;
    if (findRuns(member, channel).some(r => r.whole)) return channel;
    const row = saved(member, channel);
    return row && row.wholeUnderThreadScope !== false ? channel : thread;
  }
  function newSlot(proc: Proc, caps: Json, run: Run, delivery: Pick<Delivery, "agent"> | undefined, cwd: string, meta: WarmConversationMeta,
    result: Awaited<ReturnType<typeof openNative>>, server?: Session["server"]) {
    const lane = laneKey(run.member, run.execKey ?? run.key), { id, previous, opened, mcp } = result;
    const metrics = proc.openingMetrics.get(id), savedCost = previous?.lastUsdCost;
    proc.openingMetrics.delete(id);
    const ctrl = new WarmController({
      requestWake: period => {
        const place = slot.place;
        if (!host.wake || !place) return;
        const current = () => !disposed && warm.get(lane) === slot && ctrl.isCurrentWake(period, true);
        const drop = () => { if (warm.get(lane) === slot) ctrl.onWakeDropped(period); };
        const payload = { channel: place.channel, ...(slot.wakeRoot ? { root: slot.wakeRoot } : place.topLevel ? { topLevel: true as const } : {}),
          text: copy.activity.backgroundWake + wakeStamp + period };
        void Promise.resolve().then(() => current() ? host.wake!(slot.member, payload, { current }) : undefined)
          .then(res => { if (res?.status === "dropped") drop(); }, drop);
      },
      recordNotice: notice => {
        activity?.(slot.member, slot.key, { type: "notice", severity: "warning", title: notice.title, description: notice.description });
        if (notice.notifyThread && slot.place && slot.agent && !disposed) {
          const place = slot.wakeRoot && !slot.place.topLevel && !slot.place.root ? { ...slot.place, root: slot.wakeRoot } : slot.place;
          void kit.reply(slot.agent, place, copy.activity.wakeLimitThreadNotice(PARK_WAKE_LIMIT)).catch(warning("wake notice"));
        }
      },
      probeLiveWork: probe => {
        const at = now();
        if (slot.hasLiveWirePrompt(at) || slot.hasOutlivingSteer || slot.openHooks > 0) {
          if (warm.get(lane) === slot) ctrl.onLiveWork(probe, at, "live");
          return;
        }
        const released = releasedCommands(slot.ctrl.parking?.carryover, at);
        const task = async (sig: AbortSignal) => {
          if (slot.baselineTask) await withSignal(slot.baselineTask, sig);
          return files.live(id, sig, slot.baseline, proc.startedAt, now(), released, slot.turnPromptSentAt);
        };
        void deadline(proc.rpc.gone, HOLD_PROBE_TIMEOUT_MS, task).catch(() => "unknown" as const)
          .then(work => { if (warm.get(lane) === slot) ctrl.onLiveWork(probe, now(), work); });
      },
      closeSession: () => { void disposeSlot(slot); },
    });
    const pending = proc.pendingSessions.get(id);
    proc.pendingSessions.delete(id);
    const slot: Session = {
      member: run.member, key: run.key, lane, place: run.place, proc, id, caps, cwd, agent: delivery?.agent, meta, server, ctrl,
      options: Array.isArray(opened.configOptions) ? opened.configOptions : [], defaults: { ...previous?.defaults }, commands: proc.updating.get(id),
      answeredModel: previous?.answeredModel, digest: previous?.lastInstructionsDigest,
      context: metrics?.context, cost: metrics?.cost ?? (savedCost !== undefined && Number.isFinite(savedCost) && savedCost >= 0 ? savedCost : undefined),
      compactions: metrics?.compactions ?? 0, coveredCompactions: 0, modelBound: false, mcpReady: mcp ? startMcpWait(id, mcp, proc.rpc.gone) : undefined,
      hookEffects: pending?.hookEffects ?? new Map(), pendingHookNotices: pending?.notices ?? [],
      lastAssistantText: pending?.lastAssistantText ?? "", resetAssistantText: pending?.resetAssistantText ?? false, lastAssistantTextCapped: pending?.lastAssistantTextCapped ?? false, assistantLeak: pending?.assistantLeak ?? createLeakScanner(),
      heldCalls: new Map(), heldPermissions: new Set(), outlivingSteers: 0, get hasOutlivingSteer() { return this.outlivingSteers > 0; },
      wirePrompts: new Set<WirePrompt>(),
      get openWirePrompts() { return this.wirePrompts.size; },
      hasLiveWirePrompt(at = now(), carry = ctrl.parking?.carryover) {
        if (!this.wirePrompts.size) return false;
        const rel = releasedCommands(carry, at)?.toolIds;
        for (const entry of this.wirePrompts) {
          if (!entry.detachedTools?.size || !rel || ![...entry.detachedTools].every(tid => rel.has(tid))) return true;
        }
        return false;
      },
      openHooks: proc.openHooks.get(id) ?? 0,
    };
    proc.sessions.set(id, slot);
    if (run.place && server && !run.ephemeral) warm.set(lane, slot);
    return slot;
  }

  async function withRoom<T>(action: () => Promise<T>, signal: AbortSignal, needsProcess = false) {
    for (;;) {
      signal.throwIfAborted();
      try { return await action(); }
      catch (err) {
        const warmSlots = !disposed && !signal.aborted && isRoomError(err) ? [...warm.values()] : undefined;
        const room = warmSlots && selectRoom(warmSlots, s => {
          if (!needsProcess) return true;
          if (isProcessInUse(s.proc, runs, reservations)) return false;
          for (const o of warmSlots) if (o !== s && o.proc === s.proc) return false;
          return true;
        });
        if (!room) throw err;
        await closeSlot(room, "evicted");
        if (room.proc.rpc.connected && needsProcess) throw err;
        if (!room.proc.rpc.connected) await withSignal(room.proc.rpc.close(), AbortSignal.timeout(5000)).catch(() => undefined);
      }
    }
  }
  async function authenticate(proc: Proc, signal: AbortSignal) {
    try { await proc.rpc.call("authenticate", { methodId: proc.authMethod ?? proc.auth.method }, signal); }
    catch (err) {
      const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err, signal);
      if (offline instanceof AuthOfflineError) throw offline;
      if (usesBrowser(proc.auth.method) && signal.reason instanceof SetupTimeoutError) throw new SignInRequired();
      throw authFailure(err);
    }
  }
  async function reauthenticate(proc: Proc, signal: AbortSignal) {
    const attempt = proc.authenticating ??= deadline(proc.rpc.gone, 120000, s => authenticate(proc, s), new SetupTimeoutError())
      .finally(() => { proc.authenticating = undefined; });
    return withSignal(attempt, signal);
  }
  async function handleHookBridge(message: unknown) {
    const req = parseHookBridgeRequest(message);
    if (!req) return { jsonrpc: "2.0", id: (message as Json)?.id ?? null, error: { code: -32601, message: "Method not found" } };
    const proc = hookProcs.get(req.secret);
    if (!proc) return { jsonrpc: "2.0", id: req.id, error: { code: -32600, message: "Unknown hook caller" } };
    if (disposed || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) {
      return req.event === "pre" ? HOOK_BRIDGE_UNAVAILABLE_PRE : HOOK_EMPTY;
    }
    const convId = typeof req.input.conversationId === "string" ? req.input.conversationId : "";
    const rootId = typeof req.input.rootConversationId === "string" ? req.input.rootConversationId : "";
    const exact = convId ? proc.sessions.get(convId) : undefined;
    const parent = !exact && rootId ? proc.sessions.get(rootId) : undefined;
    const fallbackParent = !exact && !parent && convId && !rootId && proc.sessions.size === 1 ? proc.sessions.values().next().value : undefined;
    const pendingExact = !exact && !parent && !fallbackParent && convId ? proc.pendingSessions.get(convId) : undefined;
    const pendingParent = !exact && !parent && !fallbackParent && !pendingExact && rootId ? proc.pendingSessions.get(rootId) : undefined;
    const session = exact ?? parent ?? fallbackParent;
    const pending = pendingExact ?? pendingParent;
    const target = session ?? pending;
    const isSubagent = !!(parent ?? fallbackParent ?? pendingParent) && !!convId;
    if (!target) return req.event === "pre" ? HOOK_SESSION_UNAVAILABLE_PRE : HOOK_EMPTY;
    const scopeId = convId || target.id;
    const queueEffect = (effect: ReturnType<typeof translatePostToolUseOutput>) => {
      if (!effect) return;
      const prev = target.hookEffects.get(scopeId) ?? EMPTY_HOOK_EFFECTS;
      const next = queueHookEffects(prev, effect);
      if (next !== prev) target.hookEffects.set(scopeId, next);
      if (effect.terminateReason !== undefined) {
        const live = session ?? proc.sessions.get(target.id);
        if (live) {
          if (live.hookNotice) live.hookNotice(effect.terminateReason, !isSubagent);
          else live.pendingHookNotices.push(effect.terminateReason);
        } else if (pending) {
          pending.notices.push(effect.terminateReason);
        }
      }
    };
    if (req.event === "preinv") {
      const current = target.hookEffects.get(scopeId);
      if (!current) return HOOK_EMPTY;
      const { next, response } = drainPreInvocation(current);
      if (next === EMPTY_HOOK_EFFECTS) target.hookEffects.delete(scopeId); else target.hookEffects.set(scopeId, next);
      return response;
    }
    const setHooks = (count: number) => {
      if (count > 0) proc.openHooks.set(target.id, count); else proc.openHooks.delete(target.id);
      const live = proc.sessions.get(target.id);
      if (live) live.openHooks = Math.max(0, count);
      return live;
    };
    const beginHook = () => { setHooks((proc.openHooks.get(target.id) ?? 0) + 1)?.hookActivity?.(false); };
    const endHook = () => {
      const next = Math.max(0, (proc.openHooks.get(target.id) ?? 0) - 1);
      const live = setHooks(next);
      live?.hookActivity?.(true);
      if (!next && !disposed && live && proc.phase === "retiring" && warm.get(live.lane) === live && live.ctrl.parked && isQuietSlot(live))
        void closeSlot(live, "replaced");
    };
    const dispatch = async (event: string, input: Json) => {
      try { return { ok: true as const, output: await host.dispatchHook(event, input, { agent: target.member, session: target.id }) }; }
      catch (err) { warning(`${event} hook`)(err); return { ok: false as const, output: undefined }; }
    };
    const transcriptPath = typeof req.input.transcriptPath === "string" && req.input.transcriptPath ? req.input.transcriptPath : undefined;
    beginHook();
    try {
      if (req.event === "stop") {
        if (!isSubagent) {
          if (session?.compacting) return HOOK_EMPTY;
          const lastAssistant = readAssistantText(target);
          const res = await dispatch("Stop", {
            session_id: target.id, cwd: target.cwd, hook_event_name: "Stop",
            ...(transcriptPath && { transcript_path: transcriptPath }),
            stop_hook_active: req.input.continuationActive === true,
            ...(lastAssistant && { last_assistant_message: lastAssistant }),
          });
          const translated = res.ok ? translateStopOutput(res.output, req.input) : HOOK_EMPTY;
          const textTarget = session ?? proc.sessions.get(target.id) ?? target;
          if (translated.decision === "continue") {
            clearAssistantText(textTarget);
            const live = session ?? proc.sessions.get(target.id);
            await live?.hookContinued?.();
          } else textTarget.hookEffects.delete(scopeId);
          return translated;
        }
        if (convId) {
          const res = await dispatch("SubagentStop", {
            session_id: target.id, agent_id: convId, cwd: target.cwd,
            hook_event_name: "SubagentStop",
            ...(transcriptPath && { transcript_path: transcriptPath }),
            stop_hook_active: req.input.continuationActive === true,
          });
          const translated = res.ok ? translateStopOutput(res.output, req.input) : HOOK_EMPTY;
          if (translated.decision !== "continue") target.hookEffects.delete(scopeId);
          return translated;
        }
        return HOOK_EMPTY;
      }
      const rawTool = extractAgyToolCall(req.input);
      if (req.event === "pre" && !rawTool.name) return HOOK_BRIDGE_UNAVAILABLE_PRE;
      const { toolName, toolInput, rewrite } = normalizeHookTool(rawTool.name, rawTool.args);
      const toolUseId = rawTool.id;
      if (req.event === "pre") {
        const pendingTerminate = target.hookEffects.get(scopeId)?.terminateReason;
        if (pendingTerminate !== undefined) {
          return { decision: "deny", reason: pendingTerminate || "Turn terminated by Buzz hook" };
        }
        const res = await dispatch("PreToolUse", {
          session_id: target.id, cwd: target.cwd, hook_event_name: "PreToolUse",
          ...(transcriptPath && { transcript_path: transcriptPath }),
          tool_name: toolName, tool_input: toolInput, ...(toolUseId && { tool_use_id: toolUseId }),
        });
        if (!res.ok) return HOOK_DISPATCH_FAILED_PRE;
        const translated = translatePreToolUseOutput(res.output, rewrite, toolInput);
        queueEffect(translated.effect);
        return translated.agy;
      }
      const errorText = typeof req.input.error === "string" && req.input.error.trim() ? req.input.error : undefined;
      const event = errorText ? "PostToolUseFailure" : "PostToolUse";
      const res = await dispatch(event, {
        session_id: target.id, cwd: target.cwd, hook_event_name: event,
        ...(transcriptPath && { transcript_path: transcriptPath }),
        tool_name: toolName, tool_input: toolInput, ...(toolUseId && { tool_use_id: toolUseId }),
        ...(errorText ? { error: errorText } : { tool_response: extractAgyPostToolResult(req.input) }),
      });
      if (res.ok) queueEffect(translatePostToolUseOutput(res.output));
      return HOOK_EMPTY;
    } finally {
      endHook();
    }
  }
  async function ensureHookBridge(signal: AbortSignal) {
    const currentBridge = () => hookBridge;
    const state = currentBridge();
    if (disposed || state.phase === "closed") return;
    if (state.phase === "open") return state.server;
    if (state.phase === "opening") return withSignal(state.opening, signal);
    let opening!: Promise<HookBridgeServer | undefined>;
    opening = (async () => {
      try {
        const srv = await deadline(bridgeAbort.signal, 30000, sig => withRoom(() => {
          const serve = host.serve(handleHookBridge, { sharedSession: true });
          void serve.then(s => sig.aborted ? s.close() : undefined).catch(warning("hooks close"));
          return serve;
        }, sig), new SetupTimeoutError());
        const entry: HookBridgeServer = { url: srv.url, token: extractBearerToken(srv.headers) ?? "", close: srv.close };
        const cur = currentBridge();
        if (disposed || cur.phase !== "opening" || cur.opening !== opening) {
          await srv.close().catch(warning("hooks close"));
          return;
        }
        hookBridge = { phase: "open", server: entry };
        void srv.closed.then(() => {
          const cur = currentBridge();
          if (cur.phase === "open" && cur.server === entry) {
            hookBridge = INITIAL_HOOK_BRIDGE;
            for (const p of processes) if (p.hookUrl === entry.url && p.phase !== "closed" && p.phase !== "draining_leaked") {
              const wasStarting = p.phase === "starting";
              p.phase = "draining_leaked";
              evict(p, "unhealthy");
              if (!wasStarting) closeIdle(p);
            }
          }
        });
        return entry;
      } catch (err) {
        const cur = currentBridge();
        if (cur.phase === "opening" && cur.opening === opening) hookBridge = INITIAL_HOOK_BRIDGE;
        throw err;
      }
    })();
    void opening.catch(warning("hooks open"));
    hookBridge = { phase: "opening", opening };
    return withSignal(opening, signal);
  }
  async function initialize(proc: Proc, cwd: string, savedRow?: { value: Saved | undefined }) {
    return deadline(proc.rpc.gone, 120000, async signal => {
      let plan: LaunchPlan | undefined;
      if (account.folders && proc.lane !== undefined) {
        const row = proc.ephemeral ? undefined : savedRow ? savedRow.value : await readSaved(proc.member, proc.lane, signal);
        const pendingPlan = account.folders.conversation(row?.identity === proc.identity ? row.id : undefined, !!proc.ephemeral);
        try {
          plan = await withSignal(pendingPlan, signal);
        } catch (err) {
          if (proc.ephemeral) {
            void pendingPlan.then(
              p => account.release({ folder: p.folder, bound: new Set(p.bound), ephemeral: p.ephemeral }),
              warning("ephemeral folder"),
            );
          }
          throw err;
        }
        proc.folder = { folder: plan.folder, bound: new Set(plan.bound), ...(plan.ephemeral && { ephemeral: true }) };
        if (plan.clear) {
          const path = dataFolderPath(plan.folder);
          const obs = [...processes].filter(r => r !== proc && r.folder && dataFolderPath(r.folder.folder) === path);
          const done = await withSignal(Promise.all(obs.map(async o => {
            const rejected = await o.rpc.close().then(() => false, () => true);
            return { exited: o.rpc.childExited, rejected };
          })), signal);
          if (account.hasUnconfirmedExit(path)) done.push({ exited: false, rejected: false });
          if (!mayClear(done)) throw new AgyError(copy.error.profileFailed);
        }
      }
      const bridge = await ensureHookBridge(signal);
      if (!bridge) throw cancellation();
      const launch = await account.launch(proc.auth, signal, {
        extra: ["--process-per-session", "--dangerously-skip-permissions", "--add-dir", cwd],
        plan,
      });
      const secret = crypto.randomUUID();
      proc.hookSecret = secret; proc.hookUrl = bridge.url;
      hookProcs.set(secret, proc);
      launch.env = {
        ...launch.env,
        BUZZ_AGY_HOOK_URL: bridge.url,
        ...(bridge.token && { BUZZ_AGY_HOOK_TOKEN: bridge.token }),
        BUZZ_AGY_HOOK_SECRET: secret,
      };
      proc.profile = launch.profile; proc.startedAt = now();
      const hello = await withSignal(
        proc.rpc.start((id, opts) => withRoom(() => host.spawn(id, opts), signal, true), cwd, launch, proc.agent, { signal }),
        signal,
      );
      const resolved = resolveAcpAuthMethod(proc.auth.method, hello);
      if (!resolved.ok) throw new AgyError(resolved.error);
      proc.authMethod = resolved.methodId;
      proc.version = typeof hello.agentInfo?.version === "string" ? hello.agentInfo.version : undefined;
      host.initialized?.(proc.version);
      if (disposed || !proc.rpc.connected) throw cancellation();
      if (proc.phase !== "starting" || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) {
        proc.phase = "draining_leaked"; throw new Retired();
      }
      if (outdatedAcpVersion(proc.version)) throw new AgyError(copy.status.outdated(proc.version ?? ""));
      try { await authenticate(proc, signal); }
      catch (err) {
        if (isSignInRequired(err) && !(err instanceof SignInRequired && AUTH_GRANT_RE.test(err.detail)) && !(err instanceof AcpError && AUTH_GRANT_RE.test(acpErrorText(err)))) {
          throw new UnconfirmedSignInRequired(err);
        }
        throw err;
      }
      if (proc.phase !== "starting" || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) {
        proc.phase = "draining_leaked"; throw new Retired();
      }
      proc.phase = "ready";
      return (hello.agentCapabilities ?? {}) as Json;
    }, new SetupTimeoutError());
  }
  async function startProcess(req: { member: string; key: string; cfg: Config; authSignal: AbortSignal; run: Run; agent: AgentIdentity; replacing?: boolean; preferred?: Proc; waking?: boolean; cwdOverride?: string; savedRow?: { value: Saved | undefined } }) {
    const { member, key, cfg, authSignal: signal, run, agent, replacing, preferred, waking, cwdOverride, savedRow } = req;
    let cwd: string;
    if (cwdOverride) cwd = cwdOverride;
    else {
      if (run.folderFallback && !isWorkspaceValid(cfg.workspace)) throw new FallbackTurnError("fallback-workspace-unavailable");
      try { cwd = await withSignal(host.resolveDirectory(cfg.workspace), signal); }
      catch (err) {
        signal.throwIfAborted();
        if (run.folderFallback) throw new FallbackTurnError("fallback-workspace-unavailable");
        throw err;
      }
    }
    if (disposed) throw cancellation();
    const adm = turnAdmission({ signedIn: account.signedIn(), operation: account.operation() });
    if (adm === "changing") throw new AccountChanging();
    if (adm === "signed-out") throw new SignInRequired();
    const { auth } = account.snapshot(), generation = account.generation, identity = procId(auth, cfg);
    const lane = account.folders ? key : undefined, wanted = members.get(member);
    if (wanted && wanted.workspace !== cfg.workspace) throw cancellation();
    const match = (p: Proc) => p.member === member && p.lane === lane && sameAgent(p.agent, agent) && p.rpc.connected;
    let proc = !replacing && preferred && match(preferred) && (foreground(preferred) || waking && preferred.phase === "retiring")
      ? preferred : replacing ? undefined : [...processes].find(v => match(v) && foreground(v));
    if (!proc && preferred && preferred.member === member && preferred.lane === lane && !sameAgent(preferred.agent, agent) && preferred.rpc.connected && !preferred.active) {
      closeRpc(preferred.rpc); evict(preferred, "replaced");
    }
    if (proc && (proc.generation !== generation || proc.identity !== identity)) {
      closeRpc(proc.rpc); evict(proc, "replaced"); proc = undefined;
    }
    if (proc && proc.auth.method === AGENT_PLATFORM && needsAdcAgeRecycle(proc.version) && !waking && proc.phase === "ready" && now() - proc.startedAt >= ADC_MAX_PROCESS_AGE_MS) {
      const busy = isProcessInUse(proc, runs, reservations, run) ||
        [...proc.sessions.values()].some(s => s.ctrl.phase !== "closed" && !isQuietSlot(s));
      if (!busy) {
        retireProc(proc);
        for (const s of [...proc.sessions.values()]) if (s.ctrl.parked) void closeSlot(s, "replaced");
        closeIdle(proc);
        proc = undefined;
      }
    }
    if (!proc) {
      const updates = updateStepsPlans();
      let created!: Proc;
      const rpc = createAcp(({ sessionId, update, _meta }) => {
        if (!update || typeof update !== "object") return;
        created.resumingReset.get(sessionId)?.();
        const replay = _meta?.isReplay === true, child = multiplexedChildSessionId(sessionId, update);
        if (child !== undefined) { if (!replay) for (const s of created.sessions.values()) s.progress?.(child, update); return; }
        if (update.sessionUpdate === "available_commands_update") created.updating.set(sessionId, commands(update.availableCommands));
        const slot = created.sessions.get(sessionId);
        if (update.sessionUpdate === "usage_update" || update.sessionUpdate === "compaction_update" && update.status === "completed") {
          const m: Metrics = slot ?? created.openingMetrics.get(sessionId) ?? {}, prev = m.context, c = usdCost(update);
          if (c !== undefined) m.cost = c;
          if (!replay && update.sessionUpdate === "usage_update" && Number.isFinite(update.used) && update.used > 0) m.context = update.used;
          if (isSilentCompaction(prev, m.context) || update.sessionUpdate === "compaction_update") {
            m.compactions = (m.compactions ?? 0) + 1;
            if (slot) clearDigest(slot);
          }
          if (!slot) created.openingMetrics.set(sessionId, m);
        }
        const data = updates(sessionId, update);
        if (!data) return;
        const textTarget = slot ?? created.pendingSessions.get(sessionId);
        if (textTarget && !replay) trackAssistantText(textTarget, data);
        slot?.frame?.(data, replay);
        if (!replay) for (const s of created.sessions.values()) if (s !== slot) s.progress?.(sessionId, data);
      }, reason => {
        const wasActive = created.active > 0 || created.phase === "starting";
        created.phase = "closed"; processes.delete(created);
        if (created.hookSecret) hookProcs.delete(created.hookSecret);
        created.pendingSessions.clear();
        created.openHooks.clear();
        created.resumingReset.clear();
        evict(created, "unhealthy");
        const folder = created.folder;
        if (!disposed && wasActive && setupFolder && isCrashLogCandidate(reason)) {
          created.crashProbe = { error: reason, promise: upgradeDiskFull(setupFolder, folder?.folder, reason).catch(() => reason) };
        }
        if (folder) {
          const releasable = shouldReleaseFolder(folder), probe = created.crashProbe?.promise;
          account.reserveExit(dataFolderPath(folder.folder), created.rpc, () => {
            const drop = () => { if (!disposed || releasable) void account.release(folder); };
            if (probe) void probe.finally(drop); else drop();
          }, releasable);
        }
      }, (sid, closed) => { for (const s of created.sessions.values()) s.progress?.(sid, undefined, closed); });
      proc = created = { member, lane, ...(run.ephemeral && { ephemeral: true }), agent, auth, identity, generation, rpc, phase: "starting", ready: Promise.resolve({}),
        active: 0, startedAt: now(), sessions: new Map(), pendingSessions: new Map(), openHooks: new Map(), updating: new Map(), openingMetrics: new Map(), resumingReset: new Map() };
      processes.add(proc);
      proc.ready = initialize(proc, cwd, savedRow).catch(async err => {
        if (proc!.hookSecret) hookProcs.delete(proc!.hookSecret);
        const upgraded = await upgradeProcDiskFull(proc, err);
        closeRpc(rpc);
        throw upgraded;
      });
    }
    run.generation = proc.generation;
    return { cwd, process: proc };
  }
  async function launch(req: Parameters<typeof startProcess>[0]) {
    const started = await startProcess(req);
    return { ...started, caps: await withSignal(started.process.ready, req.authSignal) };
  }
  async function sessionDirectory(member: string, key: string, cwd: string, signal: AbortSignal, place?: Pick<HarnessConversation, "channel" | "root">) {
    const folder = assigned(member, place);
    if (!folder) return cwd;
    try { return await withSignal(host.resolveDirectory(folder, { create: false }), signal); }
    catch {
      signal.throwIfAborted();
      const stale = warmOf(member, key);
      if (stale?.ctrl.parked) await closeUnhealthy(stale);
      throw new AgyError(copy.error.folderMissing(folder));
    }
  }
  async function closeNative(proc: Proc, caps: Json, id: string) {
    const decide = () => sessionCloseStep(proc.rpc.connected, !foreground(proc) && !hasSibling(proc, id),
      !!caps.sessionCapabilities?.close, proc.rpc.hasOpenAgentRequests(id));
    const init = decide();
    if (init === "skip") return;
    if (init === "retire") return leak(proc);
    const skipped = new Error("The session ends with its process.");
    try {
      await proc.rpc.call("session/close", { sessionId: id }, AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS), undefined, () => {
        const next = decide();
        if (next === "close") return;
        if (next === "retire") leak(proc);
        return skipped;
      });
    } catch (err) { if (err !== skipped) { warning("session close")(err); leak(proc); } }
  }
  function startMcpWait(id: string, mcp: { scan: Promise<{ names: string[]; buzz: boolean }>; requestedAt: number }, procSignal: AbortSignal) {
    const abort = new AbortController();
    let buzz = false;
    const task = deadline(anySig(procSignal, abort.signal), 4500, async wait => {
      const scanned = await withSignal(mcp.scan, wait);
      buzz = scanned.buzz;
      if (scanned.names.length && host.mcpWait) await withSignal(host.mcpWait(
        [mcpWaitMode(!!account.folders, id), mcp.requestedAt, ...scanned.names].join("\n") + "\n").catch(() => null), wait);
    }).then(() => buzz, () => buzz);
    return { task, abort };
  }
  async function waitMcp(s: Session, signal: AbortSignal, record: ToolLog) {
    const setup = s.mcpReady;
    if (!setup) return;
    const buzz = await withSignal(setup.task, signal);
    if (s.mcpReady === setup) {
      s.mcpReady = undefined;
      if (buzz) record({ type: "notice", severity: "warning", ...copy.activity.userMcpBuzzCollision });
    }
  }
  async function openNative(proc: Proc, caps: Json, params: Json, signal: AbortSignal, run: Run, row?: Saved, state?: ResumeState, compact = false) {
    if (row && !caps.sessionCapabilities?.resume) throw new AgyError(copy.error.sessionUnavailable);
    const scan = scanMcp(proc, signal);
    let cur = row, attempt = state ?? initialResumeState(!!row), recovered = state !== undefined;
    const cwd = typeof params.cwd === "string" ? params.cwd : "";
    const addPending = (id: string) => {
      if (!proc.pendingSessions.has(id)) {
        proc.pendingSessions.set(id, { id, member: run.member, cwd, hookEffects: new Map(), notices: [], lastAssistantText: "", resetAssistantText: false, lastAssistantTextCapped: false, assistantLeak: createLeakScanner() });
      }
    };
    for (;;) {
      const method = cur ? "session/resume" : "session/new", previous = cur;
      let requestedAt = 0, pendingId: string | undefined;
      if (cur?.id) { pendingId = cur.id; addPending(cur.id); }
      try {
        const resumeId = method === "session/resume" ? cur?.id : undefined;
        const registerActivity = resumeId
          ? (reset: () => void) => {
            proc.resumingReset.set(resumeId, reset);
            return () => { if (proc.resumingReset.get(resumeId) === reset) proc.resumingReset.delete(resumeId); };
          }
          : undefined;
        const opening = setupCall(proc.rpc, method, cur ? { ...params, sessionId: cur.id } : params, undefined, () => {
          if (!foreground(proc)) return new Retired();
          requestedAt = now();
        }, registerActivity);
        void opening.then(res => {
          const id = previous?.id ?? res.sessionId;
          if (signal.aborted && typeof id === "string" && id) { proc.pendingSessions.delete(id); proc.openingMetrics.delete(id); proc.updating.delete(id); void closeNative(proc, caps, id); }
        }, err => { if (err instanceof SetupTimeoutError) leak(proc); });
        const opened = await withSignal(opening, signal), id: unknown = previous?.id ?? opened.sessionId;
        if (typeof id !== "string" || !id) throw new AgyError(copy.error.noSessionId);
        pendingId = id; addPending(id);
        if (account.folders && proc.folder) {
          signal.throwIfAborted();
          await account.bind(proc.folder, id, signal);
        }
        return { opened, id, previous, recovered, mcp: scan ? { scan, requestedAt } : undefined };
      } catch (err) {
        if (pendingId) proc.pendingSessions.delete(pendingId);
        signal.throwIfAborted();
        if (err instanceof Retired) throw err;
        err = await upgradeProcDiskFull(proc, err, signal);
        signal.throwIfAborted();
        const ver = verificationChallenge(err);
        if (ver) throw ver;
        const step = resumeStep(attempt, method, err, proc.rpc.gone.reason);
        if (step.step === "fail") throw err;
        if (step.step === "reauthenticate_then_retry") {
          try { await reauthenticate(proc, signal); }
          catch (reauthErr) {
            signal.throwIfAborted();
            if (reauthErr instanceof AuthOfflineError || reauthErr instanceof AccountVerificationRequired || reauthErr instanceof SetupTimeoutError || reauthErr instanceof ProcessExited ||
              proc.rpc.gone.aborted || !(reauthErr instanceof AcpError || reauthErr instanceof AgyError)) throw reauthErr;
            if (reauthErr instanceof SignInRequired) {
              if (AUTH_GRANT_RE.test(reauthErr.detail)) throw reauthErr;
              throw new UnconfirmedSignInRequired(reauthErr);
            }
            if (reauthErr instanceof AcpError && isSignInRequired(reauthErr)) {
              if (AUTH_GRANT_RE.test(acpErrorText(reauthErr))) throw reauthErr;
              throw new UnconfirmedSignInRequired(reauthErr);
            }
            const authSuffix = reauthErr instanceof AgyError && reauthErr.message.startsWith(`${copy.error.authFailed} `)
              ? reauthErr.message.slice(copy.error.authFailed.length + 1) : reauthErr.message;
            throw new UnconfirmedSignInRequired(new SignInRequired(signInDetail(reauthErr) || safeAuthReason(authSuffix) || signInDetail(err)), reauthErr);
          }
        }
        else {
          if (!cur || compact) throw err;
          if (step.step === "fresh_on_new_process") throw new ReplaceProcess(cur, step.next, err);
          proc.updating.delete(cur.id); proc.openingMetrics.delete(cur.id); void forget(run.member, run.key, cur.id);
          cur = undefined; recovered = true;
        }
        attempt = step.next;
      }
    }
  }
  async function awaitWarm(lane: string, signal: AbortSignal) {
    const pending = warm.get(lane);
    if (pending?.close) await withSignal(pending.close, signal);
    return warm.get(lane);
  }
  async function getSlot(proc: Proc, caps: Json, run: Run, delivery: Delivery, cwd: string, meta: WarmConversationMeta,
    signal: AbortSignal, fallback: McpHandler, placement: { params: object }, row?: Saved, retry?: ResumeState, lost?: AbortController, preServe?: PreServe) {
    const lane = laneKey(run.member, run.execKey ?? run.key), period = wakePeriod(delivery);
    const existing = run.place && !run.ephemeral ? await awaitWarm(lane, signal) : undefined;
    if (!period && !foreground(proc) && !(existing?.ctrl.parked && viable(existing, proc, row, cwd, meta, period))) throw new Retired();
    if (existing?.ctrl.parked) {
      if (viable(existing, proc, row, cwd, meta, period)) {
        existing.ctrl.beginAcquire(period);
        if (period) delivery.accepted?.();
        existing.place = run.place; existing.agent = delivery.agent; touchWarm(existing);
        existing.disconnect = () => lost?.abort(new AgyError(copy.error.toolsDisconnected));
        return { slot: existing, fresh: false, resumed: false, recovered: false };
      }
      if (period) return;
      await withSignal(closeSlot(existing, "replaced"), signal);
    }
    if (period) return;
    signal.throwIfAborted();
    if (row && !caps.sessionCapabilities?.resume) throw new AgyError(copy.error.sessionUnavailable);
    let slot: Session | undefined, serverClosed = false, server: Awaited<ReturnType<AgyHost["serve"]>>;
    if (preServe) {
      preServe.bind(undefined, fallback);
      server = await withSignal(preServe.promise, signal);
      preServe.claim();
      serverClosed = preServe.isClosed();
    } else {
      const serve = withRoom(() => host.serve(async message => {
        const req = (message ?? {}) as Json;
        if (req.method === "notifications/cancelled") { slot?.heldCalls.get(req.params?.requestId)?.release(false, true); return; }
        if (req.method !== "tools/call") return trackTool(run.member, (slot?.handler ?? fallback)(message));
        if (slot?.tools) return slot.tools(message);
        if (slot && (slot.ctrl.parked || slot.ctrl.phase === "acquiring") && slot.ctrl.parking?.supportsWake &&
          (typeof req.id === "number" || typeof req.id === "string")) return held(slot, message, req.id);
        return mcpError(req.id, "No active turn");
      }), signal);
      void trackTool(run.member, serve.then(srv => signal.aborted ? srv.close() : undefined)).catch(warning("tools close"));
      server = await withSignal(serve, signal);
      void server.closed.then(() => {
        serverClosed = true;
        if (slot) { slot.serverClosed = true; slot.disconnect?.(); if (slot.ctrl.parked) void closeUnhealthy(slot); }
        else lost?.abort(new AgyError(copy.error.toolsDisconnected));
      });
    }
    try {
      const res = await openNative(proc, caps, { cwd, ...placement.params,
        mcpServers: [{ type: "http", name: "buzz", url: server.url, headers: server.headers }] }, signal, run, row, retry);
      slot = newSlot(proc, caps, run, delivery, cwd, meta, res, server);
      if (preServe) { preServe.bind(slot, fallback); serverClosed = preServe.isClosed(); }
      slot.serverClosed = serverClosed;
      slot.disconnect = () => lost?.abort(new AgyError(copy.error.toolsDisconnected));
      if (serverClosed) slot.disconnect();
      return { slot, fresh: !res.previous, resumed: !!res.previous, recovered: res.recovered };
    } catch (err) {
      await server.close().catch(warning("tools close"));
      if (err instanceof ReplaceProcess && !proc.rpc.connected) await proc.rpc.close().catch(() => undefined);
      throw err;
    }
  }
  async function applySettings(slot: Session, delivery: Delivery, signal: AbortSignal, allowRetiring = false, fresh = false, resumed = false) {
    const releasePerm = slot.proc.rpc.allowWhile(slot.id, signal);
    try {
      const { model, effort } = selected(delivery);
      for (const [cat, explicit] of [["model", model], ["thought_level", effort]] as const) {
        const row = slot.options.find(o => o.category === cat), offered = choices(row?.options);
        const key = cat === "model" ? cat : `${cat}/${optVal(slot, "model") ?? ""}`;
        if (row && slot.defaults[key] === undefined) slot.defaults[key] = row.currentValue;
        const val = explicit || slot.defaults[key];
        if (cat === "model" && !offered.length && (!!row || slot.options.length > 0 || fresh || resumed && !!explicit)) {
          retireProc(slot.proc);
          throw new AgyError(slot.proc.auth.method === AGENT_PLATFORM ? copy.error.catalogUnavailableAgentPlatform : copy.error.catalogUnavailable);
        }
        const avail = offered.some(i => i.id === val);
        const bindModel = cat === "model" && !slot.modelBound && !!val && !!row && avail;
        if (!val || row?.currentValue === val && !bindModel) {
          if (cat === "model" && !!val && row?.currentValue === val) slot.modelBound = true;
          continue;
        }
        const action = settingOutcome(cat, !!explicit, avail);
        if (action === "fail" || action === "set" && !row)
          throw cat === "model" ? new ModelUnavailableError(val) : new AgyError(copy.error.settingNotOffered);
        if (action === "skip" || !row) {
          if (!explicit) { if (typeof row?.currentValue === "string") slot.defaults[key] = row.currentValue; else delete slot.defaults[key]; }
          continue;
        }
        let resp: Json;
        try {
          resp = await setupCall(slot.proc.rpc, "session/set_config_option", { sessionId: slot.id, configId: row.id, value: val }, signal,
            () => foreground(slot.proc) || allowRetiring && slot.proc.phase === "retiring" ? undefined : new Retired());
        } catch (err) {
          if (settingOutcome(cat, !!explicit, avail, err) === "skip") continue;
          if (action === "set" && err instanceof AcpError && err.code === -32602)
            throw cat === "model" ? new ModelUnavailableError(val) : new AgyError(copy.error.settingNotOffered);
          throw err;
        }
        learn(slot, resp.configOptions);
        if (slot.options.find(o => o.id === row.id)?.currentValue !== val) {
          const msg = action === "set" ? copy.error.settingNotOffered : copy.error.settingRejected;
          throw cat === "model" ? new ModelUnavailableError(val, msg) : new AgyError(msg);
        }
        if (cat === "model") slot.modelBound = true;
      }
    } finally {
      releasePerm();
    }
  }
  async function drive(slot: Session, run: Run, ownerSignal: AbortSignal, record: ToolLog, fulfilled: DriveArgs)
    : Promise<{ result: RunResult; ending?: TurnEnd; carry: TurnCarryover; wakes: number; healthy: boolean }> {
    const { delivery, saved: savedRow, fresh, period, compact, lost } = fulfilled, { proc, id, cwd, caps } = slot, { rpc } = proc;
    const signal = anySig(ownerSignal, lost), postStream = !compact && supportsPostPromptStream(proc.version);
    const recent = slot.ctrl.phase === "acquiring" ? slot.ctrl.parking : undefined, fallbackModel = fresh ? optVal(slot, "model") : undefined;
    const model = () => { const v = optVal(slot, "model"); return typeof v === "string" && v ? v : undefined; };
    let driving = true, started = false, active = false, completed = false, sent = false, keepAlive = false, providerConfirmed = false;
    let transport: { error: unknown } | undefined, questionFailure: { error: unknown } | undefined, ending: TurnEnd | undefined;
    let usage: Json | undefined, cost: number | undefined, timer: ReturnType<typeof setTimeout> | undefined, endedModel = "";
    let shown = delivery, firstPrepared: Awaited<ReturnType<typeof promptContent>>["prepared"], cursor = fulfilled.recovered ? undefined : savedRow?.cursor;
    let sequence = 0, release: (() => void) | undefined, question: Promise<unknown> | undefined, previousStep = "";
    let settleVerifiedSteers: ((retired: boolean) => void) | undefined;
    const runningTools = new Set<Promise<unknown>>(), stepTools = new Map<string, ToolSnapshot>();
    type Obs = { abort: AbortController; started: boolean; slash: boolean; output: boolean; tool: boolean; sawBlankMessage: boolean; sawThought: boolean; text: string; usage: boolean; previousCost: number };
    const livePrompts = new Map<number, Obs>(), observations = new Map<number, Obs>(), readingOutcomes = new Set<number>(), deferred = new Map<number, () => void>();
    const turnWirePrompts = new Set<WirePrompt>();
    let resolveDone!: (v: TurnEnd) => void, rejectDone!: (e: unknown) => void;
    const done = new Promise<TurnEnd>((res, rej) => { resolveDone = res; rejectDone = rej; });
    void done.catch(warning("turn"));

    const clearTimer = () => { clearTimeout(timer); timer = undefined; };
    const disableSteer = () => { active = false; run.steer = undefined; };
    const answeredPreviously = () => !!model() && model() === slot.answeredModel;
    const probe = <T>(task: (s: AbortSignal) => Promise<T>, max = HOLD_PROBE_TIMEOUT_MS) => deadline(signal, max, task).catch(() => undefined);
    const runProbe = <T>(task: (s: AbortSignal) => Promise<T>, cb: (v: T | undefined) => void, guard = true, max = HOLD_PROBE_TIMEOUT_MS) => {
      void probe(task, max).then(v => { if (!guard || !signal.aborted && !completed) cb(v); });
    };
    const checkpoint = () => {
      if (!run.place || compact || run.ephemeral) return;
      save(run.member, run.key, {
        id, key: run.key, at: now(), cursor, cwd, identity: proc.identity, defaults: slot.defaults,
        wholeUnderThreadScope: run.whole, ...(slot.answeredModel && { answeredModel: slot.answeredModel }),
        ...(slot.digest && slot.compactions === slot.coveredCompactions && { lastInstructionsDigest: slot.digest }),
        ...(slot.cost !== undefined && slot.cost > 0 && { lastUsdCost: slot.cost }),
      });
    };
    function abortPrompts(reason: unknown) { for (const p of livePrompts.values()) p.abort.abort(reason); livePrompts.clear(); }
    async function probeLog(since: number, readSig: AbortSignal, turnSince = since) {
      if (!host.sessionLog || !/^\w[\w-]{0,63}$/.test(id)) return;
      try { return parseSessionLog(await withSignal(host.sessionLog(`${id} ${since}${turnSince === since ? "" : " " + turnSince}`), readSig) ?? ""); }
      catch { signal.throwIfAborted(); }
    }
    async function withPlannerFinal(row: SessionLog | undefined, since: number, readSig: AbortSignal, allowUnverified: boolean) {
      if (!row || row.max <= since || row.type !== 15 || row.status !== 3) return row;
      if (host.sessionFiles) return { ...row, plannerFinal: await files.plannerFinal(id, row.max, readSig).catch(() => false) };
      return allowUnverified ? { ...row, plannerFinal: row.plannerFinal ?? true } : row;
    }
    async function resolveCompletedPlanner(last: SessionLog | undefined, turnSince: number, readSig: AbortSignal) {
      if (last?.type !== 17) return;
      if (last.completedPlannerResponse !== undefined) return last.completedPlannerResponse;
      if (!host.sessionFiles) return;
      const transcript = await files.transcript(id, readSig).catch(() => undefined);
      return hasTranscriptCompletedPlannerResponse(transcript, turnSince);
    }
    async function pendingReply(readSig: AbortSignal, include: boolean) {
      if (slot.baselineTask) await withSignal(slot.baselineTask, readSig).catch(() => undefined);
      return files.pending(id, cwd, readSig, slot.baseline, include, slot.turnPromptSentAt);
    }
    function failTransport(error: unknown) {
      if (!driving || completed || machine.retiring) return;
      transport = { error };
      if (!rpc.connected || lost?.aborted && !ownerSignal.aborted) run.terminalize = true;
      const exitFailure = error instanceof ProcessExited ? classifyProcessExit(error.code, error.stderr) : undefined;
      const message = exitFailure?.message
        ?? (isWrongArchError(error) ? copy.error.wrongArchitecture
          : isPermissionDeniedError(error) ? copy.error.permissionDenied
          : isMcpInitFailure(error) ? copy.error.mcpServerInitFailed
          : error instanceof AgyError ? error.message : copy.error.processDisconnected);
      machine.onTransportFailed(now(), message);
      if (!completed) { completed = true; disableSteer(); clearTimer(); abortPrompts(error); rejectDone(error); }
    }
    async function drain() {
      const live = AbortSignal.any([signal, rpc.gone]);
      while (runningTools.size) await withSignal(Promise.allSettled([...runningTools]), live);
    }
    function display(data: Json, replay: boolean) {
      if (handleMetaFrame(slot, data)) return;
      const kind = data.sessionUpdate;
      if (!replay && kind === "tool_call" && typeof data.toolCallId === "string" && data.toolCallId) shown?.action?.(data.toolCallId);
      if (shown?.step && !(kind === "agent_message_chunk" && previousStep === WRITING_SIG || kind === "agent_thought_chunk" && previousStep === THINKING_SIG)) {
        const step = stepFromUpdate(data, stepTools), sig = step && stepSignature(step);
        if (step && sig && sig !== previousStep) {
          previousStep = sig;
          if (step.origin !== undefined) shown.step(step.tool, step.target, step.origin);
          else if (step.target !== undefined) shown.step(step.tool, step.target);
          else shown.step(step.tool);
        }
      }
      if (kind === "config_option_update") learn(slot, data.configOptions, fallbackModel);
      const usd = usdCost(data);
      if (usd !== undefined) cost = usd;
      record({ type: "update", data });
    }

    const machine = createTurnMachine({
      now: now(), postPromptStream: postStream, carryover: recent?.carryover,
      wakes: period ? recent?.wakes : 0, hasSwarmProbe: !!host.sessionFiles,
      settleSchedules: !!run.place && !run.ephemeral && !!host.wake && !!caps.sessionCapabilities?.close && postStream,
      canDetachCommands: !!run.place && !run.ephemeral && !!host.wake && !!caps.sessionCapabilities?.close && postStream,
    }, {
      setTimer: ms => {
        if (!driving) return;
        clearTimer();
        const expected = now() + ms, scheduled = setTimeout(() => { if (timer === scheduled) { timer = undefined; machine.onTick(now(), expected); } }, ms);
        timer = scheduled;
      },
      clearTimer,
      hasOpenAgentRequests: children => {
        if (rpc.hasOpenAgentRequests(id)) return true;
        for (const k of children) if (rpc.hasOpenAgentRequests(k)) return true;
        return false;
      },
      hasOpenHooks: () => (proc.openHooks.get(id) ?? 0) > 0,
      hasSiblingSession: () => hasSibling(proc, id),
      probeSilenceLog: (seq, since, turnSince) => runProbe(async s => withPlannerFinal(await probeLog(since, s, turnSince), since, s, true), log => machine.onSilenceLog(seq, now(), log), false, SILENCE_OUTCOME_TIMEOUT_MS),
      probeUnsettledReply: (seq, since, turnSince, inc) => runProbe(async s => {
        if (!host.sessionFiles) return {};
        const after = await probeLog(since, s, turnSince);
        if (!after || after.max <= since || after.type !== 15 || after.status !== 3) return { after };
        if (slot.baselineTask) await withSignal(slot.baselineTask, s).catch(() => undefined);
        const [inboxRes, swarmRes] = await Promise.all([
          files.pendingState(id, cwd, s, slot.baseline, inc, slot.turnPromptSentAt).catch(() => ({ status: "unknown" as const, transcript: undefined })),
          files.swarmProgress(id, s, proc.startedAt).catch(() => ({ status: "unknown" as const })),
        ]);
        const finalState = inboxRes.transcript !== undefined
          ? transcriptPlannerFinalState(inboxRes.transcript, after.max)
          : "not_final";
        if (finalState !== "final") {
          return { after: { ...after, plannerFinal: false }, lagging: finalState === "lagging" && inboxRes.status === "clear" && swarmRes.status === "idle" };
        }
        if (inboxRes.status !== "clear" || swarmRes.status !== "idle") {
          return { after: { ...after, plannerFinal: true }, pendingReply: inboxRes.status !== "clear", swarmActive: swarmRes.status !== "idle" };
        }
        const recheck = await probeLog(since, s, turnSince);
        if (!recheck || recheck.max !== after.max || recheck.type !== 15 || recheck.status !== 3 || after.inode && recheck.inode !== after.inode) {
          return { after: recheck ?? { ...after, plannerFinal: false } };
        }
        const verified = { ...after, plannerFinal: true };
        if (!slot.log || logStepAfter(slot.log, verified)) slot.log = verified;
        return { after: verified, pendingReply: false, swarmActive: false };
      }, res => machine.onUnsettledReplyProbe(seq, now(), res ?? {}), true, HOLD_PROBE_TIMEOUT_MS),
      probeHookContinueBaseline: (seq, ctx) => runProbe(async s => {
        const log = await probeLog(-1, s);
        if (!log) return { status: "failed" as const };
        if (log.type !== 15 || log.status !== 3 || log.max < 0 || !host.sessionFiles) return { status: "resolved" as const, log };
        const transcript = await files.transcript(id, s).catch(() => undefined);
        if (!transcript) return { status: "ambiguous" as const };
        const isFinalPlanner = (row: Json) =>
          row.type === "PLANNER_RESPONSE" && row.status === "DONE" &&
          (row.tool_calls == null || Array.isArray(row.tool_calls) && row.tool_calls.length === 0) &&
          (row.truncated_fields == null || Array.isArray(row.truncated_fields) && !row.truncated_fields.includes("tool_calls"));
        const sameInode = !ctx.preStopInode || !log.inode || ctx.preStopInode === log.inode;
        const preStopMax = sameInode && ctx.preStopMax !== undefined ? ctx.preStopMax : -1;
        const priorFinals: number[] = [];
        let rowAtMax: Json | undefined;
        for (const line of lines(transcript)) {
          const row = decode(line);
          if (!row || !Number.isSafeInteger(row.step_index) || row.step_index <= preStopMax || row.step_index > log.max) continue;
          if (row.step_index === log.max) rowAtMax = row;
          else if (isFinalPlanner(row)) priorFinals.push(row.step_index);
        }
        const byCount = sameInode && ctx.preStopMax !== undefined && priorFinals.length >= ctx.continuationsSinceBaseline;
        if (!rowAtMax) return byCount ? { status: "resolved" as const, log: { ...log, max: priorFinals.at(-1)!, userInputs: undefined } } : { status: "ambiguous" as const };
        if (!isFinalPlanner(rowAtMax)) return { status: "resolved" as const, log };
        const rawCreated = typeof rowAtMax.created_at === "string" ? rowAtMax.created_at : "";
        const createdMs = rawCreated ? Date.parse(rawCreated) : NaN;
        const msPrecision = /\.\d+/.test(rawCreated);
        const stopSec = Math.floor(ctx.hookContinuedAt / 1000) * 1000;
        const definitelyPost = byCount || Number.isFinite(createdMs) && (msPrecision ? createdMs >= ctx.hookContinuedAt : createdMs > stopSec);
        const definitelyPre = !byCount && Number.isFinite(createdMs) && (msPrecision ? createdMs < ctx.hookContinuedAt : createdMs < stopSec);
        if (definitelyPost) {
          const priorFinal = priorFinals.at(-1);
          return { status: "resolved" as const, log: priorFinal !== undefined ? { ...log, max: priorFinal, userInputs: undefined } : { ...log, max: log.max - 1 } };
        }
        if (definitelyPre) return { status: "resolved" as const, log };
        return { status: "ambiguous" as const };
      }, res => machine.onHookContinueBaseline(seq, now(), res ?? { status: "failed" }), false),
      probeHoldLog: (seq, since, turnSince) => {
        const base = machine.holdBaseline;
        runProbe(async s => {
          const log = await probeLog(since, s, turnSince);
          const row = base && logStepAfter(base, log);
          const completedPlanner = row?.type === 17 ? await resolveCompletedPlanner(row, turnSince, s) : undefined;
          return { log, completedPlanner };
        }, res => {
          const log = res?.log;
          if (log) slot.log = log;
          const row = base && logStepAfter(base, log);
          const err = turnFailure("end_turn", row, now(), answeredPreviously(), model(), res?.completedPlanner);
          const reusable = isReusableFailure(err);
          if (reusable) keepAlive = true;
          machine.onHoldLog(seq, now(), log, reusable && err ? { ...err, keepProcess: true } : err);
        });
      },
      probePendingReply: (seq, inc) => runProbe(s => pendingReply(s, inc), v => machine.onReplyProbe(seq, now(), !!v)),
      probeChildren: (seq, children) => runProbe(s => files.childWork(id, children, s, proc.startedAt, now()), v => machine.onChildrenProbe(seq, now(), v?.children, v?.token)),
      seedSwarm: seq => runProbe(s => files.swarmProgress(id, s, proc.startedAt), v => machine.onSwarmSeed(seq, v), false),
      probeSwarm: seq => runProbe(s => files.swarmProgress(id, s, proc.startedAt), v => machine.onSwarmProbe(seq, now(), v ?? { status: "unknown" }), false),
      captureBaseline: inc => { if (run.place && !run.ephemeral) captureBaseline(slot, inc); },
      onAwaitingResume: () => record({ type: "notice", severity: "info", title: copy.activity.retryingAuth }),
      sendContinue: () => {
        const prev = machine.promptSeq;
        void submit([{ type: "text", text: "continue" }], { continuation: prev }).catch(err => {
          machine.onContinuationFailed(machine.promptSeq || prev, now(), rpc.connected && !lost?.aborted);
          if (!completed && machine.promptSeq === prev) failTransport(err);
        });
      },
      sendFollowUp: () => { void submit([{ type: "text", text: copy.followUpPrompt }], { followUp: true }).catch(failTransport); },
      requireRestart: () => retireProc(proc),
      terminalizeTools: (ids, status) => { for (const toolCallId of ids) record({ type: "update", data: { sessionUpdate: "tool_call_update", toolCallId, status } }); },
      reportChildFrame: data => display(data, false),
      sendCancel: () => cancelNative(slot),
      abortPrompt: () => abortPrompts(ownerSignal.reason ?? new AgyError(copy.error.silent)),
      cancelOrCloseRpc: () => { if (hasSibling(proc, id)) cancelNative(slot); else closeRpc(rpc, "release"); },
      retirePrompt: () => { disableSteer(); rpc.disallow(id); abortPrompts(new PromptSkipped(false)); },
      releaseRetired: target => { if (target === "session") { retireProc(proc); cancelNative(slot); } else closeRpc(rpc, "release"); },
      disableSteer,
      drainTools: () => { const doneDrain = () => machine.onToolsDrained(now()); void drain().then(doneDrain, doneDrain); },
      forgetSession: () => { slot.answeredModel = undefined; if (run.place && !run.ephemeral) void forget(run.member, run.key, id); },
      postQuestion: text => {
        if (run.place && run.owner) question = Promise.all([question, withSignal(kit.reply(run.owner.agent, run.place, text, { notifyOwner: true }), ownerSignal)
          .then(() => { run.reply = { ...run.reply, posted: true }; record({ type: "posted", text }); },
            error => { if (!ownerSignal.aborted) questionFailure ??= { error }; })]);
      },
      finish: res => {
        if (completed) return;
        completed = true; ending = res;
        if (res.outcome === "ok" && (res.retired || res.detached)) settleVerifiedSteers?.(!!res.retired);
        if (res.outcome === "stopped") abortPrompts(ownerSignal.aborted ? ownerSignal.reason : cancellation());
        if (transport && res.outcome === "failed") { abortPrompts(transport.error); rejectDone(transport.error); } else resolveDone(res);
      },
    });

    slot.frame = (data, replay) => {
      if (handleMetaFrame(slot, data) || signal.aborted || completed || machine.retiring) return;
      if (!active && slot.ctrl.phase === "acquiring") return parkFrame(slot, data, fallbackModel);
      if (!active && machine.phase !== "draining_failure") { if (data.sessionUpdate === "config_option_update") learn(slot, data.configOptions, fallbackModel); return; }
      if (active) {
        if (slot.baselineTask && !isMetaUpdate(data.sessionUpdate)) invalidateBaseline(slot);
        run.reply = noteFrame(run.reply, data); display(data, replay);
      }
      if (replay) return;
      const out = observations.get(machine.promptSeq), kind = data.sessionUpdate;
      if (out) {
        if (AGENT_TEXT_UPDATES.has(kind) && data.content != null) {
          const isThought = kind === "agent_thought" || kind === "agent_thought_chunk";
          const isMsg = kind === "agent_message" || kind === "agent_message_chunk";
          const hasText = typeof data.content.text === "string" ? !!data.content.text.trim() : data.content.type !== "text";
          out.output ||= hasText;
          if (isThought && hasText) out.sawThought = true;
          if (isMsg && typeof data.content.text === "string") {
            if (data.content.text.length > 0 && !data.content.text.trim()) out.sawBlankMessage = true;
            if (out.text.length < 512) out.text += data.content.text;
          }
        }
        if (isToolUpdateKind(kind)) out.output = out.tool = true;
        if (kind === "plan" || kind === "plan_update") out.output = true;
        if (kind === "usage_update" && (usdCost(data) ?? 0) > out.previousCost) out.usage = true;
        if (out.usage || !out.slash && (out.output || out.tool)) providerConfirmed = true;
      }
      machine.onFrame(now(), data);
    };
    slot.progress = (child, data, closed) => {
      if (!active || completed || machine.retiring || signal.aborted) return;
      if (data && child !== id) machine.onChildFrame(now(), child, data);
      else if (!data && (child === id || machine.isActiveChild(child))) machine.onAgentRequestChanged(now(), !!closed);
    };
    const runTool = (handler: McpHandler) => async (message: unknown, isHeld = false) => {
      const req = (message ?? {}) as Json;
      if (!active || signal.aborted || (run.owner ?? delivery)?.current() === false) return mcpError(req.id, "No active turn");
      const task = trackTool(run.member, handler(message));
      runningTools.add(task); machine.onToolStarted();
      try {
        const res = await task as Json | undefined;
        if (!isHeld) run.reply = noteCall(run.reply, req, res);
        const call = unwrapToolCall({ tool: String(req.params?.name), input: req.params?.arguments });
        const text = (call.input as Json | undefined)?.text;
        if (isMessageTool(call.tool) && res?.result && !res.result.isError && typeof text === "string" && text.trim()) {
          const items = Array.isArray(res.result.content) ? res.result.content : [];
          const msgId = items.map((r: Json) => r?.type === "text" && typeof r.text === "string" ? /\bsent ([0-9a-f]{64})\b/.exec(r.text)?.[1] : undefined).find(Boolean);
          record({ type: "posted", text, ...(msgId && { messageId: msgId }) });
        }
        return res;
      } finally { runningTools.delete(task); machine.onToolSettled(now()); }
    };

    const onStop = () => {
      if (completed) return;
      for (const p of livePrompts.values()) if (!p.started) p.abort.abort(ownerSignal.reason);
      if (started) machine.onStop(now()); else failTransport(ownerSignal.reason);
    };
    const onLost = () => failTransport(lost?.reason ?? new AgyError(copy.error.toolsDisconnected));
    const onGone = () => {
      if (!ownerSignal.aborted && machine.phase !== "ended") failTransport(rpc.gone.reason ?? new AgyError(copy.error.processDisconnected));
      else if (ownerSignal.aborted && started) machine.onTransportFailed(now());
    };
    ownerSignal.addEventListener("abort", onStop, { once: true });
    lost?.addEventListener("abort", onLost, { once: true });
    rpc.gone.addEventListener("abort", onGone, { once: true });

    const endingPrompt = () => completed || machine.retiring || machine.phase === "draining_failure" || machine.phase === "ended";
    function runInOrder(seq: number, fn: () => void) {
      if (endingPrompt()) return;
      if (seq === machine.promptSeq) fn(); else if (machine.hasPriorPrompt(seq)) deferred.set(seq, fn);
    }
    async function writePrompt(content: Json[], hooks: PromptHooks) {
      if (!driving || completed || machine.inactive) return false;
      if (slot.mcpReady) await waitMcp(slot, signal, record);
      const before = hooks.hasBefore ? hooks.before : !compact && host.sessionLog ? await probe(s => probeLog(-1, s)) : undefined;
      signal.throwIfAborted();
      if (!driving || completed || machine.inactive) return false;
      if (hooks.delivery?.current() === false) return "withdrawn" as const;
      const seq = ++sequence, abort = new AbortController();
      let submittedModel = model() ?? "";
      const txt = content.find(r => r.type === "text")?.text, slashCommand = typeof txt === "string" && isSlashCommand(txt);
      const prompt: Obs = { abort, started: false, slash: slashCommand, output: false, tool: false, sawBlankMessage: false, sawThought: false, text: "", usage: false, previousCost: 0 };
      livePrompts.set(seq, prompt);
      const begin = () => {
        submittedModel = model() ?? submittedModel;
        prompt.started = true; prompt.previousCost = slot.cost ?? 0; observations.set(seq, prompt);
        for (const k of observations.keys()) if (k !== machine.promptSeq && k !== seq && !machine.hasPriorPrompt(k)) observations.delete(k);
        if (!deferredStart) clearAssistantText(slot);
        if (!compact && !hooks.human && hooks.continuation === undefined && !hooks.followUp) slot.turnPromptSentAt = now();
        started = active = true;
        machine.onPromptStarted(now(), seq, before, hooks.human);
      };
      const deferredStart = started && hooks.delivery !== undefined;
      if (!deferredStart) begin();
      const cancelAdmission = deferredStart ? scheduleSleepAware(() => abort.abort(new AgyError(copy.error.silent)), PROMPT_SILENCE_MS, now) : undefined;
      const write = { confirmed: false };
      let resolveWritten!: () => void;
      const outgoing = new Promise<void>(r => { resolveWritten = r; });
      const wireEntry: WirePrompt = {};
      slot.wirePrompts.add(wireEntry);
      turnWirePrompts.add(wireEntry);
      const releaseWirePrompt = () => {
        slot.wirePrompts.delete(wireEntry);
        turnWirePrompts.delete(wireEntry);
        if (turnEnded && !disposed && !slot.hasLiveWirePrompt(now()) && !slot.hasOutlivingSteer && !slot.openHooks && proc.phase === "retiring" && warm.get(slot.lane) === slot && slot.ctrl.parked && isQuietSlot(slot)) {
          void closeSlot(slot, "replaced");
        }
      };
      const response = rpc.call("session/prompt", { sessionId: id, prompt: content }, anySig(abort.signal, lost), () => {
        write.confirmed = true; hooks.written?.(() => abort.abort(new PromptSkipped(false)), seq); resolveWritten();
      }, () => {
        cancelAdmission?.();
        if (signal.aborted || completed || machine.inactive) return new PromptSkipped(false);
        if (hooks.delivery?.current() === false) return new PromptSkipped(true);
        if (hooks.canWrite?.() === false) return hooks.human ? new PromptSkipped(false) : new Retired();
        if (deferredStart) begin();
        hooks.delivery?.accepted?.();
      });
      const isCurrent = () => seq === machine.promptSeq && !endingPrompt();
      void response.then(res => {
        releaseWirePrompt();
        livePrompts.delete(seq);
        if (turnEnded) {
          if (!disposed && hasUsage(res?.usage)) {
            try { recordUsage(store, run.member, id, run.place ?? (compact ? usagePlace(run.key) : undefined), submittedModel || endedModel, res.usage, undefined, !fresh, fulfilled.usageWake); }
            catch (err) { warning("usage")(err); }
          }
          if (write.confirmed) hooks.settled?.(res, undefined, false);
          return;
        }
        usage = combineUsage(usage, res.usage);
        if (write.confirmed) hooks.settled?.(res, undefined, isCurrent());
        runInOrder(seq, () => {
          if (ownerSignal.aborted || res.stopReason === "cancelled")
            return machine.onPromptSettled(seq, now(), res.stopReason, { requested: ownerSignal.aborted });
          if (res.stopReason === "error") {
            const raw = typeof res.error?.message === "string" ? res.error.message : "";
            const classified = raw ? classifyErrorText(raw, now(), submittedModel, res.error) : undefined;
            if (classified?.signInRequired) return failTransport(new SignInRequired(classified.detail));
            const keepProcess = !!classified && isReusableFailure(classified);
            if (keepProcess) keepAlive = true;
            return machine.onPromptSettled(seq, now(), "error", classified
              ? { failure: classified, keepProcess }
              : { errorMessage: raw ? providerFailureMessage(raw) : undefined });
          }
          machine.onPromptWireSettled(seq); readingOutcomes.add(seq);
          void (async () => {
            const turnSince = before ? logTurnStart(before, machine.firstBaseline) : -1;
            const after = before ? await probe(s => probeLog(before.max, s, turnSince)) : undefined;
            const last = before && logStepAfter(before, after), holdBaseline = after ?? before;
            const ev = last ?? (before && after && (!before.inode || before.inode === after.inode) ? after : undefined);
            const completedPlanner = last?.type === 17 ? await probe(s => resolveCompletedPlanner(last, turnSince, s)) : undefined;
            let failure = turnFailure(res.stopReason, last, now(), answeredPreviously(), submittedModel, completedPlanner);
            let hasPending = false;
            if (!failure && res.stopReason === "end_turn" &&
              !isCorroboratedLostConnection({ text: prompt.text, sawTool: prompt.tool, after: ev }) &&
              isSilentEmptyTurn({ sawOutput: prompt.output, hasUsage: prompt.usage || hasUsage(res.usage), before, after, slashCommand }) &&
              hooks.human && postStream && host.sessionFiles) {
              hasPending = !!(await probe(s => pendingReply(s, true)));
            }
            runInOrder(seq, () => {
              if (!failure && res.stopReason === "end_turn") {
                if (isCorroboratedLostConnection({ text: prompt.text, sawTool: prompt.tool, after: ev }))
                  failure = { message: copy.error.connectionLost, broken: false, retry: false, connectionLost: true };
                else if (!machine.hookTerminated && !hasPending && isSilentEmptyTurn({ sawOutput: prompt.output, hasUsage: prompt.usage || hasUsage(res.usage), before, after, slashCommand }))
                  failure = { message: copy.error.emptyTurn, broken: false, retry: false };
              }
              if (!failure && (!slashCommand || prompt.usage || hasUsage(res.usage))) providerConfirmed = true;
              if (holdBaseline) slot.log = holdBaseline;
              const blankReply = !failure && res.stopReason === "end_turn" && !slashCommand &&
                (hooks.delivery ?? delivery)?.trigger.type === "mention" &&
                prompt.sawBlankMessage && !prompt.sawThought && !prompt.output && !prompt.tool && !run.reply.posted;
              const keepProcess = isReusableFailure(failure);
              if (keepProcess) keepAlive = true;
              machine.onPromptSettled(seq, now(), res.stopReason, { failure, holdBaseline, keepProcess, blankReply });
            });
          })().catch(failTransport).finally(() => { readingOutcomes.delete(seq); });
        });
      }, err => {
        releaseWirePrompt();
        livePrompts.delete(seq);
        if (turnEnded && !hooks.settled) return;
        if (err instanceof PromptSkipped) { if (write.confirmed) hooks.settled?.(undefined, undefined, !completed && (seq === machine.promptSeq || machine.hasPriorPrompt(seq))); return; }
        if (err instanceof Retired) return;
        if (ownerSignal.aborted) {
          if (write.confirmed) hooks.settled?.({ stopReason: "cancelled" });
          if (seq === machine.promptSeq) machine.onPromptSettled(seq, now(), "cancelled", { requested: true });
          return;
        }
        const blocked = isPromptBlockedError(err);
        if (hooks.human && write.confirmed && blocked) {
          retireProc(proc);
          if (endingPrompt()) { hooks.blocked?.(err); return; }
          const wasCurrent = seq === machine.promptSeq;
          deferred.delete(seq); machine.onPromptBlocked(seq, now());
          const restored = machine.promptSeq, prior = observations.get(restored);
          if (prior && prior !== prompt) {
            prior.output ||= prompt.output; prior.tool ||= prompt.tool; prior.usage ||= prompt.usage;
            prior.sawBlankMessage ||= prompt.sawBlankMessage; prior.sawThought ||= prompt.sawThought;
            prior.text = cut(prior.text + prompt.text, 512);
          }
          observations.delete(seq); hooks.blocked?.(err);
          if (!wasCurrent || endingPrompt()) return;
          if (restored !== seq) {
            const prev = deferred.get(restored);
            if (prev) { deferred.delete(restored); prev(); return; }
            if (livePrompts.get(restored)?.started || readingOutcomes.has(restored) ||
              machine.phase === "holding" || machine.phase === "waiting_steers" || machine.phase === "probing_hold_outcome" || machine.phase === "awaiting_resume") return;
          }
          return failTransport(err);
        }
        const handleError = (finalErr: unknown) => {
          if (ownerSignal.aborted) {
            if (write.confirmed) hooks.settled?.({ stopReason: "cancelled" });
            return;
          }
          if (write.confirmed) hooks.settled?.(undefined, finalErr, isCurrent());
          if (turnEnded) return;
          if (hooks.continuation !== undefined) return machine.onContinuationFailed(seq, now(), rpc.connected && !lost?.aborted);
          runInOrder(seq, () => {
            if (finalErr instanceof AcpError && !blocked && !isSignInRequired(finalErr) && (finalErr.code === ACP_QUOTA_EXCEEDED || finalErr.code === -32602 || finalErr.code === -32603)) {
              if (isMcpInitFailure(finalErr)) {
                keepAlive = true;
                return machine.onPromptSettled(seq, now(), "error", { failure: { message: copy.error.mcpServerInitFailed, broken: false, retry: false, keepProcess: true }, keepProcess: true });
              }
              const rawText = acpErrorText(finalErr);
              const classified = classifyAcpRpcError(finalErr.code, finalErr.data, rawText, now(), submittedModel);
              if (classified?.signInRequired) return failTransport(new SignInRequired(classified.detail));
              if (classified || finalErr.code === -32602) {
                keepAlive = !classified || isReusableFailure(classified);
                const usableClassified = classified && !(finalErr.code === -32602 && /^(?:invalid params|internal error|unknown error)$/i.test(classified.message));
                if (usableClassified) {
                  return machine.onPromptSettled(seq, now(), "error", { failure: classified, keepProcess: keepAlive });
                }
                const detail = rawText ? providerFailureMessage(rawText) : "";
                const fallback = providerFailureMessage(finalErr.message);
                const errorMessage = detail && !/^(?:invalid params|internal error|unknown error)$/i.test(detail)
                  ? detail : fallback || copy.error.acpRejected(finalErr.method, finalErr.code);
                return machine.onPromptSettled(seq, now(), "error", { errorMessage, keepProcess: keepAlive });
              }
            }
            if (blocked) retireProc(proc);
            failTransport(finalErr);
          });
        };
        if (isCrashLogCandidate(err)) return upgradeProcDiskFull(proc, err).then(handleError);
        handleError(err);
      }).catch(failTransport);
      try { await Promise.race([outgoing, response]); }
      catch (err) { if (err instanceof PromptSkipped) return err.withdrawn ? "withdrawn" : false; throw err; }
      finally { cancelAdmission?.(); }
      return write.confirmed;
    }
    let submission = Promise.resolve();
    function submit(content: Json[], hooks: PromptHooks = {}) {
      const next = submission.then(() => writePrompt(content, hooks));
      submission = next.then(() => undefined, () => undefined);
      return next;
    }

    type SteerItem = {
      state: "pending" | "retry" | "accepted" | "accepted_cutoff" | "done";
      next: Delivery; place: HarnessConversation; lane: Lane;
      written: boolean; laneReleased: boolean; scheduled: boolean;
      detached: boolean; verifiedDetached: boolean; countedOutliving: boolean; seq?: number;
      res: SteerRes; abort?: () => void; cancelTimer?: () => void; restore?: () => void;
      result: Promise<RunResult>; resolve: (v: Promise<RunResult> | RunResult) => void;
    };
    const steerItems: SteerItem[] = [];
    let turnEnded = false;
    let outlivingCleanup: "none" | "close" | "cancel" | "released" = "none";
    const hasPendingWritten = () => steerItems.some(i => i.state === "pending" && i.written);
    const syncSteerOutliving = (i: SteerItem) => {
      const live = i.state === "pending" && i.written;
      if (live === i.countedOutliving) return;
      i.countedOutliving = live;
      slot.outlivingSteers = Math.max(0, slot.outlivingSteers + (live ? 1 : -1));
    };
    const clearSteerTimer = (i: SteerItem) => { i.cancelTimer?.(); i.cancelTimer = undefined; };
    const dropSteerRes = (i: SteerItem) => { if (reservations.delete(i.res)) changed(); };
    const finalizeSteer = (i: SteerItem, nextState: "accepted" | "accepted_cutoff" | "done") => {
      i.state = nextState; clearSteerTimer(i); dropSteerRes(i); syncSteerOutliving(i);
    };
    const steerFailureInfo = (resp: Json | undefined, err: unknown) => {
      if (err !== undefined) return failureInfo(err, run.generation);
      const rawErr = typeof resp?.error?.message === "string" ? resp.error.message : "";
      const classified = rawErr ? classifyErrorText(rawErr, undefined, undefined, resp?.error) : undefined;
      if (classified?.verificationRequired) return failureInfo(new AccountVerificationRequired(classified.verificationUrl), run.generation);
      if (classified?.signInRequired) return failureInfo(new SignInRequired(classified.detail), run.generation);
      const message = classified?.message ?? (rawErr ? providerFailureMessage(rawErr) : copy.error.providerTurnFailed);
      const connectionLost = classified?.connectionLost ?? (!hasHttpStatus(rawErr, undefined, resp?.error) && isConnectionLostMessage(rawErr));
      return { message, notify: false, stopped: false, signedOut: false, connectionLost };
    };
    const releaseSteerLane = (i: SteerItem) => {
      if (i.laneReleased) return;
      i.laneReleased = true;
      if (i.lane.previous) void i.lane.previous.then(i.lane.release, i.lane.release); else i.lane.release();
    };
    const releaseAbandonedOutliving = () => {
      if (!turnEnded || outlivingCleanup !== "close" && outlivingCleanup !== "cancel" || disposed || hasPendingWritten()) return Promise.resolve();
      const needsCancel = outlivingCleanup === "cancel";
      outlivingCleanup = "released";
      if (warm.get(slot.lane) === slot && !slot.ctrl.parked) return Promise.resolve();
      retireProc(proc);
      if (needsCancel) cancelNative(slot);
      if (warm.get(slot.lane) === slot && slot.ctrl.parked) {
        if (needsCancel || isQuietSlot(slot)) return closeUnhealthy(slot);
        return Promise.resolve();
      }
      closeIdle(proc);
      return Promise.resolve();
    };
    const flushSteers = () => {
      if (!ending?.detached && hasPendingWritten()) return;
      for (const i of steerItems) {
        if (i.state === "pending") return;
        if (i.state !== "retry" || i.scheduled) continue;
        i.scheduled = true; clearSteerTimer(i); dropSteerRes(i); syncSteerOutliving(i);
        if (!disposed && !ownerSignal.aborted && i.next.current()) {
          const reserved = i.laneReleased ? undefined : i.lane;
          i.laneReleased = true;
          i.resolve(schedule(i.next, run.key, undefined, i.place, undefined, run.key, reserved));
        } else {
          releaseSteerLane(i);
          i.resolve(stopped);
        }
      }
    };
    settleVerifiedSteers = (retired: boolean) => {
      for (const i of steerItems) {
        if (retired) {
          if (i.state !== "pending" || !i.written) continue;
          finalizeSteer(i, "accepted");
          releaseSteerLane(i);
          i.resolve(run.result.then(r => resultFor(run, i.next, r)));
        } else if (i.state === "pending" || i.state === "retry" && !i.scheduled) {
          i.detached = true;
          if (i.state === "pending" && i.written && i.seq === machine.promptSeq) i.verifiedDetached = true;
          releaseSteerLane(i);
        }
      }
      void releaseAbandonedOutliving();
      flushSteers();
    };
    const cancelSteer = (i: SteerItem, abortLiveRpc: boolean) => {
      if (i.state !== "pending" && i.state !== "retry" || i.scheduled) return Promise.resolve();
      if (!i.written) i.restore?.();
      finalizeSteer(i, "done");
      if (abortLiveRpc) {
        if (i.written && turnEnded && !i.detached && (outlivingCleanup === "none" || outlivingCleanup === "close")) outlivingCleanup = "cancel";
        i.abort?.();
      }
      const closing = releaseAbandonedOutliving();
      releaseSteerLane(i);
      i.resolve(stopped);
      return closing;
    };
    const cancelAllSteers = () => { for (const i of steerItems) void cancelSteer(i, turnEnded); };
    const expireSteer = (i: SteerItem) => {
      if (i.state !== "pending") return;
      if (i.detached && i.verifiedDetached) {
        finalizeSteer(i, "accepted_cutoff");
        releaseSteerLane(i);
        flushSteers();
        i.resolve(run.result.then(r => resultFor(run, i.next, r)));
        return;
      }
      finalizeSteer(i, "done");
      if (i.written) {
        if (turnEnded && !i.detached && (outlivingCleanup === "none" || outlivingCleanup === "close")) outlivingCleanup = "cancel";
        i.abort?.();
      }
      void releaseAbandonedOutliving();
      releaseSteerLane(i);
      flushSteers();
      const message = i.detached ? copy.error.detachedSteerSilent : copy.error.silent;
      i.resolve((async () => {
        if (!disposed && i.next.current()) await kit.reply(i.next.agent, i.place, message, { notifyOwner: false });
        return failed(message);
      })());
    };
    ownerSignal.addEventListener("abort", cancelAllSteers, { once: true });

    async function runPromptHook(prompt: string) {
      try {
        const out = await withSignal(host.dispatchHook("UserPromptSubmit", {
          session_id: id, cwd, hook_event_name: "UserPromptSubmit", prompt,
        }, { agent: run.member, session: id }), signal);
        return interpretUserPromptSubmit(out);
      } catch (err) {
        signal.throwIfAborted();
        warning("UserPromptSubmit hook")(err);
        return interpretUserPromptSubmit(undefined);
      }
    }
    let steers = Promise.resolve(), baseCursor = cursor, originalNamed = slot.named;
    const enteredSteers: { delivery: Delivery; place: HarnessConversation; cursor?: string; shown?: Delivery }[] = [];
    const initialShown = shown, initialOwner = run.owner, initialPlace = run.place;
    const hasOpenRequests = () => {
      if (rpc.hasOpenAgentRequests(id)) return true;
      for (const k of machine.activeChildren()) if (rpc.hasOpenAgentRequests(k)) return true;
      return false;
    };
    function installSteer(firstSubmission?: Promise<unknown>) {
      if (!delivery || !run.place || compact || run.folderFallback) return;
      const orig = selected(delivery), cfg = settings(delivery.config), origFolder = assigned(run.member, run.place), topLevel = run.place.topLevel;
      run.steer = (next, nextPlace) => {
        const nextCfg = settings(next.config), curModel = model(), curEffort = optVal(slot, "thought_level");
        const consistent = steerSelectionConsistent(next, nextCfg, orig, {
          period, curModel, curEffort, defaultModel: slot.defaults.model, defaultEffort: slot.defaults[`thought_level/${curModel ?? ""}`],
        });
        if (completed || machine.inactive || !rpc.connected || !foreground(proc) || signal.aborted || hasOpenRequests() ||
          machine.hasOpenQuestion() || !consistent || nextCfg.workspace !== cfg.workspace || nextCfg.scope !== cfg.scope ||
          nextCfg.instructions !== cfg.instructions || next.team !== delivery.team || nextPlace.topLevel !== topLevel ||
          assigned(run.member, nextPlace) !== origFolder) return;
        machine.onSteerQueued(now());
        let resolve!: (v: Promise<RunResult> | RunResult) => void;
        const result = new Promise<RunResult>(r => { resolve = r; });
        let prepared: Awaited<ReturnType<typeof promptContent>>["prepared"];
        const restore = () => { const p = prepared; prepared = undefined; p?.restore(); };
        const res: SteerRes = { member: run.member, key: run.key, at: now(), cancel: () => { void cancelSteer(item, turnEnded); }, flush: flushSteers };
        const item: SteerItem = {
          state: "pending", next, place: nextPlace, lane: reserve(slot.lane),
          written: false, laneReleased: false, scheduled: false,
          detached: false, verifiedDetached: false, countedOutliving: false, res, restore, result, resolve,
        };
        reservations.add(res); steerItems.push(item); changed();
        const markRetry = () => {
          if (item.state !== "pending") return;
          clearSteerTimer(item); item.state = "retry"; syncSteerOutliving(item);
          if (ending?.detached) { item.detached = true; releaseSteerLane(item); }
          if (turnEnded && !item.detached && proc.phase === "retiring" && outlivingCleanup === "none") outlivingCleanup = "close";
          void releaseAbandonedOutliving();
          flushSteers();
        };
        const dropDone = () => {
          if (item.state !== "pending") return;
          finalizeSteer(item, "done"); releaseSteerLane(item); item.resolve(stopped); flushSteers();
        };
        const task = async () => {
          try {
            await firstSubmission; await submission;
            if (item.state !== "pending") return;
            if (ownerSignal.aborted || !next.current()) return dropDone();
            if (turnEnded || completed || lost?.aborted) return markRetry();
            const built = await promptContent(kit, host, next, caps, cwd, signal, host.read && readFile, nextPlace, cursor, undefined, model() ?? selected(next).model);
            prepared = built.prepared;
            if (!built.text || !next.current() || item.state !== "pending" || ownerSignal.aborted) { restore(); return dropDone(); }
            if (turnEnded || completed || !active) { restore(); return markRetry(); }
            const promptHook = await runPromptHook(built.text);
            if (item.state !== "pending" || ownerSignal.aborted || !next.current()) { restore(); return dropDone(); }
            if (turnEnded || completed || !active) { restore(); return markRetry(); }
            if (promptHook.blocked) {
              restore();
              record({ type: "notice", severity: "info", title: copy.activity.promptBlocked, ...(promptHook.reason && { description: promptHook.reason }) });
              finalizeSteer(item, "done"); releaseSteerLane(item); item.resolve({ ok: true }); flushSteers();
              return;
            }
            const sections = parsePromptSections(built.text);
            const opts = advertisedCommands(proc.updating.get(id) ?? slot.commands);
            const text = steerText(defuseSlashCommands(built.text, opts, false));
            const steerBlocks = [{ type: "text", text }, ...(promptHook.additionalContext ? [{ type: "text", text: defuseQuotedSlashCommands(promptHook.additionalContext, opts) }] : []), ...built.blocks];
            const accepted = await submit(steerBlocks, {
              delivery: next, human: true,
              canWrite: () => item.state === "pending" && active && foreground(proc) && !hasOpenRequests() && !machine.hasOpenQuestion(),
              written: (cancel, seq) => {
                item.written = true; item.seq = seq; item.abort = cancel; syncSteerOutliving(item);
                enteredSteers.push({ delivery: next, place: nextPlace, cursor: prepared?.cursor, shown: next.step ? next : undefined });
                cursor = prepared?.cursor; checkpoint();
                run.owner = next; run.place = nextPlace; run.wakeRoot = targetRoot(next, nextPlace); slot.agent = next.agent;
                if (nextPlace.topLevel) slot.named ??= next.named;
                if (next.step) { shown?.superseded?.(); shown = next; previousStep = ""; }
                record({ type: "steer", asked: eventText(next), ...author(next), ...(sections.length && { sections }) });
                next.acknowledged?.({ steering: true });
              },
              blocked: err => {
                if (item.state === "accepted_cutoff") {
                  item.state = "done";
                  if (disposed || ownerSignal.aborted || !next.current()) return;
                  const info = failureInfo(err ?? new AgyError(copy.error.turnFailed), run.generation);
                  if (info.stopped) return;
                  if (info.signedOut) account.noteSignedOutHandoff(run.renewalAtStart);
                  void kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
                  return;
                }
                if (item.state !== "pending") return;
                const idx = enteredSteers.findIndex(r => r.delivery === next);
                if (idx >= 0) enteredSteers.splice(idx, 1);
                const prior = enteredSteers.at(-1);
                restore();
                if (!turnEnded && !completed) {
                  cursor = prior ? prior.cursor : baseCursor; checkpoint();
                  run.owner = prior?.delivery ?? initialOwner; run.place = prior?.place ?? initialPlace;
                  run.wakeRoot = run.owner && run.place ? targetRoot(run.owner, run.place) : undefined;
                  slot.agent = (run.owner ?? delivery).agent;
                  slot.named = originalNamed ?? enteredSteers.find(r => r.place.topLevel && r.delivery.named)?.delivery.named;
                  const restoredShown = [...enteredSteers].reverse().find(r => r.shown)?.shown ?? initialShown;
                  if (shown !== restoredShown) { shown = restoredShown; previousStep = ""; }
                }
                markRetry();
              },
              settled: (resp, err, current) => {
                if (item.state === "accepted_cutoff") {
                  item.state = "done";
                  const definitive = resp?.stopReason === "error" || err instanceof AcpError || isSignInRequired(err) ||
                    isDiskFullError(err) || err instanceof ProcessExited && err.code !== 0 && err.code !== null;
                  if (!definitive || current || disposed || ownerSignal.aborted || !next.current()) return;
                  void (async () => {
                    let finalErr = err !== undefined ? await upgradeProcDiskFull(proc, err) : undefined;
                    if (finalErr !== undefined) finalErr = await upgradeAuthOffline(setupFolder, proc.folder?.folder, finalErr, ownerSignal);
                    if (finalErr !== undefined) finalErr = await resolveUnconfirmedSignIn(finalErr, run.generation, ownerSignal);
                    if (disposed || ownerSignal.aborted || !next.current()) return;
                    const info = steerFailureInfo(resp, finalErr);
                    if (info.stopped) return;
                    if (info.signedOut) account.noteSignedOutHandoff(run.renewalAtStart);
                    await kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
                  })();
                  return;
                }
                if (item.state !== "pending") return;
                if (err === undefined && resp !== undefined && resp.stopReason !== "error" && resp.stopReason !== "cancelled") {
                  finalizeSteer(item, "accepted"); void releaseAbandonedOutliving(); releaseSteerLane(item);
                  item.resolve(run.result.then(r => resultFor(run, next, r))); flushSteers();
                  return;
                }
                finalizeSteer(item, "done"); void releaseAbandonedOutliving(); releaseSteerLane(item);
                if (current) { item.resolve(run.result.then(r => resultFor(run, next, r))); flushSteers(); return; }
                flushSteers();
                if (resp?.stopReason === "cancelled" || err === undefined && resp === undefined) { item.resolve(stopped); return; }
                item.resolve((async () => {
                  let finalErr = err !== undefined ? await upgradeProcDiskFull(proc, err) : undefined;
                  if (finalErr !== undefined) finalErr = await upgradeAuthOffline(setupFolder, proc.folder?.folder, finalErr, ownerSignal);
                  if (finalErr !== undefined) finalErr = await resolveUnconfirmedSignIn(finalErr, run.generation, ownerSignal);
                  if (disposed || ownerSignal.aborted) return stopped;
                  const info = steerFailureInfo(resp, finalErr);
                  if (turnEnded && !disposed && next.current()) await kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
                  return info.stopped ? stopped : failedOut(info.message, info.signedOut, run.renewalAtStart, undefined, info.connectionLost);
                })());
              },
            });
            if (accepted !== true) {
              restore();
              if (accepted === "withdrawn" || ownerSignal.aborted) dropDone(); else markRetry();
            }
          } catch (err) {
            if (!item.written) restore();
            if (item.state !== "pending" || item.written) return;
            if (err instanceof AttachmentError) {
              finalizeSteer(item, "done"); releaseSteerLane(item); flushSteers();
              const { message, notify } = failureInfo(err, run.generation);
              item.resolve(kit.reply(next.agent, nextPlace, message, { notifyOwner: notify }).catch(warning("failure reply")).then(() => failed(message)));
            } else markRetry();
          } finally { machine.onSteerSettled(now()); }
        };
        steers = steers.then(task);
        void steers.catch(failTransport);
        return { result, stop: async () => {
          if (!turnEnded) {
            run.stop.abort();
            void cancelSteer(item, false);
            await Promise.allSettled([run.result, result]);
            return;
          }
          const closing = cancelSteer(item, true);
          flushSteers();
          await Promise.allSettled([result, closing]);
        } };
      };
    }

    try {
      if (compact) slot.compacting = true;
      signal.throwIfAborted(); rpc.gone.throwIfAborted();
      if (delivery?.named && run.place?.topLevel && !run.ephemeral) slot.named = delivery.named;
      originalNamed = slot.named;
      learn(slot, slot.options, fallbackModel);
      const keepAt = now();
      const keepRetiring = !period && !!recent && hasCarryoverRetiringWork(recent.carryover, {
        liveWirePrompt: slot.hasLiveWirePrompt(keepAt, recent.carryover), hasOutlivingSteer: slot.hasOutlivingSteer,
        openHooks: slot.openHooks, frames: recent.frames.length,
      }, keepAt);
      if (!compact) {
        record({ type: "session", id });
        if (fulfilled.recovered) record({ type: "notice", severity: "info", ...copy.error.sessionResetNotice });
        if (delivery && !period) await applySettings(slot, delivery, signal, keepRetiring, !!fresh, !!fulfilled.resumed);
        if (slot.answeredModel && model() !== slot.answeredModel) slot.answeredModel = undefined;
      }
      const finishResult = (value: RunResult, healthy: boolean) => ({ result: value, healthy, ending, carry: machine.carryover(), wakes: machine.wakes });
      const built = delivery && !period ? await promptContent(
        kit, host, delivery, caps, cwd, signal, host.read && readFile, run.place, cursor, fulfilled.standalone, model() ?? selected(delivery).model) : undefined;
      firstPrepared = built?.prepared;
      if (delivery && (!period && !built?.text || !delivery.current())) return finishResult(stopped, false);
      signal.throwIfAborted();
      slot.handler = fulfilled.handler;
      if (fulfilled.handler) slot.tools = runTool(fulfilled.handler);
      slot.hookNotice = (reason, root) => {
        record({ type: "notice", severity: "info", title: copy.activity.hookStopped, ...(reason && { description: reason }) });
        if (root) machine.onHookTerminated();
      };
      slot.hookActivity = closed => { if (!completed && !machine.retiring && !signal.aborted) machine.onHookActivity(now(), closed); };
      slot.hookContinued = async () => {
        if (completed || machine.inactive || signal.aborted) return;
        const freshLog = !compact && host.sessionLog ? await probe(s => probeLog(-1, s), 1500) : undefined;
        if (!completed && !machine.inactive && !signal.aborted) machine.onHookContinued(now(), freshLog);
      };
      for (const reason of slot.pendingHookNotices.splice(0)) slot.hookNotice(reason, false);
      if (slot.hookEffects.get(id)?.terminateReason !== undefined) machine.onHookTerminated();
      if (!compact) release = rpc.allowWhile(id, signal);
      const acquiring = slot.ctrl.phase === "acquiring", handoff = acquiring ? slot.ctrl.activate() : undefined;
      if (acquiring) {
        active = true;
        if (!period && handoff) machine.onSyncCarryover(now(), handoff.carryover);
        for (const item of handoff?.frames ?? []) display(item.frame, false);
        releaseHeld(slot, !!fulfilled.handler);
      }
      if (compact) {
        await deadline(AbortSignal.any([signal, rpc.gone]), 2000, async wait => {
          if (slot.commands === undefined) await withSignal(new Promise<void>(ready => {
            const prev = slot.frame;
            slot.frame = (frame, replay) => { prev?.(frame, replay); if (frame.sessionUpdate === "available_commands_update") { slot.frame = prev; ready(); } };
          }), wait);
          if (!slot.commands?.includes("compact")) throw new AgyError(copy.error.compactUnsupported);
        }, new AgyError(copy.error.compactUnsupported));
        await submit([{ type: "text", text: "/compact" }], { canWrite: () => foreground(proc) });
      } else if (period && delivery) {
        invalidateBaseline(slot); sent = true; installSteer(); delivery.acknowledged?.();
        const before = slot.log ?? (host.sessionLog && await probe(s => probeLog(-1, s))) ?? undefined;
        if (!completed && !machine.inactive) {
          started = active = true;
          machine.onWakeReplayed(now(), handoff?.carryover ?? emptyCarryover(now()), handoff?.wakes ?? 0, before);
        }
      } else if (delivery && built?.text) {
        const { text, blocks: attachments } = built;
        const writing = (async () => {
          const promptHook = await runPromptHook(text);
          if (!driving || completed || machine.inactive || signal.aborted) return false;
          if (!delivery.current()) return "withdrawn" as const;
          if (promptHook.blocked) {
            record({ type: "notice", severity: "info", title: copy.activity.promptBlocked, ...(promptHook.reason && { description: promptHook.reason }) });
            return "blocked" as const;
          }
          if (slot.baselineTask) await withSignal(slot.baselineTask, signal).catch(() => undefined);
          invalidateBaseline(slot);
          const instr = fulfilled.placement?.prompt;
          const [base, digest, , before] = await Promise.all([
            fulfilled.resumed && host.sessionFiles ? probe(s => files.baseline(id, cwd, s)) : undefined,
            instr === undefined ? undefined : instructionDigest(instr),
            slot.mcpReady ? waitMcp(slot, signal, record) : undefined,
            !compact && host.sessionLog ? probe(s => probeLog(-1, s)) : undefined,
          ]);
          if (base) slot.baseline = mergePendingReplyBaseline(slot.baseline, base);
          signal.throwIfAborted();
          if (!driving || completed || machine.inactive) return false;
          const opts = advertisedCommands(proc.updating.get(id) ?? slot.commands);
          const directOwner = delivery.trigger.type === "mention" && isDirectOwnerEvent(delivery.trigger.event, delivery.agent.owner);
          const defusedText = defuseSlashCommands(text, opts, directOwner);
          const include = digest !== undefined && sendInstructions(isSlashCommand(defusedText), slot.compactions !== slot.coveredCompactions, slot.digest, digest);
          const sections = parsePromptSections(text);
          const blocks = [
            { type: "text", text: defusedText },
            ...(include && instr !== undefined ? [{ type: "text", text: defuseQuotedSlashCommands(instr, opts) }] : []),
            ...(promptHook.additionalContext ? [{ type: "text", text: defuseQuotedSlashCommands(promptHook.additionalContext, opts) }] : []),
            ...attachments,
          ];
          return submit(blocks, { delivery, hasBefore: true, before, canWrite: () => foreground(proc) || keepRetiring && proc.phase === "retiring", written: () => {
            run.prompted = true; sent = true; baseCursor = cursor = firstPrepared?.cursor ?? cursor;
            if (include) { slot.digest = digest; slot.coveredCompactions = slot.compactions; }
            checkpoint();
            if (sections.length) record({ type: "prompt", sections });
            delivery.acknowledged?.();
          } });
        })();
        installSteer(writing);
        const written = await writing;
        if (written === "blocked") return finishResult({ ok: true }, !fresh);
        if (written !== true) return finishResult(stopped, false);
      }
      const final = await done;
      await question;
      if (questionFailure) throw questionFailure.error;
      if (final.outcome === "stopped") { retireProc(proc); if (!rpc.connected) run.terminalize = true; await drain().catch(() => undefined); return finishResult(stopped, false); }
      if (final.outcome === "failed") {
        if (final.failure?.signInRequired) throw new SignInRequired(final.failure.detail);
        if (final.failure?.verificationRequired) throw new AccountVerificationRequired(final.failure.verificationUrl);
        if (final.failure?.modelUnavailable) throw new ModelUnavailableError(final.failure.modelUnavailable, final.failure.message);
        if (final.failure?.connectionLost !== undefined) throw new TurnProviderError(final.failure.message, final.failure.connectionLost);
        throw new AgyError(final.failure?.message ?? copy.error.turnFailed);
      }
      if (providerConfirmed && run.generation !== undefined) account.clearVerification(run.generation, run.verificationAtStart);
      if (compact) { slot.compactions++; clearDigest(slot); }
      else if (model()) {
        slot.answeredModel = model();
        if (run.place && sent && !run.ephemeral) patchSaved(slot, r => r.answeredModel !== slot.answeredModel ? { ...r, answeredModel: slot.answeredModel } : undefined);
      }
      await drain(); signal.throwIfAborted();
      if (final.hookTerminated) run.hookTerminated = true;
      return finishResult({ ok: true }, (sent || !!compact) && !final.retired);
    } finally {
      if (compact) slot.compacting = false;
      endedModel = model() ?? "";
      driving = false; turnEnded = true; disableSteer();
      slot.frame = slot.progress = slot.tools = slot.handler = slot.hookNotice = slot.hookActivity = slot.hookContinued = undefined;
      release?.(); clearTimer();
      ownerSignal.removeEventListener("abort", onStop); ownerSignal.removeEventListener("abort", cancelAllSteers);
      rpc.gone.removeEventListener("abort", onGone); lost?.removeEventListener("abort", onLost);
      if (ownerSignal.aborted) {
        cancelAllSteers();
      } else {
        for (const i of steerItems) syncSteerOutliving(i);
        if (hasPendingWritten() && !ending?.detached && proc.phase === "retiring" && outlivingCleanup === "none") outlivingCleanup = "close";
        for (const i of steerItems) if (i.state === "pending" && i.cancelTimer === undefined) i.cancelTimer = scheduleSleepAware(() => expireSteer(i), PROMPT_SILENCE_MS, now);
        flushSteers();
      }
      if (!sent) firstPrepared?.restore();
      if (run.place && !run.ephemeral) saveCost(slot);
      try { recordUsage(store, run.member, id, run.place ?? (compact ? usagePlace(run.key) : undefined), endedModel, usage, cost, !fresh, fulfilled.usageWake); }
      catch (err) { warning("usage")(err); }
      const finalCarry = machine.carryover();
      if (ending?.detached && turnWirePrompts.size) {
        const detachedIds = new Set<string>();
        for (const [toolId, t] of finalCarry.tools) if (t.detached === "awaited") detachedIds.add(toolId);
        if (detachedIds.size) {
          for (const entry of turnWirePrompts) if (slot.wirePrompts.has(entry)) entry.detachedTools = detachedIds;
        }
      }
      const keptParked = !ending?.failure?.signInRequired && (ending?.reportBackground || keepAlive) && parkAfter(slot, true, signal, finalCarry, machine.wakes, run);
      if (keptParked && ending?.outcome === "failed" && hasReleasedRunningCommand(finalCarry, now())) run.keepCommands = true;
    }
  }
  async function execute(delivery: Delivery, run: Run, owner: AbortSignal, record: ToolLog, standalone?: StandaloneTurn["prompt"], usageWake?: string) {
    run.verificationAtStart = account.verificationSeq;
    const cfg = settings(delivery.config), period = wakePeriod(delivery);
    const agent = agentIdentity(delivery.agent);
    if (!agent) throw new AgyError(copy.error.credentialBindFailed);
    let fallbackFolder: { cwd: string; fallback?: true } | undefined;
    if (run.folderFallback && run.place && host.probeDirectory && kit.resolveConversationFolder) {
      const resolved = await withSignal(kit.resolveConversationFolder(delivery, run.place, {
        assigned: assigned(run.member, run.place), workspace: cfg.workspace, probe: host.probeDirectory,
      }), owner);
      if (!resolved) throw new FallbackTurnError("folder-fallback-target-changed");
      if (resolved.folder) {
        fallbackFolder = resolved.folder;
        if (resolved.folder.fallback) {
          run.ephemeral = true;
          run.execKey = `${run.key}/fallback/${crypto.randomUUID()}`;
        }
      }
    }
    const execKey = run.execKey ?? run.key, lane = laneKey(run.member, execKey);
    let retry: ResumeState | undefined, retired = false;
    for (;;) {
      const lost = new AbortController(), signal = AbortSignal.any([owner, lost.signal]);
      let curWarm = run.ephemeral ? undefined : warm.get(lane), proc: Proc | undefined, slot: Session | undefined;
      let preServer: Awaited<ReturnType<AgyHost["serve"]>> | undefined, preServerClaimed = false, preServerAbandoned = false;
      try {
        const hasSavedRow = !!(run.place && !run.ephemeral && !retry);
        const row = hasSavedRow ? await readSaved(run.member, run.key, signal) : undefined;
        if (run.place && !run.ephemeral && !period && curWarm?.ctrl.parked && curWarm.id !== row?.id) {
          await withSignal(closeSlot(curWarm, "replaced"), signal);
          curWarm = warm.get(lane);
        }
        const keepRetiring = !period && !run.ephemeral && !!curWarm?.ctrl.parked && hasRetiringWork(curWarm);
        const launched = await startProcess({ member: run.member, key: execKey, cfg, authSignal: signal, run, agent, replacing: !!retry || retired,
          preferred: curWarm?.proc, waking: curWarm?.ctrl.isCurrentWake(period, true) || keepRetiring,
          cwdOverride: run.ephemeral ? fallbackFolder?.cwd : undefined,
          ...(hasSavedRow && { savedRow: { value: row } }) });
        proc = launched.process; proc.active++;
        const dirTask = fallbackFolder ? Promise.resolve(fallbackFolder.cwd)
          : assigned(run.member, run.place) ? sessionDirectory(run.member, run.key, launched.cwd, signal, run.place)
          : Promise.resolve(launched.cwd);
        const promptTask = dirTask.then(cwd => withSignal(kit.systemPrompt(delivery, {
          scope: cfg.scope, cwd, instructions: cfg.instructions,
          ...(cwd !== launched.cwd && { workspace: launched.cwd }), ...(run.place && { conversation: run.place }),
        }), signal).then(instr => ({ cwd, instr })));
        let preServe: PreServe | undefined;
        if (!period && (run.ephemeral || !curWarm && !warm.get(lane))) {
          let boundSlot: Session | undefined, boundFallback: McpHandler | undefined, preClosed = false;
          const serve = withRoom(() => host.serve(async message => {
            const req = (message ?? {}) as Json;
            if (req.method === "notifications/cancelled") { boundSlot?.heldCalls.get(req.params?.requestId)?.release(false, true); return; }
            if (req.method !== "tools/call") return boundFallback ? trackTool(run.member, (boundSlot?.handler ?? boundFallback)(message)) : mcpError(req.id, "No active turn");
            if (boundSlot?.tools) return boundSlot.tools(message);
            if (boundSlot && (boundSlot.ctrl.parked || boundSlot.ctrl.phase === "acquiring") && boundSlot.ctrl.parking?.supportsWake &&
              (typeof req.id === "number" || typeof req.id === "string")) return held(boundSlot, message, req.id);
            return mcpError(req.id, "No active turn");
          }), signal);
          const promise = serve.then(srv => {
            if (signal.aborted || preServerAbandoned) { void srv.close().catch(warning("tools close")); return srv; }
            preServer = srv;
            void srv.closed.then(() => {
              preClosed = true;
              if (preServerAbandoned) return;
              if (boundSlot) { boundSlot.serverClosed = true; boundSlot.disconnect?.(); if (boundSlot.ctrl.parked) void closeUnhealthy(boundSlot); }
              else lost.abort(new AgyError(copy.error.toolsDisconnected));
            });
            return srv;
          });
          void trackTool(run.member, promise.then(() => undefined, () => undefined));
          preServe = {
            promise,
            claim: () => { preServerClaimed = true; },
            bind: (s, fb) => { boundSlot = s; boundFallback = fb; },
            isClosed: () => preClosed,
          };
        }
        const [caps, { cwd, instr }] = await Promise.all([withSignal(proc.ready, signal), promptTask]);
        const matched = row && row.identity === proc.identity && (!row.cwd || row.cwd === cwd) ? row : undefined;
        const system = [instr, BUZZ_TOOL_PREFIX_LINE, DEFERRED_TOOLS_LINE].filter(Boolean).join("\n\n");
        const meta = { system, instructions: cfg.instructions, scope: cfg.scope, team: delivery.team, topLevel: !!run.place?.topLevel };
        const placement = systemPromptPlacement(caps, system, ["buzz"]);
        const handler = proxyBuzzTools(kit.tools(delivery.agent, run.place, {
          ...(host.read && { read: (path: string) => readFile(path, cwd, signal) }),
          contextTokens: () => slot?.context ?? (matched ? proc?.openingMetrics.get(matched.id)?.context : undefined),
        }));
        const opened = await getSlot(proc, caps, run, delivery, cwd, meta, signal, handler, placement, matched, retry, lost, preServe);
        if (!opened) { delivery.ignored?.(); return stopped; }
        slot = opened.slot;
        if (run.place) { slot.wakeRoot = targetRoot(delivery, run.place) ?? slot.wakeRoot; run.wakeRoot = slot.wakeRoot; }
        const res = await drive(slot, run, owner, record, {
          delivery, handler, saved: matched, fresh: opened.fresh, resumed: opened.resumed, recovered: opened.recovered,
          placement, standalone, period, lost: lost.signal, usageWake,
        });
        if (!slot.ctrl.parked) parkAfter(slot, res.healthy, signal, res.carry, res.wakes, run);
        return res.result;
      } catch (err) {
        if (owner.aborted || disposed || !delivery.current() || run.generation !== account.generation) throw err;
        err = await upgradeProcDiskFull(proc, err, owner);
        if (err instanceof UnconfirmedSignInRequired) {
          const offline = await upgradeAuthOffline(setupFolder, proc?.folder?.folder, err.causeError, owner);
          if (offline instanceof AuthOfflineError) throw offline;
        } else if (isSignInRequired(err)) {
          const offline = await upgradeAuthOffline(setupFolder, proc?.folder?.folder, err, owner);
          if (offline instanceof AuthOfflineError) throw offline;
        }
        if (owner.aborted || disposed || !delivery.current() || run.generation !== account.generation) throw err;
        if (err instanceof ReplaceProcess && !retry && !run.ephemeral) { void forget(run.member, run.key, err.saved.id); retry = err.next; }
        else if (err instanceof Retired && !retired) retired = true;
        else throw err instanceof ReplaceProcess ? err.original : err;
      } finally {
        if (!preServerClaimed) {
          preServerAbandoned = true;
          if (preServer) { const srv = preServer; preServer = undefined; await srv.close().catch(warning("tools close")); }
        }
        if (slot && !slot.ctrl.parked) await closeUnhealthy(slot);
        else if (!slot && !period && !run.ephemeral && curWarm?.ctrl.parked) await closeUnhealthy(curWarm);
        if (proc) { proc.active--; closeIdle(proc); }
      }
    }
  }
  function schedule(delivery: Delivery, key: string, outer?: AbortSignal, conversation?: HarnessConversation,
    standalone?: StandaloneTurn["prompt"], activityKey = key, reserved?: Lane, folderFallback = false) {
    const member = delivery.agent.key, runId = outer ? key : crypto.randomUUID();
    const record: ToolLog = event => activity?.(member, activityKey, event, runId);
    const cfg = settings(delivery.config), whole = cfg.scope === "thread" && conversation?.channel === key;
    const run = enqueue(member, key, outer, { owner: delivery, place: conversation, whole, ...(folderFallback && { folderFallback: true }) }, async (r, signal, previous) => {
      const expired = () => outer?.aborted && signal.reason === outer.reason &&
        (outer.reason?.name === "TimeoutError" || /deadline/i.test(outer.reason?.message ?? ""));
      let began = false;
      try {
        if (previous) await previous;
        if (disposed || !delivery.current()) return stopped;
        signal.throwIfAborted();
        const ownWake = isWake(delivery), slot = ownWake ? warmOf(member, key) : undefined;
        if (ownWake && !slot?.ctrl.isCurrentWake(wakePeriod(delivery))) { delivery.ignored?.(); return stopped; }
        let activeDelivery = delivery;
        if (!ownWake && delivery.route) {
          const picked = await withSignal(delivery.route(), signal);
          if (!picked || disposed || !delivery.current()) return stopped;
          signal.throwIfAborted();
          activeDelivery = applyRoutePick(delivery, picked);
        }
        const newSession = !!conversation && !ownWake && newSessions.delete(laneKey(member, key));
        const wakes = slot?.ctrl.parking?.wakes;
        const asked = ownWake ? wakes === undefined ? copy.activity.backgroundWake : copy.activity.backgroundWakeCount(wakes, PARK_WAKE_LIMIT) : eventText(delivery);
        record({ type: "start", where: conversation?.where ?? copy.activity.standalone, conversation: !!conversation,
          asked, ...author(delivery), ...(newSession && { newSession: true }) });
        began = true;
        const res = await execute(activeDelivery, r, signal, record, standalone, conversation ? undefined : activityKey);
        if (expired()) throw new AgyError(copy.error.turnTimeout);
        const stop = "stopped" in res && !!res.stopped;
        if (!stop && lostReply({ place: !!r.place, trigger: delivery.trigger.type, hookTerminated: r.hookTerminated, ...r.reply })) throw new AgyError(copy.error.replyNotPosted);
        finishRec(record, stop ? "stopped" : "done", undefined, stop && r.terminalize);
        return res;
      } catch (err) {
        if (expired()) { if (began) finishRec(record, "failed", copy.error.turnTimeout, r.terminalize); return failed(copy.error.turnTimeout); }
        if (signal.aborted || disposed) { if (began) finishRec(record, "stopped", undefined, r.terminalize); return stopped; }
        err = await resolveUnconfirmedSignIn(err, r.generation, signal);
        if (signal.aborted || disposed) { if (began) finishRec(record, "stopped", undefined, r.terminalize); return stopped; }
        const effectiveErr = r.folderFallback && !r.prompted &&
          !turnFolderErrorCode(err) && !isSignInRequired(err) && !(err instanceof AuthOfflineError) && !verificationChallenge(err) && !isDiskFullError(err) && !(err instanceof AccountChanged) &&
          !(err instanceof AccountChanging) && !(err instanceof ModelUnavailableError) && !(err instanceof AttachmentError)
          ? new FallbackTurnError("fallback-session-unavailable")
          : err;
        const info = failureInfo(effectiveErr, r.generation);
        if (began) finishRec(record, info.stopped ? "stopped" : "failed", info.stopped ? undefined : info.message, r.terminalize, !info.stopped && r.keepCommands);
        if (r.place) {
          const activeOwner = r.owner ?? delivery;
          const failedModel = usesSavedModel(activeOwner, settings(activeOwner.config).model) ? info.failedModel : undefined;
          try {
            await withSignal(kit.reply(activeOwner.agent, r.place, info.message, {
              notifyOwner: info.notify,
              ...(failedModel && { modelUnavailable: failedModel }),
            }), signal);
          } catch (replyErr) {
            if (signal.aborted || disposed) return stopped;
            if (!info.signedOut && !info.stopped && !info.errorCode) throw replyErr;
            warning("failure reply")(replyErr);
          }
        }
        return info.stopped ? stopped : failedOut(info.message, info.signedOut, r.renewalAtStart, info.errorCode, info.connectionLost);
      }
    }, reserved);
    delivery.interruptible?.(async () => { run.stop.abort(); await run.result; });
    changed();
    return run.result.then(res => resultFor(run, delivery, res));
  }
  async function logout(delivery: Delivery, place: HarnessConversation, owner: boolean) {
    const runId = crypto.randomUUID(), record: ToolLog = e => activity?.(delivery.agent.key, place.key, e, runId);
    record({ type: "start", where: place.where, conversation: true, asked: "/logout", ...author(delivery) });
    const err = !owner ? copy.signIn.logoutNotOwner : account.operation() !== "idle" ? copy.error.signInChanging : await account.signOut();
    const text = err ? copy.error.withSettingsLink(err, signInLink) : copy.signIn.signedOutFromChat;
    if (err) finishRec(record, "failed", text);
    try { await kit.reply(delivery.agent, place, text, { notifyOwner: false }); if (!err) record({ type: "posted", text }); }
    finally { if (!err) finishRec(record, "done"); }
    return err ? failed(text) : { ok: true as const };
  }
  async function compactTurn(run: Run, cfg: Config, row: Saved, signal: AbortSignal, record: ToolLog, agent: AgentIdentity) {
    run.verificationAtStart = account.verificationSeq;
    const stale = await awaitWarm(laneKey(run.member, run.key), signal);
    if (stale?.ctrl.parked) {
      if (stale.id !== row.id) await withSignal(closeSlot(stale, "replaced"), signal);
      else if (stale.ctrl.phase !== "parked_quiet" || hasRetiringWork(stale)) {
        throw new AgyError(copy.error.compactBusy);
      }
    }
    const { process: proc, cwd, caps } = await launch({ member: run.member, key: run.key, cfg, run, agent, authSignal: signal, savedRow: { value: row } });
    proc.active++;
    let slot: Session | undefined;
    try {
      const folder = await sessionDirectory(run.member, run.key, cwd, signal, usagePlace(run.key));
      if (row.identity !== proc.identity || row.cwd && row.cwd !== folder) throw new AgyError(copy.error.sessionUnavailable);
      const prior = await awaitWarm(laneKey(run.member, run.key), signal);
      if (prior?.ctrl.parked) {
        if (viable(prior, proc, row, folder)) {
          if (!viable(prior, proc, row, folder, undefined, undefined, true)) throw new AgyError(copy.error.compactBusy);
          prior.ctrl.beginAcquire(); invalidateBaseline(prior); slot = prior;
        } else await withSignal(closeSlot(prior, "replaced"), signal);
      }
      if (!slot) {
        const res = await openNative(proc, caps, { cwd: folder, mcpServers: [] }, signal, run, row, undefined, true);
        slot = newSlot(proc, caps, run, undefined, folder,
          { system: "", instructions: cfg.instructions, scope: cfg.scope, team: undefined, topLevel: false }, res);
      }
      const res = await drive(slot, run, signal, record, { resumed: true, compact: true });
      parkAfter(slot, res.healthy, signal, res.carry, res.wakes);
      return res.result;
    } catch (err) {
      if (!signal.aborted && !disposed) {
        err = await upgradeProcDiskFull(proc, err, signal);
        if (err instanceof UnconfirmedSignInRequired) {
          const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err.causeError, signal);
          if (offline instanceof AuthOfflineError) throw offline;
        } else if (isSignInRequired(err)) {
          const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err, signal);
          if (offline instanceof AuthOfflineError) throw offline;
        }
      }
      if (isMissingSessionError(err)) { void forget(run.member, run.key, row.id); throw new AgyError(copy.error.sessionUnavailable); }
      throw err;
    } finally {
      if (slot && !slot.ctrl.parked) await closeUnhealthy(slot);
      proc.active--; closeIdle(proc);
    }
  }
  async function retire(member: string) {
    cancelReservations(member);
    conversationCache.delete(member);
    const active = findRuns(member);
    for (const r of active) r.stop.abort();
    const settled = await Promise.allSettled([
      ...[...processes].filter(p => p.member === member).map(p => p.rpc.close()),
      ...active.map(r => r.result),
      ...[...warm.values()].filter(s => s.member === member).map(s => closeSlot(s, "disposed")),
    ]);
    await Promise.allSettled(tools.get(member) ?? []);
    changed();
    for (const v of settled) if (v.status === "rejected") throw v.reason;
  }

  async function evictIdleProcess(): Promise<boolean> {
    if (disposed) return false;
    const isProcIdle = (p: Proc) =>
      p.rpc.connected && (p.phase === "ready" || p.phase === "retiring") && p.openHooks.size === 0 && !isProcessInUse(p, runs, reservations);
    const waitClose = (task: Promise<unknown>) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      return Promise.race([
        task.catch(() => undefined),
        new Promise<void>(resolve => { timer = setTimeout(resolve, 5000); }),
      ]).finally(() => clearTimeout(timer));
    };
    let emptyProc: Proc | undefined;
    for (const p of processes) {
      if (!isProcIdle(p) || p.sessions.size !== 0 || p.pendingSessions.size !== 0) continue;
      let hasWarm = false;
      for (const s of warm.values()) if (s.proc === p && s.ctrl.phase !== "closed") { hasWarm = true; break; }
      if (!hasWarm && (!emptyProc || p.startedAt < emptyProc.startedAt)) emptyProc = p;
    }
    if (emptyProc) {
      retireProc(emptyProc);
      await waitClose(emptyProc.rpc.close());
      return !emptyProc.rpc.connected || emptyProc.rpc.childExited;
    }
    const warmSlots = warm.size ? [...warm.values()] : [];
    const room = selectRoom(warmSlots, s => {
      if (!isProcIdle(s.proc) || s.proc.pendingSessions.size !== 0) return false;
      for (const o of s.proc.sessions.values()) if (o !== s && o.ctrl.phase !== "closed") return false;
      for (const o of warmSlots) if (o !== s && o.proc === s.proc && o.ctrl.phase !== "closed") return false;
      return true;
    });
    if (!room) return false;
    retireProc(room.proc);
    await waitClose(closeSlot(room, "evicted").then(() => room.proc.rpc.close()));
    return !room.proc.rpc.connected || room.proc.rpc.childExited;
  }

  function onBinaryUpdated() {
    if (disposed) return;
    for (const proc of [...processes]) {
      if (!foreground(proc) || !proc.rpc.connected) continue;
      let busy = isProcessInUse(proc, runs, reservations);
      const parkedSlots: Session[] = [];
      for (const s of warm.values()) {
        if (s.proc !== proc || s.ctrl.phase === "closed") continue;
        if (!busy && s.ctrl.phase !== "closing" && !isQuietSlot(s)) busy = true;
        if (s.ctrl.parked) parkedSlots.push(s);
      }
      proc.phase = "retiring";
      if (!busy) { for (const s of parkedSlots) void closeSlot(s, "replaced"); closeIdle(proc); }
    }
  }

  const unwatch = account.subscribe(() => {
    for (const p of processes) if (p.generation !== account.generation) {
      closeRpc(p.rpc, "account close", new AccountChanged(account.lastChange === "lost"));
      evict(p, "replaced");
    }
    changed();
  });
  try { trimUsage(store); } catch (err) { warning("usage")(err); }

  const sync: RuntimeContract["sync"] = agents => {
    const old = new Map(members); members.clear();
    for (const a of agents) members.set(a.key, settings(a.config));
    for (const [m, prev] of old) if (members.get(m)?.workspace !== prev.workspace) void retire(m).catch(warning("retire"));
  };
  const usage: RuntimeContract["usage"] = async (member, { since, signal }) => {
    signal.throwIfAborted();
    await withSignal(flushUsage(store), signal);
    const prefix = STORAGE_KEYS.memberPrefix(member, "usage");
    for (const k of store.keys(prefix)) store.get(k);
    return Object.values(await withSignal(store.scan(prefix), signal))
      .flatMap(raw => { const v = parseJson<SessionUsage>(raw); return v && v.lastAt >= since ? [v] : []; });
  };
  const sessionState: RuntimeContract["sessionState"] = (member, place) => {
    const key = placeKey(member, place), run = findRuns(member, key)[0];
    if (run) return run.compact ? "compacting" : "active";
    if (hasRes(member, key)) return "active";
    return saved(member, key) ? "idle" : "unavailable";
  };
  const session: RuntimeContract["session"] = async (member, place, action, agent) => {
    const key = placeKey(member, place);
    if (action === "compact") {
      const cfg = members.get(member), row = await readSaved(member, key);
      if (!cfg || !row) throw new AgyError(copy.error.sessionUnavailable);
      if (hasRun(member, key) || hasRes(member, key)) throw new AgyError(copy.error.compactBusy);
      const bound = agentIdentity(agent);
      if (!bound) throw new AgyError(copy.error.credentialBindFailed);
      const id = crypto.randomUUID(), record: ToolLog = e => activity?.(member, key, e, id);
      const { result } = enqueue(member, key, undefined, { compact: true, whole: !!row.wholeUnderThreadScope }, async (r, signal, previous) => {
        try {
          if (previous) await previous;
          record({ type: "start", conversation: true, asked: "/compact" });
          let res: RunResult;
          try { res = await compactTurn(r, cfg, row, signal, record, bound); }
          catch (err) {
            if (!(err instanceof Retired) || signal.aborted || disposed || r.generation !== account.generation) throw err;
            res = await compactTurn(r, cfg, row, signal, record, bound);
          }
          finishRec(record, "stopped" in res ? "stopped" : "done");
          return res;
        } catch (err) {
          if (signal.aborted) { finishRec(record, "stopped"); return stopped; }
          err = await resolveUnconfirmedSignIn(err, r.generation, signal);
          if (signal.aborted) { finishRec(record, "stopped"); return stopped; }
          const info = failureInfo(err, r.generation);
          finishRec(record, "failed", info.message);
          return failed(info.message, info.signedOut, info.errorCode, info.connectionLost);
        }
      });
      changed();
      const outcome = await result;
      if ("stopped" in outcome) throw new AgyError(copy.error.compactInterrupted);
      if (!outcome.ok) throw new AgyError(outcome.error);
      return;
    }
    cancelReservations(member, key);
    const active = findRuns(member, key);
    for (const r of active) r.stop.abort();
    await Promise.allSettled(active.map(r => r.result));
    const slot = warmOf(member, key);
    if (slot) await closeSlot(slot, "replaced");
    if (action === "new") {
      if (!await forget(member, key)) throw new AgyError(copy.error.sessionResetFailed);
      newSessions.add(laneKey(member, key));
    }
    changed();
  };

  const deliverResult = (p: Promise<RunResult>): Promise<RunResult> => p.then(res => {
    const r0 = !res.ok && res.signedOut ? signedOutRenewal.get(res) : undefined;
    if (r0 !== undefined) account.noteSignedOutHandoff(r0);
    return res;
  });

  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    offered: () => account.offered(),
    readFile, readChildSteps: files.readChildSteps, readSwarmSteps: files.readSwarmSteps,
    run: async (delivery: Delivery) => {
      const { agent, trigger } = delivery, cfg = settings(delivery.config), conv = await kit.conversation(delivery, cfg.scope);
      if (!conv) { delivery.ignored?.(); return; }
      delivery.signal.throwIfAborted();
      const { key } = conv;
      if (isWake(delivery)) {
        if (!host.wake || !warmOf(agent.key, key)?.ctrl.isCurrentWake(wakePeriod(delivery))) { delivery.ignored?.(); return; }
        return delivery.workingUntil(deliverResult(schedule(delivery, key, undefined, conv)));
      }
      const cmd = logoutCommand(trigger, agent, trigger.type === "mention" && trigger.event.tags.some(p => p[0] === "imeta"));
      if (cmd !== "none") return delivery.workingUntil(logout(delivery, conv, cmd === "owner"));
      const folderFallback = !!(host.probeDirectory && kit.resolveConversationFolder &&
        await withSignal(kit.resolveConversationFolder(delivery, conv, {
          assigned: undefined, workspace: cfg.workspace, probe: host.probeDirectory,
        }), delivery.signal));
      const matching = findRuns(agent.key, key), steer = !folderFallback && matching.length === 1 ? matching[0]?.steer?.(delivery, conv) : undefined;
      if (steer) { delivery.interruptible?.(steer.stop); delivery.workingUntil(deliverResult(steer.result)); }
      else delivery.workingUntil(deliverResult(schedule(delivery, key, undefined, conv, undefined, key, undefined, folderFallback)));
    },
    runOnce: (turn: StandaloneTurn) => schedule(turn.delivery, `${turn.key}/${crypto.randomUUID()}`, turn.signal, undefined, turn.prompt, turn.key),
    sync, usage, sessionState, session, retire, onBinaryUpdated, evictIdleProcess,
    conversations: (member: string) => {
      const rev = store.revision?.();
      if (rev !== undefined) {
        const cached = conversationCache.get(member);
        if (cached && cached.rev === rev) return cached.value;
      }
      const list = Object.freeze(records<Saved>(store, STORAGE_KEYS.memberPrefix(member, "session")).map(({ key, at }) => ({ key, at })).sort((a, b) => b.at - a.at));
      if (rev !== undefined) conversationCache.set(member, { rev, value: list });
      return list;
    },
    sessions: (member: string) => {
      const rows = new Map<string, { key: string; at: number; busy: boolean }>();
      for (const s of warm.values()) if (s.member === member && s.ctrl.parked && s.ctrl.parking)
        rows.set(s.key, { key: s.key, at: Math.max(s.ctrl.parking.at, s.ctrl.parking.carryover.last), busy: false });
      for (const r of reservations) if (r.member === member) rows.set(r.key, { key: r.key, at: Math.max(r.at, rows.get(r.key)?.at ?? 0), busy: true });
      for (const r of runs) if (r.member === member && (r.place || r.compact)) rows.set(r.key, { key: r.key, at: r.started, busy: true });
      return [...rows.values()];
    },
    dispose: () => {
      if (!disposed) {
        disposed = true; unwatch(); newSessions.clear(); cancelReservations();
        const prevBridge = hookBridge;
        hookBridge = { phase: "closed" };
        bridgeAbort.abort(cancellation());
        if (prevBridge.phase === "open") void prevBridge.server.close().catch(warning("hooks close"));
        else if (prevBridge.phase === "opening") void prevBridge.opening.then(s => s?.close()).catch(warning("hooks close"));
        hookProcs.clear();
        for (const r of runs) r.stop.abort();
        for (const s of warm.values()) { teardownSlot(s); s.ctrl.markClosed(); void s.server?.close().catch(warning("tools close")); }
        warm.clear(); listeners.clear(); savedCache.clear(); savedRevs.clear(); savedStoreRev.clear(); conversationCache.clear();
      }
      for (const p of processes) closeRpc(p.rpc);
    },
  } satisfies RuntimeContract & { onBinaryUpdated(): void; evictIdleProcess(): Promise<boolean> };
}

export type Runtime = ReturnType<typeof createRuntime>;
export const Runtime = function Runtime(this: object, host: AgyHost, account: Account, kit: HarnessKit,
  store: Store, activity?: Activity["record"], signInLink = "") {
  return Object.setPrototypeOf(createRuntime(host, account, kit, store, activity, signInLink), Object.getPrototypeOf(this));
} as unknown as new (host: AgyHost, account: Account, kit: HarnessKit, store: Store, activity?: Activity["record"], signInLink?: string) => Runtime;

export { Runtime as AgyRuntime };
