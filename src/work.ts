import { decode, isNativeId, lastLine, lines, PROBE_CHILD_CAP, SWARM_MAX_MEMBERS, type SessionFiles } from "./state";
import { fields, isSubagentTool } from "./tools";
import type { Json } from "./host";

type Messages = ReadonlyMap<string, string>;
type Counts = ReadonlyMap<string, number>;
type Inbox = ReadonlyMap<string, Messages | undefined>;
type ParsedMsgEntry = readonly [name: string, row: Json | undefined];
type ChildReport = { readonly time: number; readonly idle: boolean };
type UndatedReport = { readonly name: string; readonly idle: boolean };
type ParsedMsgCache = {
  readonly rawKeys: readonly string[];
  readonly rawVals: readonly string[];
  readonly entries: readonly ParsedMsgEntry[];
  readonly hasRead: boolean;
  readonly receipts: Json | undefined;
  readonly unreadable: boolean;
  readonly allReportsValid: boolean;
  readonly stopTime: number;
  readonly reportsBySender: ReadonlyMap<string, ChildReport>;
  readonly undatedReportsBySender: ReadonlyMap<string, readonly UndatedReport[]> | undefined;
};
const NON_TOOL_RESULT_STEP_TYPES = new Set(["PLANNER_RESPONSE", "SYSTEM_MESSAGE", "USER_INPUT", "CHECKPOINT", "ERROR_MESSAGE"]);
export const RESUME_GRACE_MS = 120_000;
const high = "MESSAGE_PRIORITY_HIGH", low = "MESSAGE_PRIORITY_LOW", skew = 5000;
const notice = "[Notice] All your subagents and background tasks have been stopped";
const EMPTY_MESSAGES: Messages = new Map();
const SUBAGENT_ERR_RE = /^The subagent [^\r\n]+? with id "([A-Za-z0-9-]{1,64})" encountered an error and has either stopped or failed to start execution:/;
const SUBAGENT_IDLE_RE = /^Subagent ([A-Za-z0-9-]{1,64}) has gone idle\./;
const STOP_MSG_RE = /^\[Message\](?:[^\S\r\n]+(?!content=)\S+)*[^\S\r\n]+sender=system(?:[^\S\r\n]+(?!content=)\S+)*[^\S\r\n]+content=(\[Notice\][^\r\n]*)/;
const SYS_MSG_BLOCK_RE = /<SYSTEM_MESSAGE>[^\S\r\n]*\r?\n([\s\S]*?)(?:<\/SYSTEM_MESSAGE>|$)/g;
const TASK_DESC_RE = /^Task Description:\s*(.+)$/m;
const MS_PREC_RE = /\.\d+/;
const text = (v: unknown) => typeof v === "string" ? v : "";
const optStr = (v: unknown) => v === undefined || typeof v === "string";
const date = (raw: unknown, fb: number) => { const ms = Date.parse(text(raw)); return Number.isFinite(ms) ? ms : fb; };
const receipts = (raw?: string) => { const v = decode(raw); return v && Object.values(v).every(i => typeof i === "boolean") ? v : undefined; };
const stopNotice = (r: Json) => r.sender === "system" && fields(r.sourceMetadata)?.conversationId === undefined
  && text(r.content).startsWith("[Notice]") && text(r.content).includes(notice);
