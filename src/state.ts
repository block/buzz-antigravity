import { AgyError, DiskFullError, isCrashLogCandidate } from "./acp";
import { STORAGE_KEYS, usesBrowser, withSignal } from "./config";
import { copy } from "./copy";
import type { Store } from "./host";
import { isCrashLogDiskFull } from "./provider-error";
import { fields } from "./tools";

export * from "./work";
export * from "./provider-error";
export * from "./child-transcript";

export const ONE_DATA_FOLDER_PER_CONVERSATION = true;
export const MAX_MESSAGES = 8192, MAX_INBOX_DIR = 16384, MAX_CHILDREN = 1024, SWARM_MAX_MEMBERS = 32;
export const PROBE_CHILD_CAP = 64, PROBE_BYTE_BUDGET = 8 * 1024 * 1024;
const MAX_FILE = 1048576, MAX_BYTES = 134217728, encoder = new TextEncoder();
const SLOT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const EPHEMERAL_PATH = /^sessions\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MAX_PENDING_EPHEMERAL = 64;
export function parsePendingEphemeral(raw: string | null | undefined) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && EPHEMERAL_PATH.test(item)) {
        seen.add(item);
        if (seen.size >= MAX_PENDING_EPHEMERAL) break;
      }
    }
    return [...seen];
  } catch { return []; }
}
const FM_RE = /^FM \d{1,18} \d{1,18}(?:\.\d{1,9})? [A-Za-z0-9._-]+\.json$/;
const NATIVE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const UUID_V4_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const SLOT_LINE_RE = /^slot (.+)$/;
const ROOT_OK_RE = /\/buzz-antigravity\/(?:antigravity-acp|sessions\/[a-f0-9-]{36})$/;
const ROOT_BAD_RE = /(?:^|\/)\.\.?(?:\/|$)|[\r\0]/;
const T_MARKER_RE = /^T(?: \d{1,18})?$/;
const CURSOR_RE = /^P ((?!\.)[A-Za-z0-9._-]{1,255}\.json)$/;
const SHORT_ROW_RE = /^(FS|FM) (\d{1,18}) (\d{1,18}(?:\.\d{1,9})?) ([A-Za-z0-9._-]+)\.json$/;
const FULL_ROW_RE = /^F (\d{1,18}) (?:(\d{1,18}(?:\.\d{1,9})?) )?(.+)$/;
const SUB_ROW_RE = /^(messages|subagents)\/([A-Za-z0-9._-]+)\.json$/;
const CRASH_LOG_TIMEOUT_MS = 2000;
export const isNativeId = (id: string) => NATIVE_ID_RE.test(id);
export const lines = (input: string) => input.trimEnd().split("\n");
export function lastLine(text: string) {
  let end = text.length;
  while (end > 0) {
    const ch = text.charCodeAt(end - 1);
    if (ch === 10 || ch === 13 || ch === 32 || ch === 9 || ch === 11 || ch === 12 || ch >= 0x85 && /\s/.test(text[end - 1]!)) end--;
    else break;
  }
  if (end === 0) return "";
  return text.slice(text.lastIndexOf("\n", end - 1) + 1, end);
}
export const decode = (input?: string) => { try { return fields(JSON.parse(input?.replace(/^\uFEFF/, "") ?? "")); } catch { return; } };
export const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function hexNibble(ch: number) {
  if (ch >= 48 && ch <= 57) return ch - 48;
  const lower = ch | 32;
  return lower >= 97 && lower <= 102 ? lower - 87 : -1;
}
export function fromHex(hex: unknown) {
  if (typeof hex !== "string" || hex.length < 2 || hex.length > 32768 || (hex.length & 1) !== 0) return;
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0, j = 0; i < hex.length; i += 2, j++) {
    const hi = hexNibble(hex.charCodeAt(i)), lo = hexNibble(hex.charCodeAt(i + 1));
    if (hi < 0 || lo < 0) return;
    out[j] = (hi << 4) | lo;
  }
  return out;
}

