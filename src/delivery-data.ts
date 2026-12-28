import type { Delivery, HarnessConversation, HarnessKit, StandaloneTurn } from "@buzz/author";
import { AgyError } from "./acp";
import { STORAGE_KEYS, withSignal } from "./config";
import { copy } from "./copy";
import type { Json, SessionUsage, Store } from "./host";
import { attachmentText, base64, fileUri, fits, fitsFile, notSavedLine, PDF_INLINE_LIMIT,
  promptAttachments, referencedChips, resourceMimeType, savedLine, sniffImageBytes, sniffImageMimeType, type FolderHost } from "./prompt";

export class AttachmentError extends AgyError {}
function decodedBase64Bytes(data: string) {
  if (!data || data.length % 4 === 1) return -1;
  const pad = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  if (pad && data.length % 4 !== 0) return -1;
  const body = pad ? data.slice(0, -pad) : data;
  if (!body || /[^A-Za-z0-9+/]/.test(body)) return -1;
  return Math.floor(data.length * 3 / 4) - pad;
}
function previewImageBlock(preview: unknown, total: number) {
  if (typeof preview !== "string" || !preview) return;
  const clean = /\s/.test(preview) ? preview.replace(/\s+/g, "") : preview;
  const bytes = decodedBase64Bytes(clean);
  if (bytes <= 0 || !fitsFile("image", bytes) || !fits("image", bytes, total)) return;
  const sniffed = sniffImageMimeType(clean);
  if (!sniffed) return;
  return { block: { type: "image", mimeType: sniffed, data: clean }, bytes };
}
export async function promptContent(kit: HarnessKit, host: FolderHost, delivery: Delivery, caps: Json,
  cwd: string, signal: AbortSignal, read: ((path: string, cwd: string, signal: AbortSignal) => Promise<Uint8Array>) | undefined,
  conversation?: HarnessConversation, cursor?: string, standalone?: StandaloneTurn["prompt"], model?: string) {
  const knownModel = model?.trim();
  const promptCaps = caps.promptCapabilities
    ? { ...caps.promptCapabilities, audio: caps.promptCapabilities.audio === true && (!knownModel || /^gemini-/i.test(knownModel)) }
    : caps.promptCapabilities;
  const local = new AbortController(), forward = () => local.abort(signal.reason);
  if (signal.aborted) local.abort(signal.reason);
  else signal.addEventListener("abort", forward, { once: true });
  const sig = local.signal;
  const loadAttachments = async () => {
    const blocks: Json[] = [], locations: string[] = [];
    let total = 0;
    if (delivery.trigger.type !== "mention") return { blocks, locations };
    const atts = promptAttachments(delivery.trigger.event.tags, promptCaps);
    const load = async <T>(name: string | undefined, get: (s: AbortSignal) => Promise<T>, timeoutMs?: number) => {
      if (timeoutMs === undefined) {
        try { return await withSignal(get(sig), sig); }
        catch { sig.throwIfAborted(); throw new AttachmentError(copy.error.attachmentUnreadable(name)); }
      }
      const ac = new AbortController(), fwd = () => ac.abort(sig.reason);
      if (sig.aborted) ac.abort(sig.reason); else sig.addEventListener("abort", fwd, { once: true });
      const timer = setTimeout(() => ac.abort(new Error("Attachment read timed out")), timeoutMs);
      try { return await withSignal(get(ac.signal), ac.signal); }
      catch { sig.throwIfAborted(); throw new AttachmentError(copy.error.attachmentUnreadable(name)); }
      finally { clearTimeout(timer); sig.removeEventListener("abort", fwd); }
    };
    const MEDIA_PREFETCH = 3;
    const fetchIdx: number[] = [];
    for (let i = 0; i < atts.length; i++) if (atts[i]!.fetch) fetchIdx.push(i);
    type PrefetchResult = { ok: true; value: Awaited<ReturnType<Delivery["agent"]["media"]>> } | { ok: false; error: unknown };
    const prefetched = new Map<number, Promise<PrefetchResult>>();
    let nextFetch = 0, failed = false;
    const schedule = () => {
      if (failed || sig.aborted) return;
      while (prefetched.size < MEDIA_PREFETCH && nextFetch < fetchIdx.length) {
        const i = fetchIdx[nextFetch++]!, att = atts[i]!;
        prefetched.set(i, load(att.name, () => delivery.agent.media(att.url)).then(
          value => ({ ok: true as const, value }),
          error => { failed = true; return { ok: false as const, error }; },
        ));
      }
    };
    try {
      for (let idx = 0; idx < atts.length; idx++) {
        const att = atts[idx]!;
        if (!att.fetch) { locations.push(notSavedLine(att)); continue; }
        sig.throwIfAborted();
        schedule();
        const { mimeType, name, kind } = att;
        const p = prefetched.get(idx)!;
        prefetched.delete(idx);
        const res = await p;
        sig.throwIfAborted();
        if (!res.ok) throw res.error;
        const media = res.value as Awaited<ReturnType<Delivery["agent"]["media"]>> & { preview?: string };
        locations.push(savedLine(att, media.path));
        if (!kind) continue;
        if (kind === "image") {
          const fileFits = fitsFile("image", media.size);
          const budgetFits = fileFits && fits("image", media.size, total);
          if (media.data && budgetFits) {
            const sniffed = sniffImageMimeType(media.data);
            if (sniffed) {
              blocks.push({ type: "image", mimeType: sniffed, data: media.data });
              total += media.size;
            }
            continue;
          }
          if (!fileFits || !budgetFits || !media.data && !read) {
            const preview = previewImageBlock(media.preview, total);
            if (preview) {
              blocks.push(preview.block);
              total += preview.bytes;
              continue;
            }
            if (!fileFits) throw new AttachmentError(copy.error.imageTooLarge(name));
            continue;
          }
          if (!read) continue;
          const bytes = await load(name, s => read(media.path, cwd, s), 30_000);
          sig.throwIfAborted();
          if (!fitsFile("image", bytes.length)) throw new AttachmentError(copy.error.attachmentUnreadable(name));
          if (!fits("image", bytes.length, total)) {
            const preview = previewImageBlock(media.preview, total);
            if (preview) {
              blocks.push(preview.block);
              total += preview.bytes;
            }
            continue;
          }
          const resolved = sniffImageBytes(bytes);
          if (!resolved) continue;
          blocks.push({ type: "image", mimeType: resolved, data: base64(bytes) });
          total += bytes.length;
          continue;
        }
        if (!fitsFile(kind, media.size)) continue;
        if (!fits(kind, media.size, total)) continue;
        const uri = fileUri(media.path);
        const bytes = read && (kind !== "pdf" || media.size <= PDF_INLINE_LIMIT) ? await load(name, s => read(media.path, cwd, s), 30_000) : undefined;
        sig.throwIfAborted();
        if (bytes && !fitsFile(kind, bytes.length)) continue;
        if (bytes && !fits(kind, bytes.length, total)) continue;
        if (kind === "pdf") {
          blocks.push(bytes && bytes.byteLength <= PDF_INLINE_LIMIT
            ? { type: "resource", resource: { uri, mimeType, blob: base64(bytes) } }
            : { type: "resource_link", uri, mimeType, name: name ?? media.path.split("/").at(-1), size: bytes?.length ?? media.size });
          total += bytes?.length ?? media.size;
        } else if (bytes) {
          if (kind === "text") {
            const text = attachmentText(bytes);
            if (text === undefined) continue;
            blocks.push({ type: "resource", resource: { uri, mimeType: resourceMimeType(mimeType, media.type), text } });
          } else {
            blocks.push({ type: kind, mimeType, data: base64(bytes) });
          }
          total += bytes.length;
        }
      }
    } finally {
      failed = true;
      prefetched.clear();
    }
    return { blocks, locations };
  };
  let preparedRef: Awaited<ReturnType<HarnessKit["turnPrompt"]>> | undefined;
  const failSibling = (err: unknown): never => { local.abort(err); throw err; };
  const run = <T>(fn: () => Promise<T>) => { try { return fn(); } catch (e) { return Promise.reject(e); } };
  try {
    const chipsTask = conversation ? run(() => referencedChips(delivery, host, sig)).catch(failSibling) : Promise.resolve("");
    const preparedTask = conversation ? withSignal(run(() => kit.turnPrompt(delivery, conversation, { cursor })).then(p => {
      if (sig.aborted) { p.restore(); return undefined; }
      preparedRef = p;
      return p;
    }), sig).catch(failSibling) : Promise.resolve(undefined);
    const singleTask = standalone ? withSignal(run(standalone), sig).catch(failSibling) : Promise.resolve(undefined);
    const [{ blocks, locations }, chips, prepared, single] = await Promise.all([loadAttachments().catch(failSibling), chipsTask, preparedTask, singleTask]);
    sig.throwIfAborted();
    const prompt = prepared?.text ?? (single && kit.standalonePrompt(delivery.agent, single));
    return { prepared, blocks, text: prompt ? [prompt, chips, ...locations].filter(Boolean).join("\n\n") : prompt };
  } catch (err) {
    local.abort(err);
    preparedRef?.restore();
    preparedRef = undefined;
    throw err;
  } finally {
    signal.removeEventListener("abort", forward);
  }
}