function reportId(v: Json) {
  if (v.sender !== "system") return typeof v.sender === "string" ? v.sender : undefined;
  const id = fields(v.sourceMetadata)?.conversationId;
  if (typeof id === "string" && id) return id;
  const body = text(v.content);
  const hit = SUBAGENT_ERR_RE.exec(body)?.[1] ?? SUBAGENT_IDLE_RE.exec(body)?.[1];
  if (hit && isNativeId(hit)) return hit;
}
function validReport(r: Json) {
  if (typeof r.sender !== "string" || !optStr(r.content)) return false;
  if (r.sourceMetadata === undefined) return true;
  const src = fields(r.sourceMetadata);
  if (!src || !optStr(src.conversationId)) return false;
  if (src.tool === undefined) return true;
  const tool = fields(src.tool), call = fields(tool?.toolCall);
  return !!tool && optStr(tool.conversationId) &&
    (tool.toolCall === undefined || !!call && typeof call.id === "string" && typeof call.name === "string" && optStr(call.argumentsJson));
}
function mergeReport(prev: ChildReport | undefined, time: number, idle: boolean): ChildReport {
  if (!prev || time > prev.time || time === prev.time && idle && !prev.idle) return { time, idle };
  return prev;
}
export function classifyParentMessage(raw: string) {
  const row = decode(raw);
  if (!row) return { unreadable: true as const, validReport: false };
  const isValidReport = validReport(row);
  const stop = stopNotice(row) ? date(row.timestamp, -Infinity) : -Infinity;
  const rid = reportId(row);
  const reportTime = rid !== undefined ? date(row.timestamp, NaN) : NaN;
  return {
    unreadable: false as const,
    validReport: isValidReport,
    stopTime: Number.isFinite(stop) ? stop : undefined,
    reportId: rid,
    reportTime: Number.isFinite(reportTime) ? reportTime : undefined,
    reportIdle: row.sender === "system",
    sender: typeof row.sender === "string" && row.sender ? row.sender : undefined,
  };
}
const msgCache = new WeakMap<Messages, ParsedMsgCache>();
function parsedMessages(m: Messages) {
  const hit = msgCache.get(m);
  if (hit && hit.rawKeys.length === m.size) {
    let i = 0, same = true;
    for (const [k, v] of m) {
      if (k !== hit.rawKeys[i] || v !== hit.rawVals[i]) { same = false; break; }
      i++;
    }
    if (same) return hit;
  }
  const rawKeys: string[] = [], rawVals: string[] = [], parsed: ParsedMsgEntry[] = [];
  const reportsBySender = new Map<string, ChildReport>();
  let undatedReportsBySender: Map<string, UndatedReport[]> | undefined;
  let hasRead = false, readReceipts: Json | undefined, unreadable = false, allReportsValid = true, stopTime = -Infinity;
  for (const [k, raw] of m) {
    rawKeys.push(k); rawVals.push(raw);
    if (k === "read") { hasRead = true; readReceipts = receipts(raw); continue; }
    const row = decode(raw);
    parsed.push([k, row]);
    if (!row) { unreadable = true; allReportsValid = false; continue; }
    if (stopNotice(row)) stopTime = Math.max(stopTime, date(row.timestamp, -Infinity));
    if (allReportsValid && !validReport(row)) allReportsValid = false;
    const rid = reportId(row);
    if (rid !== undefined) {
      const idle = row.sender === "system", ts = date(row.timestamp, NaN);
      if (Number.isFinite(ts)) reportsBySender.set(rid, mergeReport(reportsBySender.get(rid), ts, idle));
      else {
        undatedReportsBySender ??= new Map();
        const list = undatedReportsBySender.get(rid);
        const item = { name: k, idle };
        if (list) list.push(item); else undatedReportsBySender.set(rid, [item]);
      }
    }
  }
  const built: ParsedMsgCache = {
    rawKeys, rawVals, entries: parsed, hasRead, receipts: readReceipts,
    unreadable, allReportsValid, stopTime, reportsBySender, undatedReportsBySender,
  };
  msgCache.set(m, built);
  return built;
}
export const omittedMessagesRead = (names: readonly string[], raw?: string) => { const r = receipts(raw); return names.every(n => r?.[n] === true); };
export const unreadMessageFiles = (files: SessionFiles["messages"], raw?: string) => { const r = receipts(raw); return files.filter(f => f.name !== "read" && r?.[f.name] !== true); };
export function inboxUnreadWake(inbox: Messages) {
  const c = parsedMessages(inbox);
  if (!c.hasRead || !c.receipts) return;
  const read = c.receipts;
  let unreadable = false;
  for (const [name, row] of c.entries) {
    if (read[name] === true) continue;
    if (!row) { unreadable = true; continue; }
    if (typeof row.id === "string" && read[row.id] === true) continue;
    if (row.priority === high) return true;
  }
  return unreadable ? undefined : false;
}
function latest(m: Messages, match: (msg: Json) => boolean) {
  let t = -Infinity;
  for (const [, v] of parsedMessages(m).entries) if (v && match(v)) t = Math.max(t, date(v.timestamp, -Infinity));
  return t;
}
export function latestTranscriptStepMs(transcript: string) {
  const last = lastLine(transcript);
  if (!last) return -Infinity;
  const lastMs = date(decode(last)?.created_at, -Infinity);
  if (!Number.isFinite(lastMs)) return -Infinity;
  let t = lastMs, start = 0;
  while (start < transcript.length) {
    const nl = transcript.indexOf("\n", start), end = nl < 0 ? transcript.length : nl;
    const line = transcript.slice(start, end).trim();
    if (line) t = Math.max(t, date(decode(line)?.created_at, -Infinity));
    if (nl < 0) break;
    start = nl + 1;
  }
  return t;
}
export type PendingReplyBaseline = { ignoredMessageIds: ReadonlySet<string>; ignoredTranscriptStep?: number };
function unread(m: Messages, missing = false, since?: number, ignored?: ReadonlySet<string>) {
  const ids = new Set<string>();
  if (missing) return ids;
  const c = parsedMessages(m), read = c.hasRead ? c.receipts : {};
  if (!read) return ids;
  const skip = (id: string) => read[id] === true || ignored?.has(id);
  for (const [name, row] of c.entries) {
    if (!row || row.priority !== high || skip(name)) continue;
    const id = typeof row.id === "string" ? row.id : undefined;
    if (id !== undefined && skip(id) || since !== undefined && date(row.timestamp, Infinity) < since - skew) continue;
    ids.add(name);
    if (id !== undefined) ids.add(id);
  }
  return ids;
}
function isWakingSystemStep(step: Json) {
  const body = text(step.content);
  return !transcriptStop(body) && (body.includes("priority=" + high) || !body.includes("priority=" + low));
}
function lastPending(transcript: string, user: boolean) {
  let end = transcript.length, compacted = false;
  while (end > 0) {
    const nl = transcript.lastIndexOf("\n", end - 1);
    const line = transcript.slice(nl + 1, end).trim();
    end = nl;
    if (!line) continue;
    const step = decode(line);
    if (!step) return;
    if (step.type === "CHECKPOINT") { compacted = true; continue; }
    if (compacted && typeof step.type === "string" && !NON_TOOL_RESULT_STEP_TYPES.has(step.type)) {
      const st = String(step.status ?? "").trim().toUpperCase();
      if (st === "DONE" || st === "ERROR" || ACTIVE_STEPS.has(st)) return { step, compacted: true };
      return;
    }
    const body = text(step.content);
    if (user && step.type === "USER_INPUT" || step.type === "SYSTEM_MESSAGE" && (body.includes("priority=" + high) || !body.includes("priority=" + low))) {
      return { step, compacted: false };
    }
    return;
  }
}
export function capturePendingReplyBaseline(m: Messages, transcript: string, missing = false, includeUser = false): PendingReplyBaseline {
  const step = lastPending(transcript, includeUser)?.step.step_index;
  return { ignoredMessageIds: unread(m, missing), ...(Number.isSafeInteger(step) && { ignoredTranscriptStep: step }) };
}
export function mergePendingReplyBaseline(a?: PendingReplyBaseline, b?: PendingReplyBaseline): PendingReplyBaseline {
  const step = Math.max(a?.ignoredTranscriptStep ?? -Infinity, b?.ignoredTranscriptStep ?? -Infinity);
  return { ignoredMessageIds: new Set([...(a?.ignoredMessageIds ?? []), ...(b?.ignoredMessageIds ?? [])]), ...(step !== -Infinity && { ignoredTranscriptStep: step }) };
}
export function pendingReply(m: Messages, transcript: string, since?: number, missing = false, base?: PendingReplyBaseline, includeUser = false) {
  if (unread(m, missing, since, base?.ignoredMessageIds).size) return true;
  const hit = lastPending(transcript, includeUser);
  if (!hit || base?.ignoredTranscriptStep !== undefined && Number.isSafeInteger(hit.step.step_index) && hit.step.step_index <= base.ignoredTranscriptStep) return false;
  return true;
}