export function proto(bytes: Uint8Array, partial = false) {
  let off = 0;
  const found: [number, Uint8Array][] = [];
  function readInt() {
    let v = 0;
    for (let shift = 0; shift < 64; shift += 7) {
      const b = bytes[off++];
      if (b === undefined) throw new Error("Truncated varint");
      v += (b & 127) * 2 ** shift;
      if (!(b & 128)) return v;
    }
    throw new Error("Overlong varint");
  }
  try {
    while (off < bytes.length) {
      const key = readInt(), wire = key & 7;
      if (wire === 0) readInt();
      else if (wire === 1) off += 8;
      else if (wire === 5) off += 4;
      else if (wire === 2) {
        const len = readInt(), end = off + len;
        if (end <= bytes.length || partial && off < bytes.length) found.push([Math.floor(key / 8), bytes.subarray(off, end)]);
        off = end;
      } else throw new Error("Unsupported wire type");
    }
    if (off > bytes.length) throw new Error("Truncated field");
  } catch (err) { if (!partial) throw err; }
  return found;
}
export const protoValues = (bytes: Uint8Array, field: number, partial = false) =>
  proto(bytes, partial).filter(([k]) => k === field).map(([, v]) => v);

export type DataFolder = { kind: "shared" } | { kind: "session" | "disposable"; id: string };
export type LaunchPlan = { folder: DataFolder; clear: boolean; move?: { session: string; paths: readonly string[] }; bound: readonly string[]; ephemeral?: boolean };
export type HeldFolder = { folder: DataFolder; bound: Set<string>; ephemeral?: boolean };
export const shouldReleaseFolder = (held?: HeldFolder) =>
  !!held && (held.folder.kind === "disposable" || held.folder.kind === "session" && (!!held.ephemeral || !held.bound.size));
export type AccountFlow = "sign-in" | "sign-out" | "refresh";
const CLEAR_FILES = ["jetbox_summaries_proto.pb", "conversation_summaries.db", "conversation_summaries.db-wal", "conversation_summaries.db-shm", "conversation_summaries.db-journal", "cache/conversation_metadata.json"];
export const dataFolderPath = (f: DataFolder) => f.kind === "shared" ? "antigravity-acp" : `${f.kind === "session" ? "sessions" : "disposable"}/${f.id}`;
export async function upgradeDiskFull(
  setupFolder: ((input: string) => Promise<string | null>) | undefined,
  folder: DataFolder | undefined,
  err: unknown,
  signal?: AbortSignal,
  helper = false,
) {
  if (!setupFolder || signal?.aborted || !isCrashLogCandidate(err)) return err;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(new Error("crash-log timeout")), CRASH_LOG_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
  const path = `${helper ? "helper/" : ""}${dataFolderPath(folder ?? { kind: "shared" })}`;
  try {
    const out = await withSignal(setupFolder(`crash-log\n${path}\n`).catch(() => null), combined);
    return isCrashLogDiskFull(out) ? new DiskFullError() : err;
  } catch {
    return err;
  } finally {
    clearTimeout(timer);
  }
}
export const processConversation = (enabled: boolean, key?: string) => enabled ? key : undefined;
export const withDataFolder = (args: string[], folder?: DataFolder) => {
  const at = folder ? args.indexOf("--app-data-dir") : -1;
  return at < 0 ? args : args.map((a, i) => i === at + 1 ? dataFolderPath(folder!) : a);
};
export const mcpWaitMode = (enabled: boolean, id: string) => enabled ? `mcp ${id}` : "mcp";
const req = (...parts: string[]) => parts.join("\n") + "\n";
export function profileRequest(plan?: LaunchPlan) {
  if (!plan) return "";
  const p = dataFolderPath(plan.folder);
  return (plan.folder.kind === "shared" ? "" : req(`open ${p}`)) + (plan.clear ? CLEAR_FILES.map(f => req(`clear ${p} ${f}`)).join("") : "");
}
export const mayClear = (closes: readonly { rejected: boolean; exited: boolean }[]) => closes.every(c => c.exited && !c.rejected);
const dbPaths = (id: string) => [".db", ".db-wal", ".db-shm", ".db-journal", ".meta"].map(e => `conversations/${id}${e}`);

