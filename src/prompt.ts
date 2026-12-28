import type { Delivery } from "@buzz/author";
import { withSignal } from "./config";
import { fields } from "./tools";

const MiB = 1024 * 1024, FETCH_LIMIT = 50 * MiB, totalLimit = 15 * MiB;
export const PDF_INLINE_LIMIT = 15 * MiB;
const limit = { image: 10 * MiB, text: 32 * 1024, audio: PDF_INLINE_LIMIT, pdf: totalLimit };
const images = new Set("bmp jpeg png webp".split(" ").map(s => "image/" + s));
const audio = new Set("aac flac mp3 mpeg mp4 m4a x-m4a ogg wav wave x-wav webm".split(" ").map(s => "audio/" + s));
const textTypes = new Set("json ld+json javascript typescript xml yaml x-yaml x-sh".split(" ").map(s => "application/" + s));
const GENERIC_MIME_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream", "application/unknown", "application/x-unknown", "unknown/unknown"]);
const IMAGE_EXTENSIONS: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", webp: "image/webp", bmp: "image/bmp" };
const textExtensions = new Set(
  "txt md mdx markdown mdown mkd json jsonc json5 jsonl ndjson yaml yml toml xml csv tsv js jsx mjs cjs ts tsx mts cts html htm css scss sass less py pyi pyw rs go java kt kts swift c h cc cpp hpp cxx hxx cs rb rake gemspec php sh bash zsh fish sql graphql gql svelte vue astro log diff patch ini conf cfg env proto tf tfvars hcl gradle bzl bazel star scala groovy ex exs erl zig nix lua r tex rst adoc ps1 bat cmd plist gitignore dockerignore editorconfig properties prisma pbtxt textproto".split(" "),
);
const TEXT_FILENAMES = new Set(
  "dockerfile makefile gnumakefile cmakelists.txt build build.bazel workspace workspace.bazel cargo.lock go.mod go.sum gemfile rakefile podfile fastfile brewfile justfile procfile vagrantfile codeowners license readme changelog authors contributors notice .gitignore .gitattributes .dockerignore .editorconfig .env .npmrc .nvmrc".split(" "),
);
const TEXT_SAMPLE_BYTES = 512;
type Kind = keyof typeof limit;
export type PromptAttachment = { url: string; type: "image" | "file"; mimeType: string; name?: string; kind?: Kind; fetch: boolean };
const mime = (raw?: string) => raw?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
const isTextMime = (type: string) => type.startsWith("text/") || textTypes.has(type);
const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1);
function safeDecodeURIComponent(value: string) {
  try { return decodeURIComponent(value); }
  catch (e) { if (!(e instanceof URIError)) throw e; return value.replace(/%2f/gi, "/"); }
}
function urlPathname(raw: string) {
  try { return new URL(raw).pathname; }
  catch (e) { if (!(e instanceof TypeError)) throw e; return raw.split(/[?#]/, 1)[0] ?? ""; }
}
function urlBasename(raw: string) {
  const segment = urlPathname(raw).split("/").at(-1) ?? "";
  if (!segment) return "";
  return safeDecodeURIComponent(segment).split("/").at(-1)?.trim() ?? "";
}
const attachmentLabel = (a: PromptAttachment, fallback: string) => a.name?.trim() || fallback || "file";
export function imageMimeType(raw?: string) {
  const type = mime(raw);
  if (type === "image/jpg" || type === "image/jfif") return "image/jpeg";
  if (/^image\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(type)) return type;
}
export function promptAttachments(tags: readonly (readonly string[])[], caps?: { image?: unknown; audio?: unknown; embeddedContext?: unknown }) {
  const found = new Map<string, PromptAttachment>();
  for (const [tag, ...entries] of tags) {
    if (tag !== "imeta") continue;
    const attr = (key: string) => entries.find(e => e.startsWith(key + " "))?.slice(key.length + 1).trim();
    const url = attr("url");
    if (!url || found.has(url)) continue;
    const mimes = entries.filter(e => e.startsWith("m ")).map(e => e.slice(2));
    const rawMime = mime(mimes[0]);
    const name = attr("filename");
    const base = (name ? basename(name) : urlBasename(url)).toLowerCase();
    const ext = base.match(/^.+\.([^.]+)$/)?.[1];
    const generic = !rawMime || GENERIC_MIME_TYPES.has(rawMime);
    const image = mimes.map(imageMimeType).find(Boolean) ?? (generic && ext ? IMAGE_EXTENSIONS[ext] : undefined);
    const mimeType = image ?? rawMime;
    const kind: Kind | undefined = image ? (caps?.image && images.has(image) ? "image" : undefined)
      : audio.has(mimeType) ? (caps?.audio === true ? "audio" : undefined)
      : caps?.embeddedContext === true ? (mimeType === "application/pdf" ? "pdf"
        : isTextMime(mimeType) || (ext && textExtensions.has(ext)) || TEXT_FILENAMES.has(base) || generic ? "text" : undefined)
      : undefined;
    found.set(url, { url, type: image ? "image" : "file", mimeType, ...(name && { name }), ...(kind && { kind }), fetch: !(Number(attr("size")) > FETCH_LIMIT) });
  }
  return [...found.values()];
}
export const savedLine = (a: PromptAttachment, path: string) => `[Attached ${a.type} "${attachmentLabel(a, basename(path))}" is saved at: ${path}]`;
export const notSavedLine = (a: PromptAttachment) => `[Attached file "${attachmentLabel(a, urlBasename(a.url))}" is not saved: it is over 50 MiB. Call media_get with its URL to save it: ${a.url}]`;
export const fitsFile = (kind: Kind, size: number) => size <= limit[kind];
export const fits = (kind: Kind, size: number, total: number) => fitsFile(kind, size) && total + size <= totalLimit;
export function resourceMimeType(tagged: string, served?: string) {
  const t = mime(tagged);
  if (isTextMime(t)) return t;
  const s = mime(served);
  if (isTextMime(s)) return s;
  return "text/plain";
}
export function sniffImageBytes(bytes: Uint8Array): string | undefined {
  const n = bytes.length;
  if (n >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (n >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (n >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
    && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (n >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  if (n >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
}
export function sniffImageMimeType(data: string): string | undefined {
  const prefix = data.slice(0, 16);
  if (!prefix || prefix.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(prefix)) return;
  let m: string;
  try { m = atob(prefix); } catch { return; }
  return m.startsWith("\x89PNG\r\n\x1a\n") ? "image/png"
    : m.startsWith("\xff\xd8\xff") ? "image/jpeg"
    : /^GIF8[79]a/.test(m) ? "image/gif"
    : m.startsWith("RIFF") && m.startsWith("WEBP", 8) ? "image/webp"
    : m.startsWith("BM") ? "image/bmp"
    : undefined;
}
const decoders = {
  "utf-8": new TextDecoder("utf-8", { fatal: true }),
  "utf-16le": new TextDecoder("utf-16le", { fatal: true }),
  "utf-16be": new TextDecoder("utf-16be", { fatal: true }),
} as const;
const isControlByte = (byte: number) =>
  (byte < 32 && byte !== 9 && byte !== 10 && byte !== 12 && byte !== 13) || byte === 127;
export function attachmentText(bytes: Uint8Array) {
  const bom = bytes.length >= 2 ? (bytes[0]! << 8) | bytes[1]! : 0;
  const utf16 = bom === 0xfffe ? "utf-16le" : bom === 0xfeff ? "utf-16be" : undefined;
  if (!utf16) {
    if (bytes.includes(0)) return;
    const sample = bytes.subarray(0, TEXT_SAMPLE_BYTES);
    let controls = 0;
    for (let i = 0; i < sample.length; i++) {
      const byte = sample[i]!;
      if (byte === 0x1b && sample[i + 1] === 0x5b) {
        let j = i + 2;
        while (j < sample.length && sample[j]! >= 0x30 && sample[j]! <= 0x3f) j++;
        while (j < sample.length && sample[j]! >= 0x20 && sample[j]! <= 0x2f) j++;
        if (j < sample.length && sample[j]! >= 0x40 && sample[j]! <= 0x7e) { i = j; continue; }
        continue;
      }
      if (byte === 0x1b && sample[i + 1] === 0x5d) {
        let j = i + 2;
        while (j < sample.length && !isControlByte(sample[j]!) && sample[j] !== 0x1b) j++;
        if (j < sample.length && sample[j] === 0x07) { i = j; continue; }
        if (j + 1 < sample.length && sample[j] === 0x1b && sample[j + 1] === 0x5c) { i = j + 1; continue; }
        continue;
      }
      if (isControlByte(byte)) controls++;
    }
    if (controls * 10 > sample.length) return;
  }
  try {
    const decoded = decoders[utf16 ?? "utf-8"].decode(bytes);
    if (!decoded.includes("\0")) return decoded;
  } catch (e) { if (!(e instanceof TypeError)) throw e; }
}
export const fileUri = (path: string) => "file://" + path.split("/").map(encodeURIComponent).join("/");
export function base64(bytes: Uint8Array) {
  const toB64 = (bytes as Uint8Array & { toBase64?(): string }).toBase64;
  if (typeof toB64 === "function") return toB64.call(bytes);
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x6000) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
  return chunks.join("");
}

export type FolderHost = { repositoryFolders?(binding: { scope: string; viewer: string; incarnation: string }, signal: AbortSignal): Promise<readonly { path: string }[]> };
type Chip = { kind: "folder" | "skill"; id: string; target?: string; label: string };
const encoder = new TextEncoder();
const byteSize = (text: string) => encoder.encode(text).length;
function chips(tags: readonly (readonly string[])[]): Chip[] {
  const entries = tags.filter(t => t[0] === "buzz-tokens-v1"), serialized = entries[0]?.[1];
  if (entries.length !== 1 || entries[0]?.length !== 2 || typeof serialized !== "string" || byteSize(serialized) > 16384) return [];
  try {
    const list = JSON.parse(serialized);
    if (!Array.isArray(list) || list.length > 32) return [];
    const keys = new Set<string>();
    for (const value of list) {
      const item = fields(value);
      if (!item || byteSize(JSON.stringify(item)) > 8192) return [];
      const { id, label, kind, target } = item;
      if (typeof id !== "string" || !id || id.length > 4096 || /\p{Cc}/u.test(id)
        || typeof label !== "string" || !label.trim() || label.length > 256 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(label)
        || kind !== "folder" && (kind !== "skill" || typeof target !== "string" || !/^[\da-f]{64}$/.test(target))) return [];
      keys.add(JSON.stringify([kind, id, kind === "skill" ? target : ""]));
    }
    return keys.size === list.length ? list : [];
  } catch (e) { if (!(e instanceof SyntaxError)) throw e; return []; }
}
export const isDirectOwnerEvent = (ev: { pubkey: string; tags: readonly (readonly string[])[] }, owner?: string) =>
  !!owner && ev.pubkey === owner && !ev.tags.some(t => t[0] === "relayed-from");
const pathList = (paths: string[]) => paths.map(p => JSON.stringify(p).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")).join(", ");
export async function referencedChips({ agent, trigger }: Pick<Delivery, "agent" | "trigger">, host: FolderHost, signal: AbortSignal) {
  if (trigger.type !== "mention" || !isDirectOwnerEvent(trigger.event, agent.owner)) return "";
  const sections: string[] = [], found = chips(trigger.event.tags);
  const folders = found.filter(c => c.kind === "folder").map(c => c.id);
  if (folders.length && agent.relay && host.repositoryFolders) {
    try {
      const relay = agent.relay.trim();
      if (relay.length > 2048 || !/^(wss|https):\/\/[^/?#\\\s@]+\/?$/i.test(relay)) throw new Error("Invalid relay origin");
      const url = new URL(relay.replace(/^wss:/i, "https:"));
      url.hostname = url.hostname.replace(/\.$/, "");
      const bound = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
      const listed = new Set((await withSignal(host.repositoryFolders({ scope: url.origin + ":" + agent.owner, viewer: agent.owner, incarnation: trigger.event.id }, bound), bound)).map(r => r.path));
      const allowed = folders.filter(p => listed.has(p));
      if (allowed.length) sections.push(`<referenced-folders>\nThe owner's message references these folders on this device (literal paths): ${pathList(allowed)}. They are context for this request, like a path in a message. You can read them. They do not choose where you work; your working-location rule does.\n</referenced-folders>`);
    } catch (e) { signal.throwIfAborted(); console.warn("Could not check the referenced folders", e); }
  }
  const skills = found.filter(c => c.kind === "skill" && c.target === agent.pubkey).map(c => c.id);
  if (skills.length) sections.push(`<referenced-skills>\nThe owner's message asks you to use these skills on this device. Read each SKILL.md before you start (literal paths): ${pathList(skills)}.\n</referenced-skills>`);
  return sections.join("\n\n");
}

const commands = new Set("swarm compact goal plan schedule browser grill-me learn logout help clear init review model theme mcp skills plugins agents usage status bug memory cost resume fork rewind exit quit login doctor config permissions hooks context export add-dir credentials creds checkpoint undo redo new rename title teamwork boost".split(" "));
const SLASH_CMD_RE = /(?<=^|[\s([{"'\x60])\/([A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9_-]+)*)(?=$|[\s)\]}"'\x60]|[.,;:!?]+(?=$|[\s)\]}"'\x60]))/gu;
const LEADING_REQUEST_CMD_RE = /^(\s*(?:@[^\s/,:;()[\]{}"'\x60]+(?:\s*\([0-9a-fA-F]{64}\))?[,:]?\s+)*)(\/[A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9_-]+)*)(?=$|[\s)\]}"'\x60]|[.,;:!?]+(?=$|[\s)\]}"'\x60]))/u;
const ENVELOPE_SECTION_RE = /(^<(context|mention|thread-context|conversation-context|core-memory|workspace-canvas|agent-instructions|owner-instructions|plugin-instructions|interest|new-message-arrived-while-you-were-working|referenced-folders|referenced-skills|buzz-event)(?:\s[^<>]*)?>)([\s\S]*?)(<\/\2>(?=\r?$))/gm;
const EVENT_BODY_RE = /^(\r?\n?)(\{[^\r\n]*\})(\r?\nRequest: )("[^\r\n]*")(\r?\n?)$/;
const EVENT_JSON_RE = /^(\r?\n?)(\{[\s\S]*\})(\r?\n?)$/;
const quotedJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
export const isSlashCommand = (text: string) => /^\/(?!\u2060)[^\s/]+(?:\s|$)/u.test(text.trimStart());
export function advertisedCommands(values?: readonly string[]) {
  const names = new Set(values?.map(c => c.replace(/^\/+/, "").trim().toLowerCase()).filter(Boolean));
  return names.size ? names : undefined;
}
export function defuseQuotedSlashCommands(text: string, advertised?: ReadonlySet<string>) {
  return text.replace(SLASH_CMD_RE, (m, name: string) =>
    commands.has(name.toLowerCase()) || advertised?.has(name.toLowerCase()) ? "/\u2060" + name : m);
}
function defusePlainRequest(text: string, advertised: ReadonlySet<string> | undefined, directOwner: boolean) {
  if (!directOwner) return defuseQuotedSlashCommands(text, advertised);
  const leading = LEADING_REQUEST_CMD_RE.exec(text);
  return leading ? leading[0] + defuseQuotedSlashCommands(text.slice(leading[0].length), advertised) : defuseQuotedSlashCommands(text, advertised);
}
function defuseJsonValue(value: unknown, advertised: ReadonlySet<string> | undefined, directOwner: boolean, topLevel = false): unknown {
  if (typeof value === "string") return defuseQuotedSlashCommands(value, advertised);
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map(item => {
      const next = defuseJsonValue(item, advertised, directOwner);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? out : value;
  }
  const obj = fields(value);
  if (!obj) return value;
  let changed = false;
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(obj)) {
    const next = topLevel && k === "content" && typeof v === "string"
      ? defusePlainRequest(v, advertised, directOwner)
      : defuseJsonValue(v, advertised, directOwner);
    if (next !== v) changed = true;
    out[k] = next;
  }
  return changed ? out : value;
}
function defuseRequestSlashCommands(text: string, advertised?: ReadonlySet<string>, directOwner = false) {
  const body = EVENT_BODY_RE.exec(text);
  if (body) {
    try {
      const event = fields(JSON.parse(body[2]!)), request: unknown = JSON.parse(body[4]!);
      if (event && typeof request === "string") {
        const nextEvent = defuseJsonValue(event, advertised, directOwner, true);
        const nextRequest = defusePlainRequest(request, advertised, directOwner);
        if (nextEvent === event && nextRequest === request) return text;
        return body[1]! + (nextEvent === event ? body[2]! : quotedJson(nextEvent))
          + body[3]! + (nextRequest === request ? body[4]! : quotedJson(nextRequest)) + body[5]!;
      }
    } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  }
  const single = EVENT_JSON_RE.exec(text);
  if (single) {
    try {
      const event = fields(JSON.parse(single[2]!));
      if (event) {
        const nextEvent = defuseJsonValue(event, advertised, directOwner, true);
        return nextEvent === event ? text : single[1]! + quotedJson(nextEvent) + single[3]!;
      }
    } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  }
  return defusePlainRequest(text, advertised, directOwner);
}
export function defuseSlashCommands(text: string, advertised?: ReadonlySet<string>, directOwner = false) {
  let out = "", cursor = 0, handledBuzzEvent = false;
  for (const m of text.matchAll(ENVELOPE_SECTION_RE)) {
    const index = m.index!;
    if (index > cursor) out += defuseQuotedSlashCommands(text.slice(cursor, index), advertised);
    const [, open, tag, body, close] = m;
    if (tag === "buzz-event" && !handledBuzzEvent) {
      handledBuzzEvent = true;
      out += open! + defuseRequestSlashCommands(body!, advertised, directOwner) + close!;
    } else {
      out += open! + defuseQuotedSlashCommands(body!, advertised) + close!;
    }
    cursor = index + m[0].length;
  }
  if (cursor === 0) return defuseRequestSlashCommands(text, advertised, directOwner);
  if (cursor < text.length) out += defuseQuotedSlashCommands(text.slice(cursor), advertised);
  return out;
}
export function logoutCommand(trigger: Delivery["trigger"], agent: Pick<Delivery["agent"], "name" | "pubkey" | "owner">, hasAttachments: boolean): "owner" | "not-owner" | "none" {
  if (hasAttachments) return "none";
  const mention = trigger.type === "mention";
  let text = (mention ? trigger.event.content : "text" in trigger ? trigger.text : "").trim();
  if (!text.endsWith("/logout")) return "none";
  if (mention) {
    const bare = "@" + agent.name, prefix = [`${bare} (${agent.pubkey.toLowerCase()})`, bare].find(l => text.startsWith(l));
    if (prefix) text = text.slice(prefix.length).trim();
  }
  return text !== "/logout" ? "none" : mention && isDirectOwnerEvent(trigger.event, agent.owner) ? "owner" : "not-owner";
}