const validChild = (id: string, v?: Json) => !!v && (v.conversationId === undefined || v.conversationId === id);
const terminal = (v: Json) => v.state === "SUBAGENT_STATE_DONE" || v.state === "SUBAGENT_STATE_KILLED";
export function aliveChildren(children: Messages) {
  const alive: string[] = [];
  for (const [id, raw] of children) { const v = decode(raw); if (isNativeId(id) && validChild(id, v) && !terminal(v!)) alive.push(id); }
  return alive;
}
function lastReport(m: Messages, id: string, mtimes?: Counts) {
  const c = parsedMessages(m);
  let best = c.reportsBySender.get(id);
  const undated = c.undatedReportsBySender?.get(id);
  if (undated) for (const { name, idle } of undated) {
    const fb = mtimes?.get(name);
    best = mergeReport(best, Number.isFinite(fb) ? fb! : Infinity, idle);
  }
  return best;
}
function lastChildTurnStep(transcript: string) {
  let end = transcript.length;
  while (end > 0) {
    const nl = transcript.lastIndexOf("\n", end - 1);
    const line = transcript.slice(nl + 1, end).trim();
    end = nl;
    if (!line) continue;
    const step = decode(line);
    if (!step) return;
    if (step.type === "CHECKPOINT") continue;
    if (step.type === "SYSTEM_MESSAGE" && !isWakingSystemStep(step)) continue;
    return step;
  }
}
function endsChildTurn(step: Json) {
  const st = String(step.status ?? "").trim().toUpperCase();
  if (st === "CANCELED" || st === "CANCELLED" || step.type === "ERROR_MESSAGE") return true;
  if (step.type !== "PLANNER_RESPONSE" || isActiveStep(step)) return false;
  if (st === "ERROR") return true;
  if (!Array.isArray(step.tool_calls) || !step.tool_calls.length) return true;
  return step.tool_calls.every(c => text(fields(c)?.name).trim() === "swarm_wait");
}
function hasOpenPostReportTurn(report: ChildReport, childInbox: Messages, transcript?: string, wake?: boolean) {
  let wokenAt = -Infinity;
  if (Number.isFinite(report.time)) {
    for (const [, r] of parsedMessages(childInbox).entries) {
      if (!r || stopNotice(r) || r.priority !== high) continue;
      const ts = date(r.timestamp, -Infinity);
      if (ts > report.time) wokenAt = Math.max(wokenAt, ts);
    }
  }
  const woken = Number.isFinite(wokenAt);
  if (!woken && report.idle) return false;
  const lastStep = transcript !== undefined ? lastChildTurnStep(transcript) : undefined;
  if (!lastStep) return woken && wake === true;
  if (!endsChildTurn(lastStep)) return true;
  if (!woken) return false;
  if (wake === true) return true;
  const endedAt = date(lastStep.created_at, NaN);
  if (!Number.isFinite(endedAt)) return false;
  const cutoff = MS_PREC_RE.test(text(lastStep.created_at)) ? wokenAt : Math.floor(wokenAt / 1000) * 1000;
  return endedAt < cutoff;
}
export function childTranscriptFinalized(
  parent: string, child: string, record: string, reports: Messages, inbox: Messages,
  mtimes?: Counts, childTranscript?: string, wake?: boolean,
) {
  const parsed = decode(record);
  if (!validChild(child, parsed)) return false;
  if (terminal(parsed!)) return true;
  const rep = lastReport(reports, child, mtimes);
  if (rep === undefined || parentSentAfter(inbox, parent, rep.time)) return false;
  return !hasOpenPostReportTurn(rep, inbox, childTranscript, wake);
}