function launchedIds(hex: unknown) {
  const bytes = fromHex(hex);
  if (!bytes) return [];
  try {
    const payload = protoValues(bytes, 143)[0];
    if (!payload) return [];
    const ids = protoValues(payload, 10).map(r => { const b = protoValues(r, 1)[0]; return b ? utf8.decode(b) : ""; });
    return ids.every(isNativeId) ? ids : [];
  } catch { return []; }
}
function persistedChildren(rows: string[], parent: string) {
  const ids: string[] = [], swarm: string[] = [], steps: string[] = [];
  for (const row of rows) {
    if (row === "TRUNC") return;
    if (row.startsWith("S ")) ids.push(row.slice(2));
    else if (row.startsWith("W ")) {
      const roster = decode(row.slice(2));
      if (!roster) return;
      if (roster.members === undefined) continue;
      const members = fields(roster.members);
      if (!members) return;
      for (const m of Object.values(members)) {
        const v = fields(m);
        if (!v) return;
        if (typeof v.conversation_id === "string") swarm.push(v.conversation_id);
      }
    } else steps.push(row);
  }
  const payload = steps.join("\n").trim();
  let saved: unknown;
  try { saved = payload ? JSON.parse(payload) : []; } catch { return; }
  if (!Array.isArray(saved) || saved.some(r => fields(r)?.h === "TRUNC")) return;
  return [...new Set([...saved.flatMap(r => launchedIds(fields(r)?.h)), ...ids, ...swarm].filter(id => id !== parent && isNativeId(id)))];
}

