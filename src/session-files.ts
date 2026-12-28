import { slots, withSignal } from "./config";
import { copy } from "./copy";
import type { Json, Step } from "./host";
import {
  MAX_DESCENDANT_DEPTH, MAX_INBOX_DIR, MAX_MESSAGES, PROBE_BYTE_BUDGET, PROBE_CHILD_CAP, SWARM_MAX_MEMBERS,
  aliveChildren, capturePendingReplyBaseline, childLaunches, childRosterIds, childTranscriptFinalized,
  classifyParentMessage, cutEditStepIndices, deadMembers, decode, evaluateDescendantChild, hasChildOpenWork,
  hasLiveSwarmRoster, idleInboxIds, inboxUnreadWake, isNativeId, isStoppedByNotice, isTranscriptPlannerFinal,
  latestPlannerModel, latestStopNotice, liveSwarmMembers, liveWorkAtIdle, mergeSessionFilesPages, omittedMessagesRead,
  parkedMembers, parseFullTranscriptSteps, parseSessionFiles, parseSessionTranscript, pendingBackgroundTasks,
  pendingReply, prioritizeProbeChildren, reconcileChildren, restingMembers, sessionFilesCursor, swarmWorkerProgress,
  transcriptSteps, unreadMessageFiles, workingSwarmMembers,
  type ChildRoster, type PendingReplyBaseline, type ReleasedCommands, type SessionFile, type SessionFiles,
} from "./state";
import { cut, fields } from "./tools";
import type { SwarmProbe } from "./turn";

type Reader = (path: string, cwd: string, signal: AbortSignal) => Promise<Uint8Array>;
type Command = (input: string) => Promise<string | null>;
type Entry = SessionFiles["messages"][number];
type Budget = { readonly exceeded: boolean; charge(n: number): void };

const ROSTER_LIMIT = 262_144, TRANSCRIPT_TAIL_LIMIT = 262_144, BOARD_LIMIT = 4 * 1024 * 1024, FULL_TRANSCRIPT_LIMIT = 16 * 1024 * 1024, decoder = new TextDecoder();
const INBOX_FILE_CACHE_MAX_ENTRIES = 8192, INBOX_FILE_CACHE_MAX_BYTES = 16 * 1024 * 1024, PARENT_INBOX_CACHE_MAX = 16;
const mTimes = (list: readonly Entry[]) => new Map(list.flatMap(({ name, mtimeMs }) => mtimeMs === undefined ? [] : [[name, mtimeMs] as const]));
const rosterModel = (entry?: Json) =>
  (typeof entry?.applied_model === "string" && entry.applied_model.trim())
  || (typeof entry?.model === "string" && entry.model.trim())
  || undefined;
function rosterModels(raw?: string) {
  const out = new Map<string, string>(), rows = fields(decode(raw)?.members);
  if (!rows) return out;
  for (const val of Object.values(rows)) {
    const entry = fields(val), id = typeof entry?.conversation_id === "string" ? entry.conversation_id : undefined;
    const model = rosterModel(entry);
    if (id && model) out.set(id, model);
  }
  return out;
}
type ParentInboxCacheEntry = {
  stamps: Map<string, string>;
  latestStop?: { name: string; raw: string; time: number };
  latestReports: Map<string, { name: string; raw: string; time: number }>;
  latestIdleReports: Map<string, { name: string; raw: string; time: number }>;
  undatedReports: Map<string, { name: string; raw: string }[]>;
  senderEntries: Map<string, { name: string; raw: string }>;
  unreadable?: { name: string; raw: string };
  invalidReport?: { name: string; raw: string };
};
const freshParentSummary = (): ParentInboxCacheEntry => ({
  stamps: new Map(), latestReports: new Map(), latestIdleReports: new Map(), undatedReports: new Map(), senderEntries: new Map(),
});
function foldParentMessage(summary: ParentInboxCacheEntry, name: string, raw: string) {
  const info = classifyParentMessage(raw);
  if (info.unreadable) {
    summary.unreadable ??= { name, raw };
    return;
  }
  if (!info.validReport) summary.invalidReport ??= { name, raw };
  if (info.stopTime !== undefined && (!summary.latestStop || info.stopTime >= summary.latestStop.time)) {
    summary.latestStop = { name, raw, time: info.stopTime };
  }
  if (info.reportId !== undefined) {
    if (info.reportTime !== undefined) {
      const target = info.reportIdle ? summary.latestIdleReports : summary.latestReports;
      const prev = target.get(info.reportId);
      if (!prev || info.reportTime >= prev.time) target.set(info.reportId, { name, raw, time: info.reportTime });
    } else {
      const list = summary.undatedReports.get(info.reportId);
      const item = { name, raw };
      if (list) list.push(item); else summary.undatedReports.set(info.reportId, [item]);
    }
  }
  if (info.sender && !summary.senderEntries.has(info.sender)) summary.senderEntries.set(info.sender, { name, raw });
}
function materializeParentSummary(summary: ParentInboxCacheEntry) {
  const out = new Map<string, string>();
  if (summary.unreadable) out.set(summary.unreadable.name, summary.unreadable.raw);
  if (summary.invalidReport) out.set(summary.invalidReport.name, summary.invalidReport.raw);
  if (summary.latestStop) out.set(summary.latestStop.name, summary.latestStop.raw);
  for (const e of summary.latestReports.values()) out.set(e.name, e.raw);
  for (const e of summary.latestIdleReports.values()) out.set(e.name, e.raw);
  for (const list of summary.undatedReports.values()) for (const e of list) out.set(e.name, e.raw);
  for (const e of summary.senderEntries.values()) out.set(e.name, e.raw);
  return out;
}
const unavailable = (kind = "") => new Error(`Antigravity ${kind}session files are unavailable.`);
const createBudget = (): Budget => {
  let rem = PROBE_BYTE_BUDGET;
  return { get exceeded() { return rem < 0; }, charge(n: number) { if ((rem -= n) < 0) throw new Error("Antigravity probe byte budget exceeded."); } };
};
const terminalRecord = (id: string, raw?: string, done = true) => {
  const r = decode(raw);
  return (r?.conversationId === undefined || r.conversationId === id) && (r?.state === "SUBAGENT_STATE_KILLED" || done && r?.state === "SUBAGENT_STATE_DONE");
};
const unreadWake = (f: SessionFiles, inbox: ReadonlyMap<string, string>) =>
  f.messagesOverLimit || f.receiptsUnavailable ? undefined : inboxUnreadWake(inbox);