export const decodeArg = (v: unknown) => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return v; } };
export const resultText = (v: unknown) => text(v).replace(/^(?:(?:Created At|Completed At):[^\S\r\n]+[^\r\n]*(?:\r?\n|$))+/, "").trim();
const stopLine = (line: string) => {
  const v = line.trimStart();
  return v.startsWith(notice) || !!(STOP_MSG_RE.exec(v)?.[1]?.startsWith(notice));
};
function transcriptStop(content: string) {
  const body = resultText(content), first = body.split(/\r?\n/, 1)[0] ?? "";
  if (first.startsWith("[Message]") || first.startsWith(notice)) return stopLine(first);
  for (const m of body.matchAll(SYS_MSG_BLOCK_RE))
    if (stopLine(m[1]?.split(/\r?\n/, 1)[0] ?? "")) return true;
  return false;
}
const BG_TOOLS = new Set(["run_command", "shell", "bash", "schedule", "run_workflow"]);
const BOUNDARY_STEPS = new Set(["PLANNER_RESPONSE", "SYSTEM_MESSAGE", "USER_INPUT", "ERROR_MESSAGE"]);
const ACTIVE_STEPS = new Set(["RUNNING", "PENDING", "IN_PROGRESS"]);
const BG_TASK_STARTED_RE = /^Tool is running as a background task with task id: (\S+)\r?$/mu;
const BG_TASK_FINISHED_RE = /^Task id "([^"]+)" finished with result:/u;
const BG_TASK_CANCELLED_RE = /^(?:Created At: .*\r?\nCompleted At: .*\r?\n)*Task "([^"]+)" cancelled\.\s*$/u;
const isActiveStep = (s?: Json) => !!s && ACTIVE_STEPS.has(String(s.status ?? "").trim().toUpperCase());
const isDaemonCall = (call: unknown) => decodeArg(fields(fields(call)?.args)?.IsDaemon) === true;
const isBackgroundCall = (call: unknown) => BG_TOOLS.has(text(fields(call)?.name).trim().toLowerCase());
const stepKey = (row: Json, fallback: string) => `step:${Number.isSafeInteger(row.step_index) ? row.step_index : fallback}`;
const SYSTEM_ENVELOPE_HEADER_RE = /^(?:(?:The following is a <SYSTEM_MESSAGE>[^\n]*\r?\n\r?\n)?<SYSTEM_MESSAGE>\r?\n)?(\[Message\] [^\r\n]*)/u;
function finishedBackgroundTask(content: string) {
  const header = SYSTEM_ENVELOPE_HEADER_RE.exec(content)?.[1]?.replace(/\r$/, "");
  if (!header) return;
  const contentAt = header.indexOf(" content=");
  if (contentAt < 0) return;
  const sender = header.slice(0, contentAt).split(/\s+/).find(f => f.startsWith("sender="))?.slice(7);
  const taskId = BG_TASK_FINISHED_RE.exec(header.slice(contentAt + 9))?.[1];
  return taskId !== undefined && taskId === sender ? taskId : undefined;
}
export type ReleasedCommands = {
  toolIds?: ReadonlySet<string>;
  taskIds?: ReadonlySet<string>;
  taskOwners?: ReadonlyMap<string, string>;
  activeToolIds?: ReadonlySet<string>;
};
export function pendingBackgroundTasks(transcript: string, messages: Messages, since: number, released?: ReleasedCommands) {
  const active = new Set<string>(), finished = new Set<string>();
  for (const [, row] of parsedMessages(messages).entries) if (typeof row?.sender === "string" && row.sender) finished.add(row.sender);
  const rawRows: Json[] = [];
  for (const line of lines(transcript)) {
    const r = decode(line);
    if (r && typeof r.type === "string") rawRows.push(r);
  }
  const transcriptCallIds = new Set<string>();
  for (const r of rawRows) {
    if (r.type !== "PLANNER_RESPONSE" || !Array.isArray(r.tool_calls)) continue;
    for (const item of r.tool_calls) { const cid = text(fields(item)?.id).trim(); if (cid) transcriptCallIds.add(cid); }
  }
  let tasks: { name: string; callId: string; background: boolean; daemon: boolean; command: string }[] = [];
  let planner: number | undefined, plannerTime = NaN, plannerOrd = 0, idx = 0, checkpoints = 0;
  const isReleasedCall = (t?: { callId: string }) => !!t?.callId && !!released?.toolIds?.has(t.callId);
  const isReleasedTask = (id: string, matched?: { callId: string }) => {
    if (!released?.taskIds?.has(id)) return false;
    const cid = matched?.callId;
    if (!cid) return true;
    if (released.activeToolIds?.has(cid)) return false;
    const owner = released.taskOwners?.get(id);
    if (owner && owner !== cid && transcriptCallIds.has(owner)) return false;
    return true;
  };
  for (const row of rawRows) {
    if (row.type === "CHECKPOINT") { if (planner !== undefined) checkpoints++; continue; }
    if (!BOUNDARY_STEPS.has(row.type)) {
      const pos = idx++, body = text(row.content);
      const hasIndex = planner !== undefined && Number.isSafeInteger(row.step_index);
      const indexed = planner !== undefined && Number.isSafeInteger(row.step_index) ? tasks[row.step_index - planner - 1 - checkpoints] : undefined;
      if ((hasIndex ? indexed : tasks[pos])?.name === "manage_task") {
        const cancelled = BG_TASK_CANCELLED_RE.exec(body)?.[1];
        if (cancelled !== undefined) active.delete(cancelled);
        continue;
      }
      if (!isActiveStep(row)) {
        if (Number.isSafeInteger(row.step_index)) active.delete(`step:${row.step_index}`);
        continue;
      }
      const time = date(row.created_at, NaN), effectiveTime = Number.isFinite(time) ? time : plannerTime;
      if (Number.isFinite(effectiveTime) ? effectiveTime < since - skew : since > 0) continue;
      const id = BG_TASK_STARTED_RE.exec(body)?.[1];
      const desc = TASK_DESC_RE.exec(body)?.[1]?.trim();
      const named = desc ? tasks.find(t => t.command && (t.command.startsWith(desc) || desc.startsWith(t.command))) : undefined;
      const fb = tasks.filter(t => t.background);
      if (id !== undefined) {
        const match = hasIndex ? indexed : (named ?? (tasks[pos]?.background ? tasks[pos] : undefined));
        const daemon = hasIndex ? !!indexed?.daemon : (match ? match.daemon : fb.length > 0 && fb.every(t => t.daemon));
        const skip = (hasIndex ? isReleasedCall(indexed) : (match ? isReleasedCall(match) : fb.length > 0 && fb.every(isReleasedCall)))
          || isReleasedTask(id, match);
        if (!daemon && !skip) active.add(id);
        continue;
      }
      const match = hasIndex ? indexed : (named ?? (tasks[pos]?.background ? tasks[pos] : undefined) ?? (fb.length === 1 && !tasks[pos] ? fb[0] : undefined));
      if (match ? match.background && !match.daemon && !isReleasedCall(match) : row.type === "RUN_COMMAND") {
        active.add(stepKey(row, `${planner ?? `p${plannerOrd}`}:${pos}`));
      }
      continue;
    }
    planner = undefined; plannerTime = NaN; tasks = []; idx = 0; checkpoints = 0;
    if (row.type === "PLANNER_RESPONSE") {
      plannerOrd++;
      if (Number.isSafeInteger(row.step_index)) planner = row.step_index;
      plannerTime = date(row.created_at, NaN);
      if (Array.isArray(row.tool_calls)) tasks = row.tool_calls.map(item => {
        const call = fields(item), args = fields(call?.args), name = text(call?.name).trim().toLowerCase();
        return {
          name, callId: text(call?.id).trim(),
          command: text(decodeArg(args?.CommandLine ?? args?.command ?? args?.cmd)).trim(),
          daemon: isDaemonCall(call), background: isBackgroundCall(call),
        };
      });
    } else if (row.type === "SYSTEM_MESSAGE") {
      const body = text(row.content);
      if (transcriptStop(body)) active.clear();
      const done = finishedBackgroundTask(body);
      if (done !== undefined) active.delete(done);
    }
  }
  return [...active].filter(id => !finished.has(id));
}

