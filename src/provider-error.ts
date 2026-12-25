import { decode, fromHex, lastLine, lines, proto, protoValues, utf8 } from "./state";
import { copy } from "./copy";
import { cut, fields } from "./tools";

export type SessionLog = { max: number; reached: boolean; inode?: string; type?: number; status?: number; payload?: string; plannerFinal?: boolean; userInputs?: number };
export type TurnFailure = { message: string; broken: boolean; retry: boolean; quota?: true; signInRequired?: true; verificationRequired?: true; verificationUrl?: string; detail?: string; modelUnavailable?: string };
export const AUTH_GRANT_RE = /\b(?:invalid_rapt|invalid_grant)\b/i;
const sameLog = (a: SessionLog, b: SessionLog) => !a.inode || a.inode === b.inode;
export const logStepAfter = (before: SessionLog, after?: SessionLog) => after && sameLog(before, after) && after.max > before.max ? after : undefined;
export const logTurnStart = (before: SessionLog, first?: SessionLog) => first && sameLog(before, first) ? Math.min(before.max, first.max) : before.max;
export const isFinishedReply = (step?: SessionLog, requiredUserInputs = 0) =>
  step?.type === 15 && step.status === 3 && step.plannerFinal === true && (requiredUserInputs <= 0 || (step.userInputs ?? 0) >= requiredUserInputs);
export function transcriptPlannerFinalState(transcript: string | undefined, stepIndex: number): "final" | "lagging" | "not_final" {
  if (!Number.isSafeInteger(stepIndex) || stepIndex < 0) return "not_final";
  if (!transcript || !transcript.trim()) return "lagging";
  const last = lastLine(transcript);
  if (!last) return "lagging";
  const row = decode(last);
  if (!row) return "lagging";
  if (typeof row.step_index === "number" && row.step_index < stepIndex) return "lagging";
  if (row.step_index !== stepIndex || row.type !== "PLANNER_RESPONSE" || row.status !== "DONE") return "not_final";
  if (row.tool_calls != null && (!Array.isArray(row.tool_calls) || row.tool_calls.length > 0)) return "not_final";
  if (row.truncated_fields != null && (!Array.isArray(row.truncated_fields) || row.truncated_fields.includes("tool_calls"))) return "not_final";
  return "final";
}
export const isTranscriptPlannerFinal = (transcript: string | undefined, stepIndex: number) =>
  transcriptPlannerFinalState(transcript, stepIndex) === "final";

export function parseSessionLog(text: string): SessionLog | undefined {
  const [inode, row, ...extra] = lines(text);
  if (inode === "absent" && row === undefined) return { max: -1, reached: false };
  if (!inode || !/^\d+(?::\d+)?$/.test(inode) || !row || extra.length) return;
  if (row === "nosteps") return { inode, max: -1, reached: false };
  try {
    const arr = JSON.parse(row), d = Array.isArray(arr) && arr.length === 1 ? fields(arr[0]) : undefined;
    if (!d) return;
    const { max, type, status, payload, reached, input } = d;
    if (max !== null && (!Number.isSafeInteger(max) || max < 0) || type !== null && !Number.isInteger(type) ||
      status != null && !Number.isInteger(status) || payload !== null && typeof payload !== "string" || reached !== 0 && reached !== 1 ||
      input !== undefined && (!Number.isSafeInteger(input) || input < 0)) return;
    return {
      inode, max: max ?? -1, type: type ?? undefined, status: status ?? undefined, payload: payload ?? undefined, reached: reached === 1,
      ...(input !== undefined && { userInputs: input }),
    };
  } catch { return; }
}