function createReader(command?: Command, read?: Reader) {
  const commands = slots(4);
  const call = (input: string, signal: AbortSignal) => withSignal(commands(() => command?.(input) ?? Promise.resolve(null), signal), signal);

  async function listChain(id: string, signal: AbortSignal, chain?: readonly string[]) {
    if (!command || !isNativeId(id)) return;
    if (chain !== undefined && (!chain.length || chain.length > MAX_DESCENDANT_DEPTH + 1 || !chain.every(isNativeId))) return;
    const leaf = chain?.at(-1), hdr = chain ? `${id} ${chain.join("/")}` : id;
    if (hdr.length > 480) return;
    const first = await call(hdr, signal);
    if (first === null) return;
    const pages = [first];
    let cur = sessionFilesCursor(first);
    if (!cur) return parseSessionFiles(first, id, leaf);
    const count = (p: string) => p.split(/^T(?: \d+)?$/m, 1)[0]!.match(/^FM /gm)?.length ?? 0;
    let total = count(first);
    const limit = leaf ? MAX_MESSAGES : MAX_INBOX_DIR;
    while (cur && pages.length < 16 && total <= limit) {
      const req = `${hdr} >${cur}`;
      if (req.length > 510) return;
      const page = await call(req, signal);
      if (page === null) return;
      const next = sessionFilesCursor(page);
      if (next && next <= cur) return;
      pages.push(page); total += count(page); cur = next;
    }
    const merged = mergeSessionFilesPages(pages, !!cur);
    if (merged !== undefined) return parseSessionFiles(merged, id, leaf);
  }
  function list(id: string, signal: AbortSignal, child?: string) {
    return listChain(id, signal, child !== undefined ? [child] : undefined);
  }
  async function transcript(sessionId: string, signal = new AbortController().signal) {
    if (!command || !isNativeId(sessionId)) return;
    const raw = await call(`${sessionId} ~\n`, signal);
    return raw === null ? undefined : parseSessionTranscript(raw)?.transcript;
  }
  const entryStamp = (e: Entry) => e.mtimeMs === undefined ? undefined : `${e.path}:${e.mtimeMs}:${e.size ?? ""}`;
  const inboxFileCache = new Map<string, { stamp: string; text: string; bytes: number }>();
  let inboxCacheBytes = 0;
  const parentInboxCache = new Map<string, ParentInboxCacheEntry>();

  function putInboxCache(path: string, stamp: string, body: string, byteLength: number) {
    const prev = inboxFileCache.get(path);
    if (prev) { inboxCacheBytes -= prev.bytes; inboxFileCache.delete(path); }
    while (inboxFileCache.size >= INBOX_FILE_CACHE_MAX_ENTRIES || inboxFileCache.size > 0 && inboxCacheBytes + byteLength > INBOX_FILE_CACHE_MAX_BYTES) {
      const oldestKey = inboxFileCache.keys().next().value!;
      inboxCacheBytes -= inboxFileCache.get(oldestKey)!.bytes;
      inboxFileCache.delete(oldestKey);
    }
    if (byteLength <= INBOX_FILE_CACHE_MAX_BYTES) {
      inboxFileCache.set(path, { stamp, text: body, bytes: byteLength });
      inboxCacheBytes += byteLength;
    }
  }
  async function text(entry: Entry, root: string, signal: AbortSignal, budget?: Budget) {
    if (!read) throw unavailable();
    budget?.charge(0);
    const stamp = entry.name !== "read" && entry.path.includes("/messages/") ? entryStamp(entry) : undefined;
    if (stamp !== undefined) {
      const hit = inboxFileCache.get(entry.path);
      if (hit && hit.stamp === stamp) {
        inboxFileCache.delete(entry.path);
        inboxFileCache.set(entry.path, hit);
        return hit.text;
      }
    }
    const data = await withSignal(read(entry.path, root, signal), signal);
    if (data.byteLength > 1_048_576) throw new Error("Antigravity session file is too large.");
    budget?.charge(data.byteLength);
    const decoded = decoder.decode(data);
    if (stamp !== undefined) putInboxCache(entry.path, stamp, decoded, data.byteLength);
    return decoded;
  }
  async function texts(entries: readonly Entry[], root: string, signal: AbortSignal, budget?: Budget, concurrency = 8) {
    if (!entries.length) return new Map<string, string>();
    if (entries.length === 1) return new Map([[entries[0]!.name, await text(entries[0]!, root, signal, budget)]]);
    if (!read) throw unavailable();
    const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
    const lim = entries.length > concurrency ? slots(concurrency) : undefined;
    const load = async (e: Entry) => [e.name, await text(e, root, sig, budget)] as const;
    try { return new Map(await Promise.all(entries.map(e => lim ? lim(() => load(e), sig) : load(e)))); }
    catch (err) { batch.abort(); throw err; }
  }
  async function readParentInboxReports(id: string, files: SessionFiles, signal: AbortSignal, budget?: Budget) {
    const cacheKey = `${files.root}/${id}`;
    const reportFiles = files.messages.filter(f => f.name !== "read");
    if (!reportFiles.length) {
      parentInboxCache.delete(cacheKey);
      return new Map<string, string>();
    }
    const byName = new Map(reportFiles.map(f => [f.name, f] as const));
    const prev = parentInboxCache.get(cacheKey);
    let summary: ParentInboxCacheEntry | undefined;
    if (prev) {
      let valid = true;
      for (const [name, stamp] of prev.stamps) {
        const cur = byName.get(name);
        if (!cur || entryStamp(cur) !== stamp) { valid = false; break; }
      }
      if (valid) summary = prev;
    }
    if (!summary) summary = freshParentSummary();
    const added = reportFiles.filter(f => !summary.stamps.has(f.name));
    if (added.length) {
      const loaded = await texts(added, files.root, signal, budget, 3);
      for (const entry of added) {
        const raw = loaded.get(entry.name);
        if (raw === undefined) continue;
        foldParentMessage(summary, entry.name, raw);
        const stamp = entryStamp(entry);
        if (stamp !== undefined) summary.stamps.set(entry.name, stamp);
      }
    }
    const out = materializeParentSummary(summary);
    if (added.some(e => entryStamp(e) === undefined)) {
      parentInboxCache.delete(cacheKey);
    } else {
      parentInboxCache.delete(cacheKey);
      parentInboxCache.set(cacheKey, summary);
      if (parentInboxCache.size > PARENT_INBOX_CACHE_MAX) {
        parentInboxCache.delete(parentInboxCache.keys().next().value!);
      }
    }
    return out;
  }
  async function readFullTranscriptSteps(root: string, childId: string, wanted: ReadonlySet<number>, signal: AbortSignal) {
    if (!wanted.size || !read) return;
    const path = `${root}/brain/${childId}/.system_generated/logs/transcript_full.jsonl`;
    try {
      const data = await withSignal(read(path, root, signal), signal);
      if (data.byteLength > FULL_TRANSCRIPT_LIMIT) return;
      return parseFullTranscriptSteps(decoder.decode(data), wanted);
    } catch {
      signal.throwIfAborted();
    }
  }
  async function unread(files: SessionFiles, cwd: string, signal: AbortSignal, budget?: Budget) {
    const fail = { messages: new Map<string, string>(), receiptsUnavailable: true, omittedAllRead: false };
    if (files.messagesOverLimit || files.receiptsUnavailable) return fail;
    let omittedAllRead = false;
    try {
      const rec = files.messages.find(f => f.name === "read");
      const raw = rec && (await texts([rec], cwd, signal, budget)).get("read");
      if (raw !== undefined) {
        const row = decode(raw);
        if (!row || !Object.values(row).every(v => typeof v === "boolean")) return fail;
      }
      omittedAllRead = omittedMessagesRead(files.omittedMessages, raw);
      const todo = unreadMessageFiles(files.messages, raw);
      if (todo.length > MAX_MESSAGES) return { ...fail, omittedAllRead };
      const messages = await texts(todo, cwd, signal, budget);
      if (raw !== undefined) messages.set("read", raw);
      return { messages, receiptsUnavailable: false, omittedAllRead };
    } catch (err) {
      signal.throwIfAborted();
      if (budget?.exceeded) throw err;
      return { ...fail, omittedAllRead };
    }
  }
  async function inbox(id: string, cwd: string, signal: AbortSignal) {
    const files = await list(id, signal);
    if (!files) return;
    const res = await unread(files, cwd, signal);
    signal.throwIfAborted();
    return { files, ...res };
  }
  async function bytes(file: SessionFile | undefined, root: string, limit: number, signal: AbortSignal) {
    if (!file || file.size > limit || !read) return;
    try { const d = await withSignal(read(file.path, root, signal), signal); if (d.byteLength <= limit) return d; }
    catch (err) {
      signal.throwIfAborted();
      const code = (err as { code?: unknown } | undefined)?.code;
      if (code !== "ENOENT" && code !== "ENOTDIR" && !/\b(?:ENOENT|ENOTDIR)\b|no such file|not found/i.test(String(err))) throw err;
    }
  }
  async function rosterOf(files: SessionFiles, signal: AbortSignal, budget?: Budget) {
    const d = await bytes(files.swarm.members, files.root, ROSTER_LIMIT, signal);
    if (d) { budget?.charge(d.byteLength); return decoder.decode(d); }
  }
  async function observe(parent: string, chain: readonly string[], root: string, signal: AbortSignal, budget: Budget) {
    const child = chain.at(-1)!, l = await listChain(parent, signal, chain);
    if (l?.root !== root) return;
    const box = l.messages.length ? await texts(l.messages, root, signal, budget) : new Map<string, string>();
    const prog = swarmWorkerProgress(l.transcript);
    return {
      files: l, inbox: box, step: prog.maxStepMs, wake: unreadWake(l, box),
      noTranscript: (l.transcriptBytes === undefined || l.transcriptBytes === 0) && !l.transcript.trim(),
      token: `${child}:${l.transcriptBytes ?? 0}:${prog.lastStepIndex}`,
    };
  }
  const terminalRecords = new Map<string, Map<string, { stamp: string; body: string }>>();
  const getTerminalCache = (cacheKey: string, currentNames: ReadonlySet<string>) => {
    let verified = terminalRecords.get(cacheKey);
    if (!verified) {
      if (terminalRecords.size >= 128) terminalRecords.delete(terminalRecords.keys().next().value!);
      verified = new Map();
      terminalRecords.set(cacheKey, verified);
    } else {
      terminalRecords.delete(cacheKey);
      terminalRecords.set(cacheKey, verified);
    }
    for (const name of [...verified.keys()]) if (!currentNames.has(name)) verified.delete(name);
    return verified;
  };
  async function descendantWork(
    rootId: string, rootDir: string, chain: readonly string[],
    parentFiles: SessionFiles, parentInbox: ReadonlyMap<string, string>, inheritedStop: number,
    signal: AbortSignal, budget: Budget,
    state: { visited: Set<string>; checks: number; processStartedAt?: number; now?: number },
  ): Promise<{ state: "live" | "idle" | "unknown"; tokens: string[] }> {
    const depth = chain.length - 1;
    if (depth >= MAX_DESCENDANT_DEPTH || !parentFiles.children.length) return { state: "idle", tokens: [] };
    if (budget.exceeded) return { state: "unknown", tokens: [] };
    const parentId = chain.at(-1)!, parentMtimes = mTimes(parentFiles.messages);
    const effectiveStop = Math.max(inheritedStop, latestStopNotice(parentInbox));
    const verified = getTerminalCache(`${rootId}/${chain.join("/")}`, new Set(parentFiles.children.map(f => f.name)));
    const tokens: string[] = [];
    let live = false, unknown = false;
    for (const entry of parentFiles.children) {
      if (signal.aborted) return { state: "unknown", tokens: [] };
      if (state.visited.has(entry.name)) continue;
      const stamp = entryStamp(entry);
      if (stamp !== undefined && verified.get(entry.name)?.stamp === stamp) { state.visited.add(entry.name); continue; }
      if (state.checks >= PROBE_CHILD_CAP || budget.exceeded) { unknown = true; break; }
      state.visited.add(entry.name);
      state.checks++;
      const rec = await text(entry, rootDir, signal, budget).catch(() => undefined);
      if (signal.aborted) return { state: "unknown", tokens: [] };
      if (rec === undefined) { unknown = true; continue; }
      if (terminalRecord(entry.name, rec)) { if (stamp !== undefined) verified.set(entry.name, { stamp, body: rec }); continue; }
      const nextChain = [...chain, entry.name];
      const obs = await observe(rootId, nextChain, rootDir, signal, budget).catch(() => undefined);
      if (signal.aborted) return { state: "unknown", tokens: [] };
      if (!obs) { unknown = true; continue; }
      const direct = evaluateDescendantChild({
        parentId, ancestorIds: [rootId, ...chain], parentMessages: parentInbox, parentMtimes, parentMessagesComplete: parentFiles.messagesComplete,
        inheritedStop, childId: entry.name, record: rec, inbox: obs.inbox, transcript: obs.files.transcript,
        step: Number.isFinite(obs.step) ? obs.step : undefined, wake: obs.wake, noTranscript: obs.noTranscript,
        processStartedAt: state.processStartedAt, now: state.now,
      });
      if (direct === "finished" || direct === "stopped") continue;
      if (direct === "live") { live = true; tokens.push(obs.token); continue; }
      if (direct === "unknown") { unknown = true; continue; }
      const nested = await descendantWork(rootId, rootDir, nextChain, obs.files, obs.inbox, effectiveStop, signal, budget, state);
      if (nested.state === "live") { live = true; tokens.push(obs.token, ...nested.tokens); }
      else if (nested.state === "unknown") unknown = true;
    }
    return { state: live ? "live" : unknown ? "unknown" : "idle", tokens };
  }
  async function plannerFinal(id: string, stepIndex: number, signal: AbortSignal) {
    if (!command || !isNativeId(id) || !Number.isSafeInteger(stepIndex) || stepIndex < 0) return false;
    try {
      return isTranscriptPlannerFinal(await transcript(id, signal), stepIndex);
    } catch {
      signal.throwIfAborted();
      return false;
    }
  }
  async function baseline(id: string, cwd: string, signal: AbortSignal, includeUser = false) {
    const r = await inbox(id, cwd, signal).catch(() => undefined);
    if (r) return capturePendingReplyBaseline(r.messages, r.files.transcript, r.receiptsUnavailable, includeUser);
  }
  async function pendingState(id: string, cwd: string, signal: AbortSignal, base?: PendingReplyBaseline, includeUser = false, since?: number) {
    const r = await inbox(id, cwd, signal).catch(() => undefined);
    if (!r) return { status: "unknown" as const };
    if (pendingReply(r.messages, r.files.transcript, since, r.receiptsUnavailable, base, includeUser))
      return { status: "pending" as const, transcript: r.files.transcript };
    const badMessage = [...r.messages].some(([k, v]) => k !== "read" && !decode(v));
    if (r.receiptsUnavailable || r.files.messagesOverLimit || !r.omittedAllRead || badMessage)
      return { status: "unknown" as const, transcript: r.files.transcript };
    return { status: "clear" as const, transcript: r.files.transcript };
  }
  async function pending(id: string, cwd: string, signal: AbortSignal, base?: PendingReplyBaseline, includeUser = false, since?: number) {
    return (await pendingState(id, cwd, signal, base, includeUser, since)).status === "pending";
  }
  let liveRound = 0;
  async function live(
    id: string, signal: AbortSignal, base?: PendingReplyBaseline,
    processStartedAt?: number, now?: number, released?: ReleasedCommands, since?: number,
  ) {
    if (!command || !read || !isNativeId(id)) return "idle" as const;
    const budget = createBudget();
    try {
      const files = await list(id, signal);
      if (!files || (files.swarm.members?.size ?? 0) > ROSTER_LIMIT) return "unknown" as const;
      const raw = await bytes(files.swarm.members, files.root, Infinity, signal);
      if (raw && raw.length > ROSTER_LIMIT) return "unknown" as const;
      if (raw) budget.charge(raw.length);
      const members = raw && decoder.decode(raw), swarmIds = childRosterIds(members), parkedSwarmIds = parkedMembers(members);
      const byName = new Map(files.children.map(f => [f.name, f]));
      const verified = getTerminalCache(id, new Set(byName.keys()));
      const unchecked = [...byName.keys()].filter(n => { const s = entryStamp(byName.get(n)!); return s === undefined || verified.get(n)?.stamp !== s; });
      const childPlan = prioritizeProbeChildren(unchecked, new Set(), swarmIds, PROBE_CHILD_CAP, liveRound++ * PROBE_CHILD_CAP);
      const children = await texts(childPlan.selected.map(n => byName.get(n)!), files.root, signal, budget, 3);
      for (const [name, body] of children) {
        const entry = byName.get(name), s = entry && entryStamp(entry);
        if (s !== undefined && terminalRecord(name, body)) verified.set(name, { stamp: s, body });
      }
      const full = hasLiveSwarmRoster(members) || aliveChildren(children).some(c => !swarmIds.has(c)) || pendingBackgroundTasks(files.transcript, new Map(), 0, released).length > 0;
      const canSummarizeParent = !files.messagesOverLimit && !files.omittedMessages.length;
      const obs = full
        ? await (async () => {
          if (canSummarizeParent) {
            const summary = await readParentInboxReports(id, files, signal, budget);
            const unreadObs = await unread(files, files.root, signal, budget);
            const merged = new Map(summary);
            for (const [k, v] of unreadObs.messages) merged.set(k, v);
            return { messages: merged, omittedAllRead: unreadObs.omittedAllRead, receiptsUnavailable: unreadObs.receiptsUnavailable };
          }
          const messages = await texts(files.messages, files.root, signal, budget, 3);
          return { messages, omittedAllRead: files.messagesComplete, receiptsUnavailable: files.receiptsUnavailable };
        })().catch(err => {
          if (budget.exceeded) throw err;
          return { messages: new Map<string, string>(), omittedAllRead: false, receiptsUnavailable: true };
        })
        : await unread(files, files.root, signal, budget);
      const { messages, receiptsUnavailable } = obs;
      const plan = prioritizeProbeChildren(idleInboxIds({ messages, members, children }), new Set(), swarmIds);
      const inboxes = new Map<string, ReadonlyMap<string, string> | undefined>(), steps = new Map<string, number>(), wakes = new Map<string, boolean>(), noTranscript = new Set<string>();
      const childTranscripts = new Map<string, string>(), childMessagesIncomplete = new Set<string>();
      const observed = new Map<string, { files: SessionFiles; inbox: ReadonlyMap<string, string> }>();
      await Promise.all(plan.selected.map(async c => {
        const r = await observe(id, [c], files.root, signal, budget).catch(() => undefined);
        inboxes.set(c, r?.inbox);
        if (r) {
          observed.set(c, { files: r.files, inbox: r.inbox });
          childTranscripts.set(c, r.files.transcript);
          if (r.files.messagesOverLimit || r.files.receiptsUnavailable || !r.files.messagesComplete) childMessagesIncomplete.add(c);
        }
        if (r && Number.isFinite(r.step)) steps.set(c, r.step);
        if (r?.wake !== undefined) wakes.set(c, r.wake);
        if (r?.noTranscript) noTranscript.add(c);
      }));
      signal.throwIfAborted();
      const msgMtimes = mTimes(files.messages), rootStop = latestStopNotice(messages);
      const childDescendantsLive = new Set<string>(), childDescendantsUnknown = new Set<string>();
      for (const [c, o] of observed) {
        const isParkedSwarm = parkedSwarmIds.has(c);
        if (swarmIds.has(c) && !isParkedSwarm || !o.files.children.length) continue;
        if (!isParkedSwarm && hasChildOpenWork(id, c, messages, o.inbox, msgMtimes, o.files.transcript, wakes.get(c))) continue;
        const step = steps.get(c), wake = wakes.get(c), noTr = noTranscript.has(c);
        if (isStoppedByNotice(rootStop, o.inbox, step, wake, false, now) || isStoppedByNotice(processStartedAt, o.inbox, step, wake, true, now, noTr)) continue;
        const res = await descendantWork(id, files.root, [c], o.files, o.inbox, rootStop, signal, budget, {
          visited: new Set([id, c]), checks: 0, processStartedAt, now,
        });
        signal.throwIfAborted();
        if (res.state === "live") { childDescendantsLive.add(c); break; }
        if (res.state === "unknown") childDescendantsUnknown.add(c);
      }
      const work = liveWorkAtIdle({
        parentId: id, messages, children, inboxes, members, transcript: files.transcript, receiptsUnavailable,
        messagesComplete: obs.omittedAllRead && !receiptsUnavailable, messagesOverLimit: files.messagesOverLimit,
        childSteps: steps, childUnreadWake: wakes, childNoTranscript: noTranscript,
        childTranscripts, childMessagesIncomplete,
        childDescendantsLive, childDescendantsUnknown, messageMtimes: msgMtimes, processStartedAt, now,
        releasedCommands: released, pendingReplySince: since,
      }, base, since);
      return work === "idle" && (plan.truncated || childPlan.truncated || budget.exceeded) ? "unknown" as const : work;
    } catch (err) {
      if (budget.exceeded) return "unknown" as const;
      throw err;
    }
  }
  let probeRound = 0;
  async function childWork(id: string, tracked: ChildRoster, signal: AbortSignal, processStartedAt?: number, now?: number) {
    const files = await list(id, signal);
    if (!files) return {};
    const budget = createBudget(), roster = files.swarm.members ? await rosterOf(files, signal, budget).catch(() => undefined) : undefined;
    const members = childRosterIds(roster), resting = restingMembers(roster);
    const eligible = new Set([...members].filter(c => c !== id && !resting.has(c)));
    const unresolvedIds = new Set([...tracked.values()].filter(c => c.status === "launched" || c.status === "running").flatMap(c => c.sessions));
    const trackedIds = new Set([...tracked.values()].filter(c => c.status !== "finished").flatMap(c => c.sessions));
    const offset = probeRound++ * PROBE_CHILD_CAP, byName = new Map(files.children.map(f => [f.name, f]));
    const records = new Map<string, string>(), failedChildren = new Set<string>(), inboxes = new Map<string, ReadonlyMap<string, string>>();
    const verified = getTerminalCache(id, new Set(byName.keys()));
    const unchecked: string[] = [];
    for (const [name, e] of byName) {
      const s = entryStamp(e), hit = s !== undefined ? verified.get(name) : undefined;
      if (hit && hit.stamp === s) records.set(name, hit.body);
      else unchecked.push(name);
    }
    const plan = prioritizeProbeChildren(unchecked, trackedIds, eligible, PROBE_CHILD_CAP, offset, unresolvedIds);
    const unlisted = prioritizeProbeChildren([...eligible].filter(c => !byName.has(c)), trackedIds, eligible, PROBE_CHILD_CAP, offset, unresolvedIds);
    const childSteps = new Map<string, number>(), childUnreadWake = new Map<string, boolean>(), childNoTranscript = new Set<string>(), childTranscripts = new Map<string, string>(), tokens = new Map<string, string>();
    const observed = new Map<string, { files: SessionFiles; inbox: ReadonlyMap<string, string> }>();
    const canReadReports = !files.messagesOverLimit && !files.omittedMessages.length;
    const reportFiles = files.messages.filter(f => f.name !== "read"), obs = new Map<string, Promise<void>>();
    let reportsTask: Promise<Map<string, string> | undefined> | undefined, truncated = unlisted.truncated;
    const inspect = (c: string) => {
      if (signal.aborted || obs.has(c)) return;
      if (obs.size >= PROBE_CHILD_CAP) { truncated = true; return; }
      if (canReadReports && reportFiles.length) reportsTask ??= readParentInboxReports(id, files, signal, budget).catch(() => undefined);
      obs.set(c, (async () => {
        const r = budget.exceeded ? undefined : await observe(id, [c], files.root, signal, budget).catch(() => undefined);
        if (!r) { failedChildren.add(c); return; }
        inboxes.set(c, r.inbox);
        observed.set(c, { files: r.files, inbox: r.inbox });
        childTranscripts.set(c, r.files.transcript);
        if (Number.isFinite(r.step)) childSteps.set(c, r.step);
        if (r.wake !== undefined) childUnreadWake.set(c, r.wake);
        if (r.noTranscript) childNoTranscript.add(c);
        tokens.set(c, r.token);
      })());
    };
    for (const c of unlisted.selected) inspect(c);
    const lim = plan.selected.length > 3 ? slots(3) : undefined;
    await Promise.all(plan.selected.map(async c => {
      const e = byName.get(c)!;
      const raw = await (lim ? lim(() => text(e, files.root, signal, budget), signal) : text(e, files.root, signal, budget)).catch(() => undefined);
      if (raw === undefined) { failedChildren.add(c); if (eligible.has(c)) inspect(c); return; }
      records.set(c, raw);
      if (terminalRecord(c, raw)) {
        const s = entryStamp(e);
        if (s !== undefined) verified.set(c, { stamp: s, body: raw });
        return;
      }
      if (eligible.has(c) || !members.has(c) && aliveChildren(new Map([[c, raw]])).length) inspect(c);
    }));
    const reports = reportsTask ? await reportsTask : obs.size > 0 && canReadReports ? new Map<string, string>() : undefined;
    if (obs.size) await Promise.all(obs.values());
    if (signal.aborted) return {};
    const msgMtimes = mTimes(files.messages), rootStop = reports ? latestStopNotice(reports) : -Infinity;
    const childDescendantsLive = new Set<string>(), childDescendantsUnknown = new Set<string>();
    if (reports) for (const [c, o] of observed) {
      if (members.has(c) || !o.files.children.length || hasChildOpenWork(id, c, reports, o.inbox, msgMtimes, o.files.transcript, childUnreadWake.get(c))) continue;
      const step = childSteps.get(c), wake = childUnreadWake.get(c), noTr = childNoTranscript.has(c);
      if (isStoppedByNotice(rootStop, o.inbox, step, wake, false, now) || isStoppedByNotice(processStartedAt, o.inbox, step, wake, true, now, noTr)) continue;
      const res = await descendantWork(id, files.root, [c], o.files, o.inbox, rootStop, signal, budget, {
        visited: new Set([id, c]), checks: 0, processStartedAt, now,
      });
      if (signal.aborted) return {};
      if (res.state === "live") {
        childDescendantsLive.add(c);
        if (res.tokens.length) tokens.set(c, [tokens.get(c), ...res.tokens].filter(Boolean).sort().join(","));
      } else if (res.state === "unknown") {
        childDescendantsUnknown.add(c);
      }
    }
    const children = reconcileChildren(id, tracked, reports, records, inboxes, roster, {
      messageMtimes: msgMtimes, processStartedAt, childSteps, childUnreadWake, childNoTranscript, childTranscripts,
      childDescendantsLive, childDescendantsUnknown, failedChildren,
      reportsFailed: reportsTask !== undefined && !reports, budgetExceeded: plan.truncated || truncated || budget.exceeded, now,
    });
    const running = new Set([...children.values()].filter(c => c.status === "running").flatMap(c => c.sessions));
    return { children, token: [...tokens].filter(([c]) => running.has(c)).map(([, v]) => v).sort().join("|") };
  }
  async function swarmProgress(id: string, signal = new AbortController().signal, processStartedAt?: number): Promise<SwarmProbe> {
    if (!command || !isNativeId(id)) return { status: "unknown" };
    const raw = await call(`${id} @`, signal).catch(() => null), parent = raw === null ? undefined : parseSessionFiles(raw, id);
    if (!parent) return { status: "unknown" };
    if (!parent.swarm.members) return { status: "idle" };
    if (!read || parent.swarm.members.size > ROSTER_LIMIT) return { status: "unknown" };
    const readRoster = async () => {
      const body = await rosterOf(parent, signal).catch(() => undefined);
      if (body === undefined) return;
      const doc = decode(body);
      if (!doc) return;
      if (doc.members !== undefined) {
        const rows = fields(doc.members);
        if (!rows || Object.values(rows).some(v => !fields(v))) return;
      }
      return body;
    };
    const hasIncompleteLiveMember = (body: string) => {
      const rows = fields(decode(body)?.members);
      if (!rows) return false;
      return Object.entries(rows).some(([name, entry]) => {
        const m = fields(entry);
        if (!m || name === "coordinator" || m.role === "coordinator") return false;
        if (m.killed === true || /^(?:KILLED|STOPPED)$/.test(String(m.phase ?? "")) || /^(?:KILLED|STOPPED)$/.test(String(m.desired_state ?? ""))) return false;
        return typeof m.conversation_id !== "string" || !isNativeId(m.conversation_id);
      });
    };
    const rosterBefore = await readRoster();
    if (rosterBefore === undefined) return { status: "unknown" };
    let unknown = hasIncompleteLiveMember(rosterBefore);
    const workingBefore = workingSwarmMembers(rosterBefore);
    const liveMembers = liveSwarmMembers(rosterBefore).filter(c => c !== id).sort();
    if (!liveMembers.length) return unknown ? { status: "unknown" } : { status: "idle" };
    const truncated = liveMembers.length > SWARM_MAX_MEMBERS;
    const candidates = liveMembers.slice(0, SWARM_MAX_MEMBERS);
    const checkedIds = new Set(candidates);
    const workers = (await Promise.all(candidates.map(async c => {
      const row = await call(`${id} @${c}`, signal).catch(() => null);
      if (row === null) { unknown = true; return; }
      const parsed = parseSessionFiles(row, id), tr = parsed ?? parseSessionTranscript(row);
      if (!tr || tr.root !== parent.root) { unknown = true; return; }
      const file = parsed?.children.find(e => e.name === c);
      if (file) {
        const rec = await text(file, parent.root, signal).catch(() => undefined);
        if (rec !== undefined && terminalRecord(c, rec, false)) return;
      }
      if (tr.transcriptBytes === undefined) { unknown = true; return; }
      return { id: c, bytes: tr.transcriptBytes, prog: swarmWorkerProgress(tr.transcript, processStartedAt) };
    }))).filter(e => e !== undefined);
    if (signal.aborted) return { status: "unknown" };
    const rosterAfter = await readRoster();
    if (rosterAfter === undefined || hasIncompleteLiveMember(rosterAfter)) unknown = true;
    const workingAfter = workingSwarmMembers(rosterAfter);
    const liveAfter = liveSwarmMembers(rosterAfter).filter(c => c !== id);
    if (liveAfter.some(c => !checkedIds.has(c)) || [...workingAfter].some(c => !checkedIds.has(c))) unknown = true;
    let parentStopTask: Promise<number> | undefined, lazyBudget: Budget | undefined;
    const getParentStop = () => parentStopTask ??= (async () => {
      const pf = await list(id, signal);
      if (!pf || pf.root !== parent.root || !pf.messages.length) return -Infinity;
      lazyBudget ??= createBudget();
      return latestStopNotice(await texts(pf.messages, pf.root, signal, lazyBudget, 3));
    })().catch(() => -Infinity);
    const isStoppedCanceledWorker = async (c: string, lastStepTime: number | undefined) => {
      if (lastStepTime === undefined) return false;
      const stop = await getParentStop();
      if (!Number.isFinite(stop)) return false;
      const cf = await list(id, signal, c).catch(() => undefined);
      if (!cf || cf.root !== parent.root) return false;
      lazyBudget ??= createBudget();
      const box = cf.messages.length ? await texts(cf.messages, parent.root, signal, lazyBudget, 3).catch(() => undefined) : new Map<string, string>();
      if (!box) return false;
      return isStoppedByNotice(stop, box, lastStepTime, unreadWake(cf, box), false);
    };
    const tokens = new Map<string, string>();
    let holdsDeadline = false;
    for (const { id: c, bytes, prog } of workers) {
      const working = workingBefore.has(c) || workingAfter.has(c);
      if (working && prog.lastStepCanceled && await isStoppedCanceledWorker(c, prog.lastStepTime)) continue;
      if (working || prog.hasRunningCommand || prog.hasUntimedRunningCommand) tokens.set(c, `${bytes}:${prog.lastStepIndex}`);
      if (prog.hasRunningCommand || working && prog.hasOpenToolCall) holdsDeadline = true;
    }
    if (signal.aborted) return { status: "unknown" };
    if (tokens.size || holdsDeadline) return { status: "active", activity: { tokens, holdsDeadline } };
    return unknown || truncated ? { status: "unknown" } : { status: "idle" };
  }
  async function readChildSteps(id: string, calls: ReadonlySet<string>, signal: AbortSignal) {
    const steps = new Map<string, Step[]>();
    if (!command) return steps;
    const parent = await list(id, signal);
    if (!parent) throw unavailable();
    if (!parent.children.length) return steps;
    const parentMtimes = mTimes(parent.messages);
    const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
    let box: Promise<Map<string, string>> | undefined, rosterTask: Promise<string | undefined> | undefined;
    try {
      const results = await Promise.all(parent.children.map(async file => {
        const c = file.name, l = await list(id, sig, c);
        if (l?.root !== parent.root) throw unavailable("child ");
        if (!l.transcript) return;
        const launchMsgs = await texts(l.messages, l.root, sig), launch = childLaunches(id, launchMsgs).find(r => calls.has(r.id));
        if (!launch) return;
        let done = false, rosterText: string | undefined;
        try {
          rosterText = await (rosterTask ??= rosterOf(parent, sig));
          if (childRosterIds(rosterText).has(c)) done = deadMembers(rosterText).has(c) || terminalRecord(c, await text(file, parent.root, sig), false);
          else {
            const reports = await (box ??= !parent.messagesOverLimit && !parent.omittedMessages.length
              ? readParentInboxReports(id, parent, sig)
              : texts(parent.messages, parent.root, sig));
            done = childTranscriptFinalized(id, c, await text(file, parent.root, sig), reports, launchMsgs, parentMtimes, l.transcript, unreadWake(l, launchMsgs));
          }
        } catch { sig.throwIfAborted(); }
        const wantedFull = cutEditStepIndices(l.transcript);
        const fullSteps = wantedFull.size ? await readFullTranscriptSteps(parent.root, c, wantedFull, sig) : undefined;
        const rows = transcriptSteps(l.transcript, c, launch.prompt, done, (l.transcriptBytes ?? 0) > TRANSCRIPT_TAIL_LIMIT, fullSteps);
        if (!rows.length) return;
        const model = rosterModels(rosterText).get(c) ?? latestPlannerModel(l.transcript);
        return {
          id: launch.id,
          rows: [{ kind: "notice" as const, severity: "info" as const, title: copy.activity.childSteps, ...(model && { description: model }) }, ...rows],
        };
      }));
      for (const res of results) if (res) steps.set(res.id, [...(steps.get(res.id) ?? []), ...res.rows]);
      return steps;
    } catch (err) {
      batch.abort();
      throw err;
    }
  }
  async function readSwarmSteps(id: string, signal = new AbortController().signal): Promise<Step[]> {
    signal.throwIfAborted();
    if (!command || !read || !isNativeId(id)) return [];
    const parent = await list(id, signal);
    if (!parent) throw unavailable();
    if (!parent.swarm.members) return [];
    const [roster, board] = await Promise.all([
      rosterOf(parent, signal),
      bytes(parent.swarm.board, parent.root, BOARD_LIMIT, signal),
    ]);
    if (!roster) return [];
    const members = (JSON.parse(roster) as Json | null)?.members;
    if (!members || typeof members !== "object") return [];
    const briefs = new Map<string, string>();
    if (board) {
      const clipped = board.length > ROSTER_LIMIT, tail = decoder.decode(board.subarray(Math.max(0, board.length - ROSTER_LIMIT)));
      const start = clipped ? tail.indexOf("\n") : -1;
      for (const line of (clipped && start < 0 ? "" : tail.slice(start + 1)).split("\n")) {
        const row = decode(line), m = row?.kind === "brief" && typeof row.text === "string" ? /^@([a-z0-9][a-z0-9_-]{0,23})\b\s*(.*)$/is.exec(row.text.trim()) : null;
        if (m?.[1] && !briefs.has(m[1])) briefs.set(m[1], m[2]!.trim());
      }
    }
    const support = /^(?:narrator|monitor)(?:-\d+)?$/i, ended = deadMembers(roster);
    const workers: { name: string; c: string; entry: Json }[] = [];
    for (const [name, raw] of Object.entries(members)) {
      const entry = fields(raw), role = typeof entry?.role === "string" ? entry.role : "", c = entry?.conversation_id;
      if (typeof c !== "string" || !isNativeId(c) || name === "coordinator" || role === "coordinator" || support.test(name) || support.test(role)) continue;
      workers.push({ name, c, entry: entry! });
      if (workers.length >= SWARM_MAX_MEMBERS) break;
    }
    if (!workers.length) return [];
    const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
    try {
      const results = await Promise.all(workers.map(async ({ name, c, entry }) => {
        const rawText = await call(`${id} ~${c}\n`, sig), l = rawText === null ? undefined : parseSessionTranscript(rawText);
        if (l?.root !== parent.root) throw unavailable("swarm ");
        const wantedFull = cutEditStepIndices(l.transcript);
        const fullSteps = wantedFull.size ? await readFullTranscriptSteps(parent.root, c, wantedFull, sig) : undefined;
        const brief = briefs.get(name) ?? "", rows = transcriptSteps(l.transcript, c, brief, ended.has(c), (l.transcriptBytes ?? 0) > TRANSCRIPT_TAIL_LIMIT, fullSteps);
        if (!rows.length) return [];
        const model = rosterModel(entry) ?? latestPlannerModel(l.transcript);
        return [{ kind: "notice" as const, severity: "info" as const, title: model ? `${name} (${model})` : name, ...(brief && { description: cut(brief, 400) }) }, ...rows];
      }));
      return results.flat();
    } catch (err) {
      batch.abort();
      throw err;
    }
  }
  return { list, transcript, baseline, pending, pendingState, plannerFinal, live, childWork, swarmProgress, readChildSteps, readSwarmSteps };
}

export type SessionFilesReader = ReturnType<typeof createReader>;
export const SessionFilesReader = function SessionFilesReader(this: object, command?: Command, read?: Reader) {
  return Object.setPrototypeOf(createReader(command, read), Object.getPrototypeOf(this));
} as unknown as new (command?: Command, read?: Reader) => SessionFilesReader;