const isCoordinator = (name: string, v: Json) => name === "coordinator" || v.role === "coordinator";
const memberId = (v?: Json) => typeof v?.conversation_id === "string" && isNativeId(v.conversation_id) ? v.conversation_id : undefined;
const killed = (m: Json) => m.killed === true || m.phase === "KILLED" || m.desired_state === "KILLED";
const dead = (m: Json) => killed(m) || m.phase === "STOPPED" || m.desired_state === "STOPPED";
const parked = (m: Json) => !dead(m) && (m.wake_mode === "mentions" || m.wake_mode === "anything");
const working = (name: string, v: Json) => !isCoordinator(name, v) && !dead(v) && !parked(v);
export const latestStopNotice = (m: Messages) => parsedMessages(m).stopTime;
const ancestorSentAfter = (inbox: Messages, ancestors: ReadonlySet<string>, rep?: number) =>
  rep === undefined || latest(inbox, r => typeof r.sender === "string" && ancestors.has(r.sender) && r.priority !== low) > rep;
const parentSentAfter = (inbox: Messages, parent: string, rep?: number) =>
  rep === undefined || latest(inbox, r => r.sender === parent && r.priority !== low) > rep;
export const hasParentSentAfterReport = (parent: string, child: string, reports: Messages, inbox: Messages, mtimes?: Counts) =>
  parentSentAfter(inbox, parent, lastReport(reports, child, mtimes)?.time);
export function hasChildOpenWork(
  parent: string, child: string, reports: Messages, inbox: Messages,
  mtimes?: Counts, transcript?: string, wake?: boolean,
) {
  const rep = lastReport(reports, child, mtimes);
  return parentSentAfter(inbox, parent, rep?.time) || rep !== undefined && hasOpenPostReportTurn(rep, inbox, transcript, wake);
}
const wakeOf = (id: string | undefined, box: Messages | undefined, map?: ReadonlyMap<string, boolean>) =>
  map ? (id ? map.get(id) : undefined) : box ? inboxUnreadWake(box) : undefined;
function stopped(time: number | undefined, inbox: Messages | undefined, step: number | undefined, wake: boolean | undefined, priorProc = false, now = Date.now(), noTranscript = false) {
  if (time === undefined || !Number.isFinite(time) || !inbox || wake !== false) return false;
  if (priorProc && (!Number.isFinite(now) || now - time < RESUME_GRACE_MS)) return false;
  const sec = Math.floor(time / 1000) * 1000;
  for (const [, r] of parsedMessages(inbox).entries) if (!r || !stopNotice(r) && r.priority !== low && date(r.timestamp, Infinity) >= (priorProc && MS_PREC_RE.test(text(r.timestamp)) ? time : sec)) return false;
  if (step !== undefined && Number.isFinite(step)) return priorProc ? step <= sec : step < sec;
  return priorProc && noTranscript;
}
export const isStoppedByNotice = (time: number | undefined, inbox: Messages | undefined, step: number | undefined, wake: boolean | undefined, priorProc = false, now?: number, noTranscript = false) =>
  stopped(time, inbox, step, wake, priorProc, now, noTranscript);
let lastRosterRaw: string | undefined, lastRoster: readonly [string, unknown][] | undefined;
function parsedRoster(raw?: string) {
  if (raw === undefined) return;
  if (raw === lastRosterRaw) return lastRoster;
  const rows = fields(decode(raw)?.members);
  lastRosterRaw = raw;
  lastRoster = rows ? Object.entries(rows) : undefined;
  return lastRoster;
}
const rosterEntries = (raw?: string) => parsedRoster(raw) ?? [];
function members(raw: string | undefined, match: (m: Json) => boolean) {
  const ids = new Set<string>();
  for (const [name, v] of rosterEntries(raw)) {
    const r = fields(v), id = memberId(r);
    if (id && r && name !== "coordinator" && r.role !== "coordinator" && match(r)) ids.add(id);
  }
  return ids;
}
export const deadMembers = (raw?: string) => members(raw, dead);
export const parkedMembers = (raw?: string) => members(raw, parked);
export const restingMembers = (raw?: string) => members(raw, r => dead(r) || parked(r));
export const workingSwarmMembers = (raw?: string) => members(raw, r => !dead(r) && r.wake_mode === "working"
  && (r.phase === undefined || r.phase === "RUNNING") && (r.desired_state === undefined || r.desired_state === "RUNNING"));