type UsageRecord = SessionUsage & { usd?: number };
type UsagePlace = Pick<HarnessConversation, "channel" | "root">;
const KEY_ENTRIES = [["input", "inputTokens"], ["output", "outputTokens"], ["cacheRead", "cachedReadTokens"], ["cacheWrite", "cachedWriteTokens"]] as const;
const KEY_FIELDS = KEY_ENTRIES.map(([, f]) => f);
const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function combineUsage(before?: Json, after?: Json) {
  if (!before || !after) return after ?? before;
  return Object.fromEntries(KEY_FIELDS.flatMap(k => {
    const vals = [before[k], after[k]].filter(int);
    return vals.length ? [[k, vals.reduce((a, b) => a + b, 0)]] : [];
  }));
}
export const hasUsage = (u?: Json) => !!u && KEY_FIELDS.some(k => Number.isFinite(u[k]) && u[k] > 0);
export const usdCost = (f: Json): number | undefined => f.sessionUpdate === "usage_update" && f.cost?.currency === "USD" &&
  Number.isFinite(f.cost.amount) && f.cost.amount >= 0 ? f.cost.amount : undefined;
export function readRecord<T>(store: Store, key: string): T | undefined {
  const raw = store.get(key);
  if (raw === null) return;
  try { const v = JSON.parse(raw); if (v && typeof v === "object" && !Array.isArray(v)) return v as T; } catch { return; }
}
export const records = <T>(store: Store, prefix: string) =>
  store.keys(prefix).flatMap(k => { const v = readRecord<T>(store, k); return v === undefined ? [] : [v]; });