type EphemeralStore = Pick<Store, "get" | "set" | "remove">;
function createDataFolders(command: (input: string) => Promise<string | null>, store?: EphemeralStore) {
  const run = (input: string) => command(input).catch(() => null);
  const fresh = () => ({ kind: "session" as const, id: crypto.randomUUID() });
  const readFailed = () => new Set(parsePendingEphemeral(store?.get(STORAGE_KEYS.ephemeralFolders)));
  const writeFailed = (set: Set<string>) => {
    if (!store) return;
    while (set.size > MAX_PENDING_EPHEMERAL) {
      const oldest = set.values().next().value;
      if (!oldest) break;
      set.delete(oldest);
    }
    try {
      if (set.size) store.set(STORAGE_KEYS.ephemeralFolders, JSON.stringify([...set]));
      else store.remove(STORAGE_KEYS.ephemeralFolders);
    } catch (err) { console.warn("Antigravity could not save pending ephemeral folders:", err); }
  };
  return {
    async conversation(saved?: string, ephemeral = false): Promise<LaunchPlan> {
      if (ephemeral) {
        const folder = fresh();
        if (await run(req("ephemeral", folder.id)) === null) throw new AgyError(copy.error.profileFailed);
        return { folder, clear: false, bound: [], ephemeral: true };
      }
      if (saved === undefined) return { folder: fresh(), clear: false, bound: [] };
      const out = await run(req("children", saved));
      if (out === null) throw new AgyError(copy.error.reopenFailed);
      const [head, ...rest] = out.replace(/\n$/, "").split("\n"), slot = head?.match(SLOT_LINE_RE)?.[1];
      if (slot && SLOT_ID.test(slot) && !rest.length) return { folder: { kind: "session", id: slot }, clear: true, bound: [saved] };
      if (head === "absent" && !rest.length) return { folder: fresh(), clear: false, bound: [] };
      const children = head === "shared" ? persistedChildren(rest, saved) : undefined;
      if (!children) throw new AgyError(copy.error.reopenStartFresh);
      const folder = { kind: "session" as const, id: crypto.randomUUID() };
      const paths = [saved, ...children].flatMap(id => [...dbPaths(id), `annotations/${id}.pbtxt`, `brain/${id}`]);
      const input = req("move", saved, folder.id, ...paths);
      if (encoder.encode(input).length > 65536) throw new AgyError(copy.error.reopenStartFresh);
      if (await run(input) !== "bound\n") throw new AgyError(copy.error.reopenFailed);
      return { folder, clear: false, move: { session: saved, paths }, bound: [saved] };
    },
    account(flow: AccountFlow, method: string): LaunchPlan {
      const shared = flow === "sign-out" || flow === "sign-in" && usesBrowser(method);
      return { folder: shared ? { kind: "shared" } : { kind: "disposable", id: crypto.randomUUID() }, clear: shared, bound: [] };
    },
    async bind({ folder, bound }: HeldFolder, sessionId: string) {
      if (folder.kind !== "session" || bound.has(sessionId)) return;
      bound.add(sessionId);
      if (await run(req("bind", sessionId, folder.id)) !== null) return;
      bound.delete(sessionId);
      throw new AgyError(copy.error.profileFailed);
    },
    async release(held?: HeldFolder) {
      if (!shouldReleaseFolder(held)) return;
      const path = dataFolderPath(held!.folder);
      const ok = await run(req("drop", path)) !== null;
      if (held!.ephemeral) {
        const failed = readFailed();
        if (ok) {
          if (failed.delete(path)) writeFailed(failed);
        } else if (!failed.has(path)) {
          failed.add(path);
          writeFailed(failed);
        }
      }
    },
    async sweep() {
      for (const path of readFailed()) {
        if (await run(req("drop", path)) !== null) {
          const failed = readFailed();
          if (failed.delete(path)) writeFailed(failed);
        }
      }
      await run(req("sweep"));
    },
  };
}
export type DataFolders = ReturnType<typeof createDataFolders>;
export const DataFolders = function DataFolders(this: object, command: (input: string) => Promise<string | null>, store?: EphemeralStore) {
  return Object.setPrototypeOf(createDataFolders(command, store), Object.getPrototypeOf(this));
} as unknown as new (command: (input: string) => Promise<string | null>, store?: EphemeralStore) => DataFolders;

export function ownedProbeFiles(output: string | null | undefined, sessionId: string, folder: string) {
  if (!UUID_V4_RE.test(sessionId)) return [];
  const sep = output?.indexOf("\n") ?? -1, kind = sep < 0 ? output : output?.slice(0, sep), payload = sep < 0 ? "" : output!.slice(sep + 1);
  let owned = kind === "meta" && decode(payload)?.cwd === folder;
  if (kind === "db") {
    try {
      const v = JSON.parse(payload), bytes = Array.isArray(v) && v.length === 1 ? fromHex(fields(v[0])?.h) : undefined;
      if (bytes) {
        let owner: string | undefined;
        const locs: string[] = [];
        for (const [k, val] of proto(bytes)) {
          if (k === 6 && !owner) owner = utf8.decode(val).trim() || undefined;
          if (k === 7 || k === 1) for (const uri of k === 7 ? [val] : protoValues(val, 1)) { const p = utf8.decode(uri).trim(); if (p) locs.push(p); }
        }
        owned = (!owner || owner === sessionId) && locs.length > 0 && locs.every(raw => {
          const u = new URL(raw);
          return u.protocol === "file:" && !u.hostname && !/%2f/i.test(u.pathname) && decodeURIComponent(u.pathname) === folder;
        });
      }
    } catch { owned = false; }
  }
  return owned ? [...dbPaths(sessionId), `brain/${sessionId}`, `annotations/${sessionId}.pbtxt`] : [];
}