export function liveSwarmMembers(raw?: string) { return [...members(raw, r => !dead(r))]; }
export const childRosterIds = (raw?: string) => members(raw, () => true);
export function hasLiveSwarmRoster(raw?: string) {
  if (raw === undefined) return false;
  const rows = parsedRoster(raw);
  return !rows || rows.some(([name, entry]) => {
    const m = fields(entry);
    return !m || !isCoordinator(name, m) && !dead(m);
  });
}
export function prioritizeProbeChildren(
  ids: readonly string[], tracked: ReadonlySet<string>, swarm: ReadonlySet<string>,
  cap = PROBE_CHILD_CAP, offset = 0, priority?: ReadonlySet<string>,
) {
  const rotate = (list: string[]) => {
    if (list.length <= 1 || !offset) return list;
    const shift = ((offset % list.length) + list.length) % list.length;
    return shift ? [...list.slice(shift), ...list.slice(0, shift)] : list;
  };
  const g: [string[], string[], string[], string[]] = [[], [], [], []];
  for (const id of new Set(ids)) g[priority?.has(id) ? 0 : tracked.has(id) ? 1 : swarm.has(id) ? 2 : 3].push(id);
  const all = g.flatMap(rotate);
  return { selected: all.slice(0, cap), truncated: all.length > cap };
}
type IdleInbox = { messages: Messages; members?: string; children: Messages };
export function idleInboxIds(input: IdleInbox) {
  const owned = new Set<string>(), active: string[] = [], waiting: string[] = [];
  for (const [name, v] of rosterEntries(input.members)) {
    const r = fields(v), id = memberId(r);
    if (!id || !r) continue;
    owned.add(id);
    if (working(name, r)) active.push(id);
    else if (!isCoordinator(name, r) && parked(r)) waiting.push(id);
  }
  const ids = aliveChildren(input.children).filter(id => !owned.has(id));
  const hasStop = Number.isFinite(latestStopNotice(input.messages));
  const swarm = hasStop ? [...active, ...waiting] : active.length ? [] : waiting;
  return [...ids, ...swarm.slice(0, SWARM_MAX_MEMBERS)];
}
export const MAX_DESCENDANT_DEPTH = 4;
export type ChildDirectState = "finished" | "stopped" | "live" | "reported" | "unknown";
export function evaluateDescendantChild(input: {
  parentId: string; ancestorIds?: readonly string[]; parentMessages: Messages; parentMtimes?: Counts; parentMessagesComplete: boolean;
  inheritedStop?: number; childId: string; record?: string; inbox?: Messages; transcript?: string;
  step?: number; wake?: boolean; noTranscript?: boolean; processStartedAt?: number; now?: number;
}): ChildDirectState {
  const rec = decode(input.record);
  if (!validChild(input.childId, rec)) return "unknown";
  if (terminal(rec!)) return "finished";
  if (!input.inbox) return "unknown";
  const pmc = parsedMessages(input.parentMessages), ic = parsedMessages(input.inbox);
  const stop = Math.max(input.inheritedStop ?? -Infinity, pmc.stopTime);
  if (stopped(stop, input.inbox, input.step, input.wake, false, input.now) ||
    stopped(input.processStartedAt, input.inbox, input.step, input.wake, true, input.now, input.noTranscript ?? false)) return "stopped";
  if (!input.parentMessagesComplete || pmc.unreadable || pmc.hasRead && !pmc.receipts || ic.unreadable) return "unknown";
  const ancestors = new Set(input.ancestorIds?.length ? input.ancestorIds : [input.parentId]);
  const rep = lastReport(input.parentMessages, input.childId, input.parentMtimes);
  if (ancestorSentAfter(input.inbox, ancestors, rep?.time) || rep !== undefined && hasOpenPostReportTurn(rep, input.inbox, input.transcript, input.wake)) return "live";
  return "reported";
}
type ProbeOptions = {
  messageMtimes?: Counts; processStartedAt?: number; childSteps?: Counts; childUnreadWake?: ReadonlyMap<string, boolean>;
  childNoTranscript?: ReadonlySet<string>; childTranscripts?: ReadonlyMap<string, string>;
  childMessagesIncomplete?: ReadonlySet<string>; childDescendantsLive?: ReadonlySet<string>;
  childDescendantsUnknown?: ReadonlySet<string>; releasedCommands?: ReleasedCommands; now?: number;
};
type IdleWork = IdleInbox & ProbeOptions & {
  parentId: string; messagesComplete?: boolean; messagesOverLimit?: boolean; receiptsUnavailable?: boolean;
  pendingReplyBaseline?: PendingReplyBaseline; pendingReplySince?: number; transcript: string; inboxes: Inbox;
};
export type LiveWork = "live" | "idle" | "unknown";
export function liveWorkAtIdle(files: IdleWork, baseline = files.pendingReplyBaseline, since = files.pendingReplySince): LiveWork {
  const { messages, transcript, inboxes, children } = files;
  if (pendingReply(messages, transcript, since, files.receiptsUnavailable || files.messagesOverLimit, baseline)) return "live";
  const mc = parsedMessages(messages), stop = mc.stopTime;
  if (pendingBackgroundTasks(transcript, messages, Number.isFinite(stop) ? stop : 0, files.releasedCommands).length) return "live";
  const last = lastLine(transcript);
  let unknown = files.messagesComplete === false || !!last && !decode(last) || mc.unreadable || mc.hasRead && !mc.receipts;
  const swarm = new Set<string>();
  if (files.members !== undefined) {
    const roster = parsedRoster(files.members);
    if (!roster) unknown = true;
    for (const [name, raw] of roster ?? []) {
      const m = fields(raw);
      if (!m) { unknown = true; continue; }
      const id = memberId(m);
      if (id) swarm.add(id);
      if (isCoordinator(name, m) || dead(m)) continue;
      if (parked(m)) {
        if (!id) { unknown = true; continue; }
        const box = inboxes.get(id), workerTr = files.childTranscripts?.get(id);
        if (!box || workerTr === undefined) { unknown = true; continue; }
        const bc = parsedMessages(box);
        if (files.childMessagesIncomplete?.has(id) || bc.unreadable || bc.hasRead && !bc.receipts) unknown = true;
        const wLast = lastLine(workerTr);
        if (!!wLast && !decode(wLast)) unknown = true;
        const wake = wakeOf(id, box, files.childUnreadWake);
        if (wake === true || !bc.hasRead && bc.entries.some(([, r]) => r?.priority === high)) return "live";
        const step = files.childSteps?.get(id), noTr = files.childNoTranscript?.has(id) ?? false;
        if (stopped(stop, box, step, wake, false, files.now) || stopped(files.processStartedAt, box, step, wake, true, files.now, noTr)) continue;
        const workerStop = Math.max(stop, bc.stopTime);
        if (pendingBackgroundTasks(workerTr, box, Number.isFinite(workerStop) ? workerStop : 0).length || files.childDescendantsLive?.has(id)) return "live";
        if (files.childDescendantsUnknown?.has(id)) unknown = true;
        continue;
      }
      if (Number.isFinite(stop)) {
        const box = id ? inboxes.get(id) : EMPTY_MESSAGES;
        if (!box) { unknown = true; continue; }
        if (parsedMessages(box).unreadable) unknown = true;
        if (stopped(stop, box, id ? files.childSteps?.get(id) : undefined, wakeOf(id, box, files.childUnreadWake), false, files.now)) continue;
      }
      return "live";
    }
  }
  const alive: string[] = [];
  for (const [id, raw] of children) {
    const v = decode(raw);
    if (!v) { unknown = true; continue; }
    if (isNativeId(id) && validChild(id, v) && !terminal(v)) alive.push(id);
  }
  for (const id of alive) {
    if (swarm.has(id)) continue;
    const box = inboxes.get(id);
    if (!box) { unknown = true; continue; }
    if (parsedMessages(box).unreadable) unknown = true;
    const step = files.childSteps?.get(id), wake = wakeOf(id, box, files.childUnreadWake), noTr = files.childNoTranscript?.has(id) ?? false;
    if (stopped(stop, box, step, wake, false, files.now) || stopped(files.processStartedAt, box, step, wake, true, files.now, noTr)) continue;
    const rep = lastReport(messages, id, files.messageMtimes);
    if (parentSentAfter(box, files.parentId, rep?.time) || rep !== undefined && hasOpenPostReportTurn(rep, box, files.childTranscripts?.get(id), wake) || files.childDescendantsLive?.has(id)) return "live";
    if (files.childDescendantsUnknown?.has(id)) unknown = true;
  }
  return unknown ? "unknown" : "idle";
}