const loose = new TextDecoder();
export function errorStepText(bytes: Uint8Array) {
  const msgs: string[] = [];
  for (const outer of protoValues(bytes, 24, true)) {
    for (const val of protoValues(outer, 3, true)) {
      let pieces: Uint8Array[] = [], parsed: Uint8Array[] | undefined;
      try {
        parsed = proto(val).map(([, p]) => p);
        parsed.forEach(p => utf8.decode(p));
        pieces = parsed;
      } catch {
        if (!parsed && val.length && val[0]! < 32) pieces = proto(val, true).map(([, p]) => p);
      }
      for (const p of pieces.length ? pieces : [val]) { const m = loose.decode(p).trim(); if (m) msgs.push(m); }
    }
  }
  return msgs.length ? msgs.join("\n") : loose.decode(bytes);
}
function parseErrorText(text: string) {
  const parts = text.split(/Error (\d{3}), Message: /);
  for (let i = 1; i < parts.length; i += 2) {
    const m = /^([\s\S]+?), Status: ([A-Z_]+|\d{3}[^,\n]*)/.exec(parts[i + 1] ?? "");
    if (m) return { text, code: parts[i], name: m[2], detail: m[1] };
  }
  const s = /(?<![A-Z_])([A-Z_]+) \(code (\d{3})\): (\P{Cc}+)/u.exec(text);
  return { text, code: s?.[2], name: s?.[1], detail: s?.[3] };
}
function readError(step?: SessionLog) {
  const bytes = step?.type === 17 ? fromHex(step.payload) : undefined;
  return parseErrorText(bytes ? errorStepText(bytes) : "");
}
function jsonEnd(text: string, start: number) {
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === "\\") i++;
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "{") depth++;
    else if (!quoted && ch === "}" && --depth === 0) return i + 1;
  }
}
export function verificationUrl(text: string): { url?: string } | undefined {
  for (const m of text.matchAll(/\{\s*"error"\s*:/g)) {
    const end = jsonEnd(text, m.index);
    if (!end) continue;
    const err = fields(decode(text.slice(m.index, end))?.error);
    if (err?.code !== 403 || err.status !== "PERMISSION_DENIED" || !Array.isArray(err.details)) continue;
    for (const entry of err.details) {
      const d = fields(entry);
      if (d?.["@type"] !== "type.googleapis.com/google.rpc.ErrorInfo" || d.domain !== "cloudcode-pa.googleapis.com" || d.reason !== "VALIDATION_REQUIRED") continue;
      const meta = fields(d.metadata);
      if (d.metadata != null && !meta) continue;
      const url = typeof meta?.validation_url === "string" ? meta.validation_url.trim() : "";
      return url.length <= 4096 && /^https:\/\/accounts\.google\.com\/(?:v3\/)?signin\/continue\?[^\s\p{Cc}\\#]+$/u.test(url) ? { url } : {};
    }
  }
}

const SECRET_KEYS = "(?:access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|credential|client[_-]?secret|password|secret|token|rapt|(?:set-)?cookie)";
const QUOTED_HEADER_SECRET_RE = /(\\*["'](?:(?:proxy-)?authorization|(?:set-)?cookie)\\*["']\s*:\s*)[^\r\n]*/giu;
const HEADER_SECRET_RE = /(?:(?<![\w-])|(?<=\\[nrt]))((?:proxy-)?authorization|(?:set-)?cookie)\s*:\s*[^\r\n]*/giu;
const QUOTED_SECRET = new RegExp(`(["'][\\w-]*${SECRET_KEYS}["']\\s*:\\s*)(?:("(?:\\\\.|[^"\\\\])*")|('(?:\\\\.|[^'\\\\])*'))`, "giu");
const PLAIN_SECRET = new RegExp(`((?<![\\w-])[\\w-]*${SECRET_KEYS}\\b\\s*(?:[:=]|%(?:25)*3[AaDd])\\s*)(?:(?:Bearer|Basic)\\s+)?(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`|[^\\s,;]+)`, "giu");
const AUTH_SCHEME_RE = /\b(Bearer|Basic)\s+("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|[^\s,;]+)/giu;
const AUTH_SCHEME_PROSE = new Set(["or", "and", "authentication", "auth", "token", "credentials", "header", "scheme", "authorization"]);
function splitQuotedTail(value: string, opener: string) {
  if ((opener !== '"' && opener !== "'" && opener !== "`") || value.startsWith(opener)) return [value, ""];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && opener !== "`") { i++; continue; }
    if (value[i] === opener) return [value.slice(0, i), value.slice(i)];
  }
  return [value, ""];
}
const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\|(?=\x1b)|$)|[PX^_][\s\S]*?(?:\x1b\\|$)|\[[0-?]*[ -/]*(?:[@-~]|(?=\x1b|$))|[ -/]+[0-~]|[c78=>])/g;
const BIDI_FORMAT_RE = /[\u061C\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;
const AQ_KEY_RE = /AQ\.(?:(?!AQ\.)[A-Za-z0-9_-]){40,}/gu;
const AQ_TRUNCATED_RE = /(?<![A-Za-z0-9])AQ\.(?:(?!AQ\.)[A-Za-z0-9_-]){8,}(?=\.\.\.|…)/gu;
const TOKEN_RE = /\b(?:AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z._-]{10,}|eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*)/gu;
export const stripAnsi = (text: string) => text.includes("\x1b") ? text.replace(ANSI_RE, "") : text;
const stripControl = (text: string) => stripAnsi(text).replace(BIDI_FORMAT_RE, "").replace(/[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f]/g, " ");
function redactClean(input: string) {
  let out = input;
  if (out.includes("://")) {
    out = out.replace(/\bhttps?:\/\/[^\s<>"']+/giu, raw => {
      const tail = raw.match(/[),.;!?]+$/u)?.[0] ?? "";
      try { const u = new URL(raw.slice(0, raw.length - tail.length)); u.username = u.password = u.search = u.hash = ""; return u.href + tail; }
      catch { return "[REDACTED_URL]"; }
    });
  }
  out = out
    .replace(QUOTED_SECRET, (_, prefix: string, dq?: string) => dq ? `${prefix}"[REDACTED]"` : `${prefix}'[REDACTED]'`)
    .replace(AUTH_SCHEME_RE, (match, scheme: string, value: string, offset: number, source: string) => {
      const opener = offset > 0 ? source[offset - 1]! : "";
      const [token, tail] = splitQuotedTail(value, opener);
      const prev = source.slice(0, offset).replace(/[\s"'`]+$/u, "").at(-1);
      if (prev !== ":" && prev !== "=" && !/^["'`]/.test(token) && AUTH_SCHEME_PROSE.has(token.replace(/[.!?)]+$/gu, "").toLowerCase())) return match;
      return `${scheme} [REDACTED]${tail}`;
    })
    .replace(QUOTED_HEADER_SECRET_RE, '$1"[REDACTED]"')
    .replace(HEADER_SECRET_RE, "$1: [REDACTED]")
    .replace(PLAIN_SECRET, "$1[REDACTED]");
  if (out.includes("sk-")) out = out.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/gu, "[REDACTED]");
  if (out.includes("AQ.")) out = out.replace(AQ_KEY_RE, "[REDACTED]").replace(AQ_TRUNCATED_RE, "[REDACTED]");
  if (out.includes("AIza") || out.includes("ya29.") || out.includes("eyJ")) out = out.replace(TOKEN_RE, "[REDACTED]");
  const clean = out.trim();
  return clean.length > 4096 ? cut(clean, 4095) + "…" : clean;
}
export function providerFailureMessage(message: string) {
  return redactClean(stripControl(message));
}