function parsedMcpServers(config: string) {
  const entries = Object.entries(fields(decode(config)?.mcpServers) ?? {});
  const out: [string, boolean][] = [];
  for (const [name, v] of entries) {
    const s = fields(v);
    if (!s || s.disabled !== undefined && typeof s.disabled !== "boolean") return [];
    out.push([name, s.disabled !== true]);
  }
  return out;
}
export const mcpServerNames = (config: string) => parsedMcpServers(config).filter(([, on]) => on).map(([name]) => name);
export const hasUserBuzzMcp = (config: string) => parsedMcpServers(config).some(([name]) => name === "buzz");

export type SessionFile = { path: string; size: number };
type NamedFile = { path: string; name: string; size?: number; mtimeMs?: number };
export type SessionFiles = {
  transcript: string; root: string; transcriptBytes?: number;
  messages: readonly NamedFile[]; children: readonly NamedFile[];
  omittedMessages: readonly string[]; messagesComplete: boolean; messagesOverLimit: boolean;
  receiptsUnavailable: boolean; swarm: { members?: SessionFile; board?: SessionFile };
};
function splitListing(text: string) {
  let pos = 0, head: string | undefined;
  const len = text.length, body: string[] = [];
  while (pos < len) {
    const nl = text.indexOf("\n", pos), end = nl < 0 ? len : nl;
    const line = text.slice(pos, end).trim();
    const next = nl < 0 ? len : nl + 1;
    if (!line) { pos = next; continue; }
    if (head === undefined) {
      head = line;
      const root = head.startsWith("R /") ? head.slice(2) : "";
      if (!ROOT_OK_RE.test(root) || ROOT_BAD_RE.test(root)) return;
      pos = next;
      continue;
    }
    if (T_MARKER_RE.test(line)) {
      const rest = next < len ? text.slice(next).trim() : "";
      return {
        head, root: head.slice(2), body, trailer: rest ? `${line}\n${rest}` : line, transcript: rest,
        transcriptBytes: line.startsWith("T ") ? Number(line.slice(2)) : undefined,
      };
    }
    body.push(line);
    pos = next;
  }
  if (head === undefined) return;
  return { head, root: head.slice(2), body, trailer: "", transcript: "", transcriptBytes: undefined };
}
const cursor = (row: string) => CURSOR_RE.exec(row)?.[1];
export function sessionFilesCursor(text: string) {
  const m = splitListing(text)?.body.filter(r => r.startsWith("P "));
  if (m?.length === 1) return cursor(m[0]!);
}
export function mergeSessionFilesPages(pages: readonly string[], truncated = false) {
  const first = pages[0], l = first === undefined ? undefined : splitListing(first);
  if (!l) return;
  const { head, root, body, trailer } = l, markers = body.filter(r => r.startsWith("P "));
  if (pages.length === 1 && !markers.length) return first;
  if (markers.length !== 1 || pages.length === 1 && !truncated) return;
  let prev = cursor(markers[0]!);
  if (!prev) return;
  const added: string[] = [];
  let overflow = pages.length === 1;
  for (let i = 1; i < pages.length; i++) {
    const [hdr, ...rows] = lines(pages[i]!);
    if (hdr !== `R ${root}`) return;
    let next: string | undefined;
    for (const row of rows) {
      if (overflow || next !== undefined) return;
      if (FM_RE.test(row)) added.push(row);
      else if (row === "M") overflow = true;
      else { next = cursor(row); if (!next || next <= prev) return; }
    }
    if (i < pages.length - 1 && !next) return;
    if (next) { if (i === pages.length - 1) { if (!truncated) return; overflow = true; } prev = next; }
  }
  return req(head, ...body.flatMap(r => r === markers[0] ? [...added, ...(overflow ? ["M"] : [])] : [r]), ...(trailer ? [trailer] : []));
}
export function parseSessionTranscript(text: string) {
  const l = splitListing(text);
  return l && { root: l.root, transcript: l.transcript, transcriptBytes: l.transcriptBytes };
}
function mtime(v?: string) {
  if (!v) return;
  const dot = v.indexOf(".");
  const ms = Number(dot < 0 ? v : v.slice(0, dot)) * 1000;
  if (Number.isSafeInteger(ms)) return ms + (dot < 0 ? 0 : Number(v.slice(dot + 1).padEnd(9, "0")) / 1e6);
}
export function parseSessionFiles(text: string, parent: string, child?: string): SessionFiles | undefined {
  if (!isNativeId(parent) || child !== undefined && !isNativeId(child)) return;
  const l = splitListing(text);
  if (!l) return;
  const { root, transcript, transcriptBytes } = l, base = `brain/${child ?? parent}/.system_generated/`, basePath = `${root}/${base}`;
  const inbox: (NamedFile & { size: number })[] = [], children: NamedFile[] = [], seen = new Set<string>(), swarm: SessionFiles["swarm"] = {};
  let used = 0, overflow = false;
  for (const row of l.body) {
    if (!child && row === "M" && !overflow) { overflow = true; continue; }
    const short = SHORT_ROW_RE.exec(row);
    if (short) {
      const isSub = short[1] === "FS", name = short[4]!;
      if (name === "." || name === "..") return;
      const sub = `${isSub ? "subagents" : "messages"}/${name}.json`;
      if (seen.has(sub)) return;
      seen.add(sub);
      const size = Number(short[2]), mtimeMs = mtime(short[3]), path = `${basePath}${sub}`;
      if (!isSub) inbox.push({ name, path, size, ...(mtimeMs !== undefined && { mtimeMs }) });
      else { if (!isNativeId(name) || size > MAX_FILE) return; children.push({ name, path, size, ...(mtimeMs !== undefined && { mtimeMs }) }); used += size; }
      continue;
    }
    const full = FULL_ROW_RE.exec(row);
    if (!full) return;
    const rel = full[3]!;
    if (!rel.startsWith(base)) return;
    const sub = rel.slice(base.length);
    if (seen.has(sub)) return;
    seen.add(sub);
    const size = Number(full[1]), mtimeMs = mtime(full[2]), path = `${root}/${rel}`;
    if (!child && (sub === "swarm/members.json" || sub === "swarm/board.jsonl")) { swarm[sub.endsWith(".json") ? "members" : "board"] = { path, size }; continue; }
    const m = SUB_ROW_RE.exec(sub), name = m?.[2];
    if (!name || name === "." || name === "..") return;
    if (m![1] === "messages") inbox.push({ name, path, size, ...(mtimeMs !== undefined && { mtimeMs }) });
    else { if (!isNativeId(name) || size > MAX_FILE) return; children.push({ name, path, size, ...(mtimeMs !== undefined && { mtimeMs }) }); used += size; }
  }
  if (children.length > MAX_CHILDREN || used > MAX_BYTES) return;
  const receipts = inbox.find(f => f.name === "read"), count = inbox.length - Number(!!receipts), limit = child ? MAX_MESSAGES : MAX_INBOX_DIR;
  overflow ||= count > limit;
  if (child && overflow) return;
  const receiptsFit = !!receipts && receipts.size <= MAX_FILE && used + receipts.size <= MAX_BYTES;
  if (receiptsFit) used += receipts.size;
  const messages: NamedFile[] = [], omittedMessages: string[] = [];
  let included = 0;
  for (const file of inbox) {
    const { size } = file;
    if (file.name === "read") { if (receiptsFit) messages.push(file); else if (child) return; }
    else if (size <= MAX_FILE && included < limit && used + size <= MAX_BYTES) { messages.push(file); included++; used += size; }
    else if (child) return;
    else omittedMessages.push(file.name);
  }
  return { root, transcript, transcriptBytes, messages, omittedMessages,
    messagesComplete: !overflow && count <= MAX_MESSAGES && !omittedMessages.length, messagesOverLimit: overflow,
    receiptsUnavailable: !!receipts && !receiptsFit, children, swarm };
}