export function childLaunches(parent: string, messages: Messages) {
  const out: { id: string; prompt: string; swarm: boolean }[] = [];
  for (const [, r] of parsedMessages(messages).entries) {
    if (r?.sender !== parent) continue;
    const tool = fields(fields(r.sourceMetadata)?.tool), call = fields(tool?.toolCall), name = typeof call?.name === "string" ? call.name : undefined;
    if ((tool?.conversationId === undefined || tool.conversationId === parent) && typeof call?.id === "string" && (name === "swarm" || isSubagentTool(name)))
      out.push({ id: call.id, prompt: text(r.content).trim(), swarm: name === "swarm" });
  }
  return out;
}
export function swarmWorkerProgress(transcript: string, processStartedAt?: number) {
  const rawLines = lines(transcript), steps: Json[] = [];
  let decodedTail: Json | undefined, maxAnyMs = -Infinity;
  for (let i = 0; i < rawLines.length; i++) {
    const row = decode(rawLines[i]);
    if (i === rawLines.length - 1) decodedTail = row;
    if (!row) continue;
    const ms = date(row.created_at, -Infinity);
    if (ms > maxAnyMs) maxAnyMs = ms;
    if (typeof row.type === "string") steps.push(row);
  }
  const lastStepCanceled = decodedTail?.type === "PLANNER_RESPONSE" && decodedTail.status === "CANCELED";
  const tailMs = date(decodedTail?.created_at, NaN), lastStepTime = Number.isFinite(tailMs) ? tailMs : undefined;
  const maxStepMs = lastStepTime !== undefined ? maxAnyMs : -Infinity;
  const since = processStartedAt !== undefined && Number.isFinite(processStartedAt) ? Math.floor(processStartedAt / 1000) * 1000 : undefined;
  const live = new Set<string>(), untimed = new Set<string>();
  let calls: unknown[] = [], outcomes: Json[] = [], planner: Json | undefined, plannerMs = NaN, plannerOrd = 0, resultIdx = 0;
  for (const s of steps) {
    if (s.type === "CHECKPOINT") continue;
    if (BOUNDARY_STEPS.has(s.type)) {
      planner = s.type === "PLANNER_RESPONSE" ? s : undefined;
      plannerMs = planner ? date(planner.created_at, NaN) : NaN;
      if (planner) plannerOrd++;
      calls = planner && Array.isArray(planner.tool_calls) ? planner.tool_calls : [];
      outcomes = [];
      resultIdx = 0;
      if (s.type === "SYSTEM_MESSAGE") {
        const body = text(s.content);
        if (transcriptStop(body)) { live.clear(); untimed.clear(); }
        else {
          const done = finishedBackgroundTask(body);
          if (done !== undefined) { live.delete(done); untimed.delete(done); }
        }
      }
      continue;
    }
    outcomes.push(s);
    const pos = resultIdx++, call = calls[pos], callName = text(fields(call)?.name).trim().toLowerCase(), body = text(s.content);
    if (callName === "manage_task") {
      const cancelled = BG_TASK_CANCELLED_RE.exec(body)?.[1];
      if (cancelled !== undefined) { live.delete(cancelled); untimed.delete(cancelled); }
      continue;
    }
    if (!isActiveStep(s)) {
      if (Number.isSafeInteger(s.step_index)) {
        const key = `step:${s.step_index}`;
        live.delete(key); untimed.delete(key);
      }
      continue;
    }
    if (isDaemonCall(call)) continue;
    const taskId = BG_TASK_STARTED_RE.exec(body)?.[1];
    if (taskId === undefined && (call ? !isBackgroundCall(call) : s.type !== "RUN_COMMAND")) continue;
    const key = taskId ?? stepKey(s, `p${plannerOrd}:${pos}`);
    const ms = date(s.created_at, NaN), effectiveMs = Number.isFinite(ms) ? ms : plannerMs;
    if (!Number.isFinite(effectiveMs)) untimed.add(key);
    else if (since === undefined || effectiveMs >= since) live.add(key);
  }
  const final = steps.at(-1)?.step_index;
  const plannerTimed = Number.isFinite(plannerMs);
  const plannerCurrent = !!planner && (since === undefined ? true : plannerTimed && plannerMs >= since);
  const hasOpenToolCall = plannerCurrent && calls.some((call, i) => {
    const name = fields(call)?.name, res = outcomes[i];
    return typeof name === "string" && name !== "swarm_wait" && (!res || isActiveStep(res) && !isDaemonCall(call));
  });
  return {
    lastStepIndex: typeof final === "number" ? final : -1, hasOpenToolCall,
    hasRunningCommand: live.size > 0, hasUntimedRunningCommand: untimed.size > 0, lastStepCanceled, lastStepTime, maxStepMs,
  };
}