const TRAILING_SECRET_KEY_RE = new RegExp(`(?:^|[\\s"'\`,;{([\\\\])(?:(?:proxy-)?authorization|(?:set-)?cookie|[\\w-]*${SECRET_KEYS})["']?\\s*(?:[:=]|%(?:25)*3[AaDd])(?:\\s*(["'\`]?)(?:(Bearer|Basic))?)?\\s*$`, "iu");
const TRAILING_AUTH_SCHEME_RE = /(["'`]?)\b(?:Bearer|Basic)\s*$/iu;
const LEADING_VALUE_RE = /^(\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|[^\s,;]+)/u;
const LEADING_SCHEME_ONLY_RE = /^\s*(["'`]?)(?:Bearer|Basic)\s*$/iu;
const LEADING_SCHEME_VALUE_RE = /^(\s*)(Bearer|Basic)(\s+)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|[^\s,;]+)/iu;
type LineRedactState = "none" | "secret" | "scheme_strict" | "scheme_loose";
function trailingRedactState(raw: string) {
  const key = TRAILING_SECRET_KEY_RE.exec(raw);
  if (key) return { mode: (key[2] ? "scheme_strict" : "secret") as LineRedactState, opener: key[1] ?? "" };
  const scheme = TRAILING_AUTH_SCHEME_RE.exec(raw);
  if (scheme) return { mode: "scheme_loose" as LineRedactState, opener: scheme[1] ?? "" };
  return { mode: "none" as LineRedactState, opener: "" };
}
export function createLineRedactor() {
  let mode: LineRedactState = "none", opener = "";
  const reset = () => { mode = "none"; opener = ""; };
  return {
    reset,
    observeOmitted(tail: string) {
      const clean = stripControl(tail);
      if (!clean.trim()) return;
      const next = trailingRedactState(clean);
      mode = next.mode;
      opener = next.opener;
    },
    redactLine(line: string) {
      const clean = stripControl(line);
      if (!clean.trim()) return "";
      let working = clean, remainder = clean;
      if (mode === "secret") {
        const onlyScheme = LEADING_SCHEME_ONLY_RE.exec(clean);
        if (onlyScheme) {
          mode = "scheme_strict";
          opener = onlyScheme[1] || opener;
          return redactClean(clean);
        }
        const schemeVal = LEADING_SCHEME_VALUE_RE.exec(clean);
        if (schemeVal) {
          const [, tail] = splitQuotedTail(schemeVal[4]!, opener);
          const rest = clean.slice(schemeVal[0].length);
          working = `${schemeVal[1]}${schemeVal[2]}${schemeVal[3]}[REDACTED]${tail}${rest}`;
          remainder = tail + rest;
        } else {
          const val = LEADING_VALUE_RE.exec(clean);
          if (val) {
            const [, tail] = splitQuotedTail(val[2]!, opener);
            const rest = clean.slice(val[0].length);
            working = `${val[1]}[REDACTED]${tail}${rest}`;
            remainder = tail + rest;
          }
        }
      } else if (mode === "scheme_strict" || mode === "scheme_loose") {
        const val = LEADING_VALUE_RE.exec(clean);
        if (val) {
          const [token, tail] = splitQuotedTail(val[2]!, opener);
          const rest = clean.slice(val[0].length);
          const isProse = mode === "scheme_loose" && !opener && !/^["'`]/.test(token)
            && AUTH_SCHEME_PROSE.has(token.replace(/[.!?)]+$/gu, "").toLowerCase());
          if (!isProse) {
            working = `${val[1]}[REDACTED]${tail}${rest}`;
            remainder = tail + rest;
          }
        }
      }
      const next = trailingRedactState(remainder);
      mode = next.mode;
      opener = next.opener;
      return redactClean(working);
    },
  };
}
const LICENSE_DENIED_RE = /\(#3501\)|You do not have a valid license of this product/i;
export const isLicenseDeniedText = (text: string) => LICENSE_DENIED_RE.test(text);
const SAFE_AUTH_REASONS: readonly [RegExp, string][] = [
  [/\binvalid_rapt\b/i, copy.error.authReason.invalidRapt],
  [/\binvalid_grant\b/i, copy.error.authReason.invalidGrant],
  [/\bAPI_KEY_INVALID\b|\bAPI key not valid\b/i, copy.error.authReason.apiKeyInvalid],
  [/\b(?:GEMINI_API_KEY|GOOGLE_API_KEY)\b[^\n]{0,80}\b(?:not set|missing|empty|required)\b/i, copy.error.authReason.apiKeyMissing],
  [/\bUSER_PROJECT_DENIED\b|\bserviceUsageConsumer\b/i, copy.error.authReason.userProjectDenied],
  [/\bSERVICE_DISABLED\b|\bhas not been used in project\b/i, copy.error.authReason.serviceDisabled],
  [/\bBILLING_DISABLED\b/i, copy.error.authReason.billingDisabled],
  [/\bcould not find default credentials\b|\bApplication Default Credentials\b/i, copy.error.authReason.adcMissing],
  [/\bSUBSCRIPTION_REQUIRED\b/, copy.error.authReason.subscriptionRequired],
  [LICENSE_DENIED_RE, copy.error.authReason.licenseDenied],
];
const SAFE_AUTH_MESSAGES = new Set<string>(Object.values(copy.error.authReason));
export function safeAuthReason(raw?: string) {
  if (!raw) return "";
  if (SAFE_AUTH_MESSAGES.has(raw)) return raw;
  for (const [re, message] of SAFE_AUTH_REASONS) if (re.test(raw)) return message;
  return "";
}
const MODEL_PREPOSITION_SUFFIX_RE = /\b(?:for|on|with|in|using|by|of|from)\s+$/i;
const modelResourcePattern = (esc: string) =>
  `(?:(?:projects\\/[A-Za-z0-9._-]+\\/locations\\/[A-Za-z0-9._-]+\\/publishers\\/[A-Za-z0-9._-]+\\/)?models\\/)?${esc}`;
export function isModelNotFoundError(text: string, activeModel?: string, code?: string, name?: string) {
  const model = activeModel?.trim();
  if (!model || model.length > 200) return false;
  if (code && code !== "404" && code !== "400") return false;
  if (name && name !== "NOT_FOUND" && name !== "INVALID_ARGUMENT" && name !== "FAILED_PRECONDITION") return false;
  if (!text.toLowerCase().includes(model.toLowerCase())) return false;
  const esc = model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const res = modelResourcePattern(esc);
  const subjectRe = new RegExp(
    `(?:\\b(?:the\\s+)?(?:publisher\\s+)?model\\s+['"\`]?${res}['"\`]?|['"\`]?(?:projects\\/[A-Za-z0-9._-]+\\/locations\\/[A-Za-z0-9._-]+\\/publishers\\/[A-Za-z0-9._-]+\\/)?models\\/${esc}['"\`]?)\\s+(?:(?:was|is)\\s+not found|not found|does not exist|is no longer available|is not available|has been (?:retired|deprecated)|is (?:retired|deprecated)|is not supported for (?:generateContent|this API))\\b`,
    "ig",
  );
  for (const m of text.matchAll(subjectRe)) {
    const idx = m.index ?? 0;
    const prev = idx > 0 ? text[idx - 1]! : "";
    if (prev && /[A-Za-z0-9._\-/]/.test(prev)) continue;
    if (!MODEL_PREPOSITION_SUFFIX_RE.test(text.slice(0, idx))) return true;
  }
  const prefixRe = new RegExp(
    `\\b(?:unknown|invalid|unsupported|retired|deprecated)\\s+model(?:\\s+(?:id|name))?(?:\\s*[:=]\\s*|\\s+)['"\`]?${res}['"\`]?(?=$|[^A-Za-z0-9._-])`,
    "i",
  );
  if (prefixRe.test(text)) return true;
  const structuredRe = new RegExp(`\\bnot_found_error\\b[^\\n]{0,160}["']model:\\s*${res}["']`, "i");
  return structuredRe.test(text);
}

const units: Record<string, number> = { ns: 1e-6, us: .001, µs: .001, μs: .001, ms: 1, s: 1000, m: 60000, h: 3600000 };
const DUR = "(?:\\d+(?:\\.\\d+)?(?:ns|us|µs|μs|ms|h|m|s))+";
const DELAY_RES = [
  ...["quotaResetDelay", "retryDelay"].map(k => new RegExp(`(?:\\b${k}:\\s*|\\\\?"${k}\\\\?"\\s*:\\s*\\\\?")(${DUR})(?=[\\s\\]",}\\\\]|$)`)),
  new RegExp(`\\bResets in (${DUR})(?!\\w|\\.\\d)`),
];
function resetTime(text: string, now?: number) {
  for (const m of text.matchAll(/(?:\bquotaResetTimeStamp:\s*([^\s\]",}]+)|\\?"quotaResetTimeStamp\\?"\s*:\s*\\?"([^"\s\\]+)\\?")/g)) {
    const d = new Date(m[1] ?? m[2] ?? "");
    if (Number.isFinite(+d)) return d.toISOString();
  }
  if (now === undefined) return;
  const delay = DELAY_RES.map(re => re.exec(text)?.[1]).find(Boolean);
  if (!delay) return;
  let elapsed = 0;
  for (const m of delay.matchAll(/(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|h|m|s)/g)) elapsed += Number(m[1]) * units[m[2]!]!;
  const d = new Date(now + Math.ceil(elapsed));
  if (elapsed > 0 && Number.isFinite(+d)) return d.toISOString();
}
const UNSUPPORTED_MIME_RE = /^Unable to submit request because it has a mimeType parameter with value .+, which is not supported\./i;
const malformed = ({ code, name, detail }: ReturnType<typeof parseErrorText>) => {
  if (code !== "400" || name !== "INVALID_ARGUMENT") return false;
  const trimmed = detail?.trim() ?? "";
  return /^Unable to process input(?: image\.|: the file or media data is empty, corrupted, or malformed\.)/.test(trimmed) || UNSUPPORTED_MIME_RE.test(trimmed);
};
const INLINE_MEDIA_BUDGET_RE = /mediaresolve: request inline media budget exceeded|\brequest media exceeds limit\b/i;
const THIRD_PARTY_QUOTA_RE = /\bthird-party quota reached\b/i;
const SQLITE_DISK_FULL_RE = /\bSQLITE_FULL\b|database or disk is full/i;
const OS_DISK_FULL_RE = /\bENOSPC\b|no space left on device/i;
const INOTIFY_LIMIT_RE = /\binotify(?:_[a-z0-9_]+)?\b|\bfile watch(?:er)?s?\b|\buser limit on the total number of inotify watches\b/i;
const CERT_TRUST_RE = /\b(?:SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|UNABLE_TO_GET_ISSUER_CERT|CERT_UNTRUSTED|ERR_TLS_CERT_ALTNAME_INVALID)\b|x509:\s*certificate|\bcertificate verify failed\b/i;
const EMPTY_ENUM_RE = /GenerateContentRequest\.tools\[\d+\]\.function_declarations\[\d+\]\.parameters(?:\.[^\s\r\n:.]+)*\.properties\[([^\]\r\n\p{Cc}]+)\]\.enum\[\d+\]: cannot be empty\b/u;
const BOILERPLATE_ERROR_RE = /^(?:internal error|unknown error)$/i;
const INVALID_STREAM_CHUNK_RE = /\biterateResponseStream: invalid stream chunk:/;
const STREAM_IDLE_TIMEOUT_RE = /\brequest failed: stream idle timeout\b/;
const NETWORK_ISSUE_BANNER_RE = /There was a network issue connecting to the server, please try again\./;
const TRANSPORT_ERROR_LINE_RE = /\b(?:stream reading error|request failed: (?:Post|Get) "https?:\/\/[^"\n]{1,512}"): [^\n]{0,256}(?:unexpected EOF|(?<![A-Za-z0-9_])EOF|connection reset by peer|broken pipe|network is unreachable|no such host|TLS handshake timeout|i\/o timeout|context deadline exceeded|connection refused|use of closed network connection)(?![A-Za-z0-9_])/;
export function isDiskFullText(text: string) {
  if (SQLITE_DISK_FULL_RE.test(text)) return true;
  if (!OS_DISK_FULL_RE.test(text)) return false;
  if (!INOTIFY_LIMIT_RE.test(text)) return true;
  return lines(text).some(line => OS_DISK_FULL_RE.test(line) && !INOTIFY_LIMIT_RE.test(line));
}
export function isCrashLogDiskFull(raw: string | null | undefined, minAvailKb = 1024): boolean {
  if (!raw) return false;
  let body = raw;
  if (body.startsWith("DF ")) {
    const nl = body.indexOf("\n");
    const head = (nl < 0 ? body : body.slice(0, nl)).slice(3).trim();
    if (/^\d+(?:\.\d+)?$/.test(head)) {
      const kb = Number(head);
      if (Number.isFinite(kb) && kb >= 0 && kb <= minAvailKb) return true;
    }
    body = nl < 0 ? "" : body.slice(nl + 1);
  }
  if (body.startsWith("LOG\n")) body = body.slice(4);
  else if (body === "LOG") body = "";
  return !!body && isDiskFullText(body);
}
export function classifyProcessExit(code: number | null, stderr?: string): TurnFailure | undefined {
  if (code !== 2 || !stderr) return;
  const abort = stderr.lastIndexOf("\nSIGABRT: abort");
  const end = abort >= 0 ? abort : stderr.length;
  const tail = stderr.slice(Math.max(0, end - 8192), end);
  if (isDiskFullText(tail)) return { message: copy.error.diskFull, broken: false, retry: false };
}
function classifyStructured(failure: ReturnType<typeof parseErrorText>, reason: string, now?: number, reached = false): TurnFailure | undefined {
  const { text, code, name, detail } = failure;
  if (AUTH_GRANT_RE.test(text)) {
    const info = safeAuthReason(detail) || safeAuthReason(text);
    return { message: copy.error.signInRequired, broken: false, retry: false, signInRequired: true, ...(info && { detail: info }) };
  }
  if (LICENSE_DENIED_RE.test(text)) return { message: copy.error.licenseDenied, broken: false, retry: false };
  if (isDiskFullText(text)) return { message: copy.error.diskFull, broken: false, retry: false };
  if (INLINE_MEDIA_BUDGET_RE.test(text)) return { message: copy.error.inlineMediaBudgetExceeded, broken: true, retry: false };
  const checkpoint = /\bcontext summarization: checkpoint step \d+ failed\b/.test(text);
  const broken: TurnFailure = { message: copy.error.brokenSession, broken: true, retry: false };
  const quota = (): TurnFailure => {
    const time = resetTime(text, now);
    if (checkpoint && time !== undefined && now !== undefined && Date.parse(time) <= now) return broken;
    const message = THIRD_PARTY_QUOTA_RE.test(text) ? copy.error.thirdPartyUsageLimit(time, now) : copy.error.usageLimit(time, now);
    return { message, broken: checkpoint, retry: false, quota: true };
  };
  if (reason === "refusal" || /\breason:QUOTA_EXHAUSTED\b|\\?"reason\\?"\s*:\s*\\?"QUOTA_EXHAUSTED\\?"/.test(text)) return quota();
  if (/\bmessages\.\d+\.content\.\d+(?:\.thinking\.signature: Field required|: Invalid \x60signature\x60 in \x60thinking\x60 block)/.test(text) || malformed(failure)) return broken;
  const ver = verificationUrl(text);
  if (ver) return { message: copy.error.accountVerification, broken: checkpoint, retry: false, verificationRequired: true, ...(ver.url && { verificationUrl: ver.url }) };
  if (code === "429" || name === "RESOURCE_EXHAUSTED" || /(?<![A-Z_])(?:RESOURCE_EXHAUSTED|NON_RETRYABLE_QUOTA_EXCEEDED)\b/.test(text) || THIRD_PARTY_QUOTA_RE.test(text)) return quota();
  if (checkpoint) return broken;
  if (text.includes("failed to fetch BAIC admin controls: fetching BAIC config: context deadline exceeded"))
    return { message: copy.error.baicTimeout, broken: false, retry: now !== undefined };
  const prop = (EMPTY_ENUM_RE.exec(detail ?? "") ?? EMPTY_ENUM_RE.exec(text))?.[1]?.trim();
  if (prop) return { message: copy.error.emptyMcpEnum(prop.length > 120 ? cut(prop, 119) + "…" : prop), broken: false, retry: false };
  if (INVALID_STREAM_CHUNK_RE.test(text)) return { message: copy.error.invalidStreamChunk, broken: false, retry: now !== undefined };
  if (STREAM_IDLE_TIMEOUT_RE.test(text)) return { message: copy.error.streamIdleTimeout, broken: false, retry: now !== undefined && reached };
  if (CERT_TRUST_RE.test(text)) return { message: copy.error.tlsUntrusted, broken: false, retry: false };
  if (NETWORK_ISSUE_BANNER_RE.test(text) || TRANSPORT_ERROR_LINE_RE.test(text)) return { message: copy.error.networkError, broken: false, retry: now !== undefined && reached };
}
export function classifyErrorText(text: string, now?: number, activeModel?: string): TurnFailure | undefined {
  const failure = parseErrorText(text);
  const structured = classifyStructured(failure, "", now);
  if (structured) return structured;
  const message = providerFailureMessage(failure.detail ?? text);
  if (isModelNotFoundError(text, activeModel, failure.code, failure.name)) {
    return { message: message && !BOILERPLATE_ERROR_RE.test(message) ? message : copy.error.settingNotOffered, broken: false, retry: false, modelUnavailable: activeModel!.trim() };
  }
  if (!message || BOILERPLATE_ERROR_RE.test(message)) return;
  return { message, broken: false, retry: false };
}
export function turnFailure(reason: string, step: SessionLog | undefined, now: number | undefined, answered = false, activeModel?: string): TurnFailure | undefined {
  const failure = readError(step);
  const structured = classifyStructured(failure, reason, now, !!step?.reached);
  if (structured) return structured;
  if (step?.type !== 17) return;
  const modelMissing = isModelNotFoundError(failure.text, activeModel, failure.code, failure.name);
  return {
    message: providerFailureMessage(failure.detail ?? "") || copy.error.providerTurnFailed,
    broken: false,
    retry: !modelMissing && now !== undefined && (failure.code === "404" && (step.reached || answered) || failure.code === "401" && step.reached),
    ...(modelMissing && activeModel && { modelUnavailable: activeModel.trim() }),
  };
}
export const isSilentEmptyTurn = ({ sawOutput, hasUsage, before, after, slashCommand }: { sawOutput: boolean; hasUsage: boolean; before?: SessionLog; after?: SessionLog; slashCommand?: boolean }) =>
  !slashCommand && !sawOutput && !hasUsage && !!before && !!after && sameLog(before, after) && after.type === 14 && !after.reached && after.max === before.max + 1;
export const isCorroboratedLostConnection = ({ text, sawTool, after }: { text: string; sawTool: boolean; after?: SessionLog }) =>
  !sawTool && !!after && !after.reached && text.trim().startsWith("Agent connection was lost and could not be re-established:");