export const USAGE_LIMIT = 1024;
const retain = (row: UsageRecord, n: number): UsageRecord => n >= row.observations.length ? row : {
  ...row, revision: crypto.randomUUID(), observations: row.observations.slice(-n),
  gaps: [...new Set([...row.gaps, copy.error.usageTrimmed])],
};
type UsageMetaEntry = { key: string; raw: string; lastAt: number; obsCount: number; row?: UsageRecord };
const usageMetaCache = new WeakMap<Store, Map<string, { raw: string; lastAt: number; obsCount: number }>>();
const metaCacheFor = (store: Store) => {
  let map = usageMetaCache.get(store);
  if (!map) { map = new Map(); usageMetaCache.set(store, map); }
  return map;
};
const trimList = (store: Store, entries: readonly UsageMetaEntry[], reserved: number, cache: Map<string, { raw: string; lastAt: number; obsCount: number }>) => {
  let total = reserved, hasEmpty = false;
  for (const e of entries) {
    total += e.obsCount;
    if (!e.obsCount) hasEmpty = true;
  }
  if (total <= USAGE_LIMIT && !hasEmpty) return Promise.resolve();
  let rem = USAGE_LIMIT - reserved;
  const jobs: Promise<boolean>[] = [];
  for (const entry of [...entries].sort((a, b) => b.lastAt - a.lastAt)) {
    if (rem <= 0 || !entry.obsCount) {
      cache.delete(entry.key);
      jobs.push(store.remove(entry.key));
    } else if (rem < entry.obsCount) {
      const row = entry.row ?? parseUsage(entry.raw);
      if (row) {
        const kept = retain(row, rem), encoded = JSON.stringify(kept);
        cache.set(entry.key, { raw: encoded, lastAt: kept.lastAt, obsCount: kept.observations.length });
        jobs.push(store.set(entry.key, encoded));
      }
    }
    rem -= entry.obsCount;
  }
  return jobs.length ? Promise.allSettled(jobs) : Promise.resolve();
};
const usageKeyRe = /^com\.squareup\.antigravity\.v1\/[^/]+\/usage\//;
const parseUsage = (raw: string | null | undefined) => {
  if (!raw) return;
  try { const v = JSON.parse(raw); if (v && typeof v === "object" && !Array.isArray(v)) return v as UsageRecord; } catch { return; }
};
const usageQueues = new WeakMap<Store, Promise<void>>();
const enqueueUsage = (store: Store, task: () => Promise<void>) => {
  const run = async () => { try { await task(); } catch (e) { console.warn("Antigravity usage storage failed:", e); } };
  const next = (usageQueues.get(store) ?? Promise.resolve()).then(run, run);
  usageQueues.set(store, next);
  void next.then(() => { if (usageQueues.get(store) === next) usageQueues.delete(store); });
};
export const flushUsage = (store: Store) => usageQueues.get(store) ?? Promise.resolve();
const trimGrouped = async (store: Store, entries: readonly UsageMetaEntry[], reserved: number, cache: Map<string, { raw: string; lastAt: number; obsCount: number }>, prefix?: string) => {
  if (prefix) return trimList(store, entries, reserved, cache);
  const byMember = new Map<string, UsageMetaEntry[]>();
  for (const entry of entries) {
    const group = usageKeyRe.exec(entry.key)?.[0];
    if (!group) continue;
    const list = byMember.get(group) ?? [];
    list.push(entry);
    byMember.set(group, list);
  }
  await Promise.all([...byMember.values()].map(list => trimList(store, list, 0, cache)));
};
const scanAndTrim = async (store: Store, except?: string, reserved = 0, prefix?: string) => {
  const scanPrefix = prefix ?? "com.squareup.antigravity.v1/";
  let scanned: Record<string, string>;
  try { scanned = await store.scan(scanPrefix); } catch { return; }
  const cache = metaCacheFor(store);
  for (const k of cache.keys()) if (k.startsWith(scanPrefix) && !Object.hasOwn(scanned, k)) cache.delete(k);
  const rows: UsageMetaEntry[] = [];
  for (const [key, raw] of Object.entries(scanned)) {
    if (key === except || !usageKeyRe.test(key)) continue;
    const hit = cache.get(key);
    if (hit && hit.raw === raw) {
      rows.push({ key, raw, lastAt: hit.lastAt, obsCount: hit.obsCount });
      continue;
    }
    const row = parseUsage(raw);
    if (!row) { cache.delete(key); continue; }
    const obsCount = row.observations.length;
    cache.set(key, { raw, lastAt: row.lastAt, obsCount });
    rows.push({ key, raw, lastAt: row.lastAt, obsCount, row });
  }
  await trimGrouped(store, rows, reserved, cache, prefix);
};
export function trimUsage(store: Store, except?: string, reserved = 0, prefix?: string) {
  enqueueUsage(store, () => scanAndTrim(store, except, reserved, prefix));
}
export function recordUsage(store: Store, member: string, id: string, place: UsagePlace | undefined, modelOrOptions: string | Json[],
  usage: Json | undefined, usd: number | undefined, resumed: boolean, wake?: string) {
  if (!usage && usd === undefined) return;
  const prefix = STORAGE_KEYS.memberPrefix(member, "usage"), key = prefix + id;
  const tokens = Object.fromEntries(KEY_ENTRIES.flatMap(([n, f]) => int(usage?.[f]) ? [[n, usage![f]]] : []));
  const at = Date.now(), model = typeof modelOrOptions === "string" ? modelOrOptions : modelOrOptions.find(r => r.category === "model")?.currentValue ?? "";
  const build = (prev: UsageRecord | undefined) => {
    const oldCost = prev?.usd ?? 0, missing = resumed && !prev, dropped = usd !== undefined && usd < oldCost;
    const cost = !missing && usd !== undefined && usd >= oldCost && usd !== prev?.usd ? { usd: usd - oldCost, source: "Antigravity" } : undefined;
    if (!cost && !dropped && !missing && !Object.keys(tokens).length) return;
    const wakeKey = wake ?? prev?.wake;
    return {
      id, revision: crypto.randomUUID(), channelId: place?.channel, root: place?.root, ...(wakeKey && { wake: wakeKey }),
      startedAt: prev?.startedAt ?? at, lastAt: at, usd: usd ?? prev?.usd,
      gaps: dropped ? [...new Set([...(prev?.gaps ?? []), copy.error.usageDropped])] : prev?.gaps ?? (resumed ? [copy.error.usageTrimmed] : []),
      observations: [...(prev?.observations ?? []), { at, model, tokens, ...(cost && { cost }) }],
    } satisfies UsageRecord;
  };
  enqueueUsage(store, async () => {
    store.get(key);
    let raw: string | null;
    try { raw = await store.read(key); } catch { return; }
    const row = build(parseUsage(raw));
    if (!row) return;
    const kept = retain(row, USAGE_LIMIT), encoded = JSON.stringify(kept);
    if (await store.set(key, encoded)) {
      metaCacheFor(store).set(key, { raw: encoded, lastAt: kept.lastAt, obsCount: kept.observations.length });
      await scanAndTrim(store, key, Math.min(USAGE_LIMIT, kept.observations.length), prefix);
    }
  });
}