export type ChildStatus = "launched" | "running" | "resting" | "finished";
export type TurnChild = { status: ChildStatus; sessions: readonly string[] };
export type ChildRoster = ReadonlyMap<string, TurnChild>;
const statusOrder: ChildStatus[] = ["finished", "resting", "launched", "running"];
export function reconcileChildren(
  parent: string, tracked: ChildRoster, reports: Messages | undefined, records: Messages,
  inboxes: ReadonlyMap<string, Messages>, roster?: string,
  options?: ProbeOptions & { reportsFailed?: boolean; failedChildren?: ReadonlySet<string>; budgetExceeded?: boolean },
) {
  const ids = childRosterIds(roster), resting = restingMembers(roster), deadSet = members(roster, killed), alive = new Set(aliveChildren(records));
  const reportsValid = !!reports && parsedMessages(reports).allReportsValid;
  const stop = reports ? latestStopNotice(reports) : -Infinity;
  const trackedIds = new Set([...tracked.values()].flatMap(c => c.sessions)), next = new Map<string, TurnChild>();
  const save = (call: string, status: ChildStatus, id: string) => {
    const prev = next.get(call);
    next.set(call, {
      status: statusOrder[Math.max(statusOrder.indexOf(status), prev ? statusOrder.indexOf(prev.status) : 0)]!,
      sessions: prev?.sessions.includes(id) ? prev.sessions : [...(prev?.sessions ?? []), id],
    });
  };
  for (const id of new Set([...ids, ...records.keys(), ...inboxes.keys()])) {
    const member = ids.has(id), rec = decode(records.get(id)), box = inboxes.get(id);
    const launches = box ? childLaunches(parent, box) : [], calls = new Set(launches.map(v => v.id));
    const step = options?.childSteps?.get(id), wake = wakeOf(id, box, options?.childUnreadWake), noTr = options?.childNoTranscript?.has(id) ?? false;
    const rep = reportsValid ? lastReport(reports, id, options?.messageMtimes) : undefined;
    const openAfterReport = rep !== undefined && !!box && hasOpenPostReportTurn(rep, box, options?.childTranscripts?.get(id), wake);
    let status: ChildStatus | undefined;
    if (deadSet.has(id) || validChild(id, rec) && terminal(rec!)) status = "finished";
    else if (resting.has(id) || stopped(stop, box, step, wake, false, options?.now) || !member && stopped(options?.processStartedAt, box, step, wake, true, options?.now, noTr)) status = "resting";
    else if (!member && alive.has(id) && (options?.reportsFailed || options?.failedChildren?.has(id) || options?.budgetExceeded && !box)) status = undefined;
    else if (member || box && reportsValid && alive.has(id) && (parentSentAfter(box, parent, rep?.time) || openAfterReport || options?.childDescendantsLive?.has(id))) status = "running";
    else if (!member && alive.has(id) && options?.childDescendantsUnknown?.has(id)) status = undefined;
    else status = "resting";
    let matched = false;
    for (const [call, child] of tracked) if (child.status !== "finished" && (calls.has(call) || call === "swarm:" + id || child.sessions.includes(id))) {
      save(call, status ?? child.status, id); matched = true;
    }
    if (!matched && status === "running" && !trackedIds.has(id)) {
      if (member) save("swarm:" + id, "running", id);
      else if (!options?.reportsFailed) for (const l of launches) if (!l.swarm && tracked.get(l.id)?.status !== "finished") save(l.id, "running", id);
    }
  }
  for (const [call, child] of tracked) {
    if (next.has(call) || child.status === "finished") continue;
    const isSwarm = call.startsWith("swarm:") || child.sessions.some(id => ids.has(id));
    if (options?.reportsFailed && !isSwarm || options?.budgetExceeded || child.sessions.some(id => options?.failedChildren?.has(id))) next.set(call, child);
  }
  return next;
}
