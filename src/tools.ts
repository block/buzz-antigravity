import { copy } from "./copy";
import type { Json, StepOrigin, SwarmTool } from "./host";
export type { SwarmTool };

export type Output = { text: string; cut: boolean };
export type BuzzCall = { tool: string; input: unknown };
export type LiveStep = { tool: string; target?: string; origin?: StepOrigin };
export type ToolSnapshot = { name?: string; title?: string; kind?: string; path?: string; hasLocations?: boolean; rawInput?: Json; status?: string; mcp?: true };

const segmenter = typeof Intl?.Segmenter === "function" ? new Intl.Segmenter() : undefined;
const high = /[\uD800-\uDBFF]/, low = /[\uDC00-\uDFFF]/, mark = /^[\p{M}\p{Grapheme_Extend}\p{Emoji_Modifier}\u0e33\u0eb3]/u;
const lc = (s?: string) => s?.toLowerCase() ?? "";
const isAsciiBreak = (text: string, i: number) => {
  const a = text.charCodeAt(i - 1), b = text.charCodeAt(i);
  return a < 0x80 && b < 0x80 && !(a === 0x0d && b === 0x0a);
};
function trimTo(text: string, limit: number, tail: boolean) {
  limit = Math.floor(limit);
  if (!(limit > 0)) return "";
  if (text.length <= limit) return text;
  const at = tail ? text.length - limit : limit;
  if (isAsciiBreak(text, at)) return tail ? text.slice(at) : text.slice(0, at);
  let start = at - 1;
  while (start > 0 && !isAsciiBreak(text, start)) start--;
  let end = at + 1;
  while (end < text.length && !isAsciiBreak(text, end)) end++;
  const slice = text.slice(start, end), segs = segmenter?.segment(slice);
  let pos = at - start;
  const hit = segs?.containing(pos);
  if (tail) {
    if (hit && hit.index < pos) pos = hit.index + hit.segment.length;
    else if (!segs && low.test(slice.charAt(pos))) pos++;
    while (pos < slice.length && mark.test(slice.slice(pos, pos + 2))) {
      pos += segs?.containing(pos)?.segment.length ?? (high.test(slice.charAt(pos)) && low.test(slice.charAt(pos + 1)) ? 2 : 1);
    }
    return text.slice(start + pos);
  }
  if (hit) pos = hit.index;
  else if (!segs && high.test(slice.charAt(pos - 1))) pos--;
  while (pos > 0 && mark.test(slice.slice(pos, pos + 2))) {
    pos = segs ? segs.containing(pos - 1)?.index ?? 0 : pos - (low.test(slice.charAt(pos - 1)) && high.test(slice.charAt(pos - 2)) ? 2 : 1);
  }
  return text.slice(0, start + pos);
}
export const cut = (text: string, limit: number) => trimTo(text, limit, false);
export const cutTail = (text: string, limit: number) => trimTo(text, limit, true);
const earlier = copy.activity.earlierOutput + "\n\n";
export const tailKept = (text: string, limit = 8000): Output =>
  text.length > limit ? { text: earlier + cutTail(text, limit), cut: true } : { text, cut: false };
export function shorterOutput(output: Output, limit: number) {
  const trim = tailKept(output.cut && output.text.startsWith(earlier) ? output.text.slice(earlier.length) : output.text, limit);
  return trim.cut && trim.text.length < output.text.length ? trim : output;
}

export const fields = (value: unknown): Json | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Json : undefined;
export const clean = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() || undefined : undefined;
const commandKeys = ["CommandLine", "command_line", "commandLine", "command"];
const fileKeys = "path Path file_path AbsolutePath TargetFile DirectoryPath SearchPath".split(" ");
function first(value: unknown, keys: readonly string[]) {
  const obj = fields(value);
  if (!obj) return;
  for (const k of keys) { const v = clean(obj[k]); if (v) return v; }
}
const cap = (text: string, limit: number) => text.length > limit ? cut(text, limit - 1) + "…" : text;

const DATA_IMAGE_FAST_RE = /data:image\\?\//i;
const HEADER_STOP = new Set(" \t\f\r\"'`()[]{}<>\\");
const UNQUOTED_STOP = new Set(" \t\f\r\"'`)]}>");
const TAIL_DELIM = new Set("\"'`)]}><,;");
const OPEN_TO_CLOSE: Record<string, string> = { "(": ")", "[": "]", "{": "}", "<": ">" };
type B64Alpha = "any" | "std" | "url";
type B64Tail = { total: number; wrapLen: number; alphabet: B64Alpha };
type ChunkInfo = {
  len: number;
  alpha: B64Alpha;
  pad: number;
  hasPad: boolean;
  upper: number;
  lower: number;
  digit: number;
  std: number;
  url: number;
  hasTwoUpperLower: boolean;
  hasLowerUpper: boolean;
  isProseWord: boolean;
  isStrong: boolean;
};
type InlineB64Run = {
  end: number;
  totalB64: number;
  chunkCount: number;
  alphabet: B64Alpha;
  sawPad: boolean;
  strongRun: boolean;
};
function asciiMatchesAt(text: string, at: number, lowerLit: string) {
  if (at + lowerLit.length > text.length) return false;
  for (let i = 0; i < lowerLit.length; i++) {
    let c = text.charCodeAt(at + i);
    if (c >= 65 && c <= 90) c |= 32;
    if (c !== lowerLit.charCodeAt(i)) return false;
  }
  return true;
}
function findDataImage(line: string, from: number) {
  const end = line.length - 11;
  for (let i = from; i <= end; i++) {
    const c = line.charCodeAt(i);
    if ((c === 100 || c === 68) && asciiMatchesAt(line, i, "data:image")) {
      const after = i + 10;
      if (line.charCodeAt(after) === 47) return { start: i, headerStart: after + 1 };
      if (line.charCodeAt(after) === 92 && line.charCodeAt(after + 1) === 47) return { start: i, headerStart: after + 2 };
    }
  }
  return undefined;
}
function isEscapedAt(line: string, idx: number) {
  let slashes = 0;
  for (let i = idx - 1; i >= 0 && line.charCodeAt(i) === 92; i--) slashes++;
  return (slashes & 1) === 1;
}
function advanceQuoteState(line: string, from: number, to: number, inDoubleQuote: boolean) {
  for (let i = from; i < to; i++) {
    const c = line.charCodeAt(i);
    if (inDoubleQuote) {
      if (c === 92) { i++; continue; }
      if (c === 34) inDoubleQuote = false;
    } else if (c === 34) {
      const prev = i > 0 ? line.charCodeAt(i - 1) : 0;
      const isWord = prev >= 48 && prev <= 57 || prev >= 65 && prev <= 90 || prev >= 97 && prev <= 122;
      if (!isWord) inDoubleQuote = true;
    }
  }
  return inDoubleQuote;
}
function isB64Char(c: number) {
  return c >= 65 && c <= 90 || c >= 97 && c <= 122 || c >= 48 && c <= 57
    || c === 43 || c === 47 || c === 61 || c === 45 || c === 95;
}
function isHexDigit(c: number) {
  return c >= 48 && c <= 57 || c >= 65 && c <= 70 || c >= 97 && c <= 102;
}
function escapedInlineWsLen(line: string, at: number) {
  if (line.charCodeAt(at) !== 92) return 0;
  const next = line.charCodeAt(at + 1);
  if (next === 116 || next === 102) return isEscapedAt(line, at) ? 0 : 2;
  if (next === 117 && line.charCodeAt(at + 2) === 48 && line.charCodeAt(at + 3) === 48) {
    const c4 = line.charCodeAt(at + 4), c5 = line.charCodeAt(at + 5);
    const isWs = c4 === 48 && (c5 === 57 || c5 === 99 || c5 === 67) || c4 === 50 && c5 === 48;
    if (isWs) return isEscapedAt(line, at) ? 0 : 6;
  }
  return 0;
}
function escapedBreakLen(line: string, at: number) {
  if (line.charCodeAt(at) !== 92) return 0;
  const next = line.charCodeAt(at + 1);
  if (next === 110) return isEscapedAt(line, at) ? 0 : 2;
  if (next === 114) {
    if (isEscapedAt(line, at)) return 0;
    return line.charCodeAt(at + 2) === 92 && line.charCodeAt(at + 3) === 110 ? 4 : 2;
  }
  if (next === 117 && line.charCodeAt(at + 2) === 48 && line.charCodeAt(at + 3) === 48 && line.charCodeAt(at + 4) === 48) {
    const c5 = line.charCodeAt(at + 5);
    if (c5 === 97 || c5 === 65) return isEscapedAt(line, at) ? 0 : 6;
    if (c5 === 100 || c5 === 68) {
      if (isEscapedAt(line, at)) return 0;
      const tail = line.charCodeAt(at + 6) === 92 && line.charCodeAt(at + 7) === 117
        && line.charCodeAt(at + 8) === 48 && line.charCodeAt(at + 9) === 48 && line.charCodeAt(at + 10) === 48
        && (line.charCodeAt(at + 11) === 97 || line.charCodeAt(at + 11) === 65);
      return tail ? 12 : 6;
    }
  }
  return 0;
}
function inlineWsLen(line: string, at: number, inDoubleQuote: boolean, allowBreaks = false) {
  if (at >= line.length) return 0;
  const c = line.charCodeAt(at);
  if (c === 32 || c === 9 || c === 12 || c === 13) return 1;
  if (!inDoubleQuote) return 0;
  return escapedInlineWsLen(line, at) || (allowBreaks ? escapedBreakLen(line, at) : 0);
}
function skipInlineWs(line: string, at: number, inDoubleQuote: boolean, allowBreaks = false) {
  while (at < line.length) {
    const step = inlineWsLen(line, at, inDoubleQuote, allowBreaks);
    if (!step) break;
    at += step;
  }
  return at;
}
function isClosingDelim(line: string, at: number) {
  if (at >= line.length) return true;
  const ch = line[at]!;
  if (TAIL_DELIM.has(ch)) return true;
  return ch === "\\" && (line[at + 1] === '"' || line[at + 1] === "'") && !isEscapedAt(line, at);
}
function isMatchingQuoteAt(line: string, at: number, prev: string, prevEscaped: boolean, inDoubleQuote: boolean) {
  if (at >= line.length) return false;
  if (prevEscaped) return line[at] === "\\" && line[at + 1] === prev && !isEscapedAt(line, at) || line[at] === prev || inDoubleQuote && line[at] === '"';
  return line[at] === prev || inDoubleQuote && line[at] === '"';
}
function isB64Boundary(line: string, at: number, inDoubleQuote: boolean) {
  if (at >= line.length) return true;
  if (inlineWsLen(line, at, inDoubleQuote) > 0 || isClosingDelim(line, at)) return true;
  if (inDoubleQuote && escapedBreakLen(line, at) > 0) return true;
  if (line[at] === ".") {
    const next = at + 1;
    return next === line.length || inlineWsLen(line, next, inDoubleQuote) > 0 || inDoubleQuote && escapedBreakLen(line, next) > 0;
  }
  return false;
}
function scanB64Chunk(line: string, start: number) {
  let i = start, hasEscapedSlash = false;
  while (i < line.length) {
    const c = line.charCodeAt(i);
    if (isB64Char(c)) { i++; continue; }
    if (c === 92 && line.charCodeAt(i + 1) === 47) { hasEscapedSlash = true; i += 2; continue; }
    if (c === 37 && i + 2 < line.length && isHexDigit(line.charCodeAt(i + 1)) && isHexDigit(line.charCodeAt(i + 2))) { i += 3; continue; }
    break;
  }
  const slice = line.slice(start, i);
  return { end: i, norm: hasEscapedSlash ? slice.replace(/\\\//g, "/") : slice };
}
function analyzeB64Chunk(s: string): ChunkInfo | undefined {
  let upper = 0, lower = 0, digit = 0, std = 0, url = 0, pad = 0;
  let hasTwoUpperLower = false, hasLowerUpper = false;
  let prevUpper = false, prev2Upper = false, prevLower = false;
  let prevUrl = false, adjUrl = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 61) {
      pad++;
      if (pad > 2) return undefined;
      prev2Upper = false; prevUpper = false; prevLower = false; prevUrl = false;
      continue;
    }
    if (pad > 0) return undefined;
    if (c >= 65 && c <= 90) {
      upper++;
      if (prevLower) hasLowerUpper = true;
      prev2Upper = prevUpper; prevUpper = true; prevLower = false; prevUrl = false;
    } else if (c >= 97 && c <= 122) {
      lower++;
      if (prev2Upper && prevUpper) hasTwoUpperLower = true;
      prev2Upper = false; prevUpper = false; prevLower = true; prevUrl = false;
    } else if (c >= 48 && c <= 57) {
      digit++;
      prev2Upper = false; prevUpper = false; prevLower = false; prevUrl = false;
    } else if (c === 43 || c === 47) {
      std++;
      if (url > 0) return undefined;
      prev2Upper = false; prevUpper = false; prevLower = false; prevUrl = false;
    } else if (c === 45 || c === 95) {
      url++;
      if (std > 0) return undefined;
      if (i === 0 || i === s.length - 1 || prevUrl) adjUrl = true;
      prev2Upper = false; prevUpper = false; prevLower = false; prevUrl = true;
    } else {
      return undefined;
    }
  }
  const alpha: B64Alpha = std > 0 ? "std" : url > 0 ? "url" : "any";
  const firstCode = s.charCodeAt(0);
  const lastCode = s.charCodeAt(s.length - 1);
  const firstUpper = firstCode >= 65 && firstCode <= 90;
  const lastLower = lastCode >= 97 && lastCode <= 122;
  const isProseWord = pad === 0 && std === 0 && (
    lower === s.length
    || firstUpper && lower === s.length - 1 && s.length >= 2
    || firstUpper && lastLower && digit === 0 && url === 0 && !hasTwoUpperLower && upper <= 2 && lower >= 4 && s.length < 16
    || upper === 0 && url > 0 && lower > 0 && !adjUrl
    || upper === 0 && url === 0 && digit > 0 && s.length >= 6
  );
  const isStrong = pad > 0 || std > 0 || hasTwoUpperLower
    || upper > 0 && digit > 0
    || upper >= 8 && lower === 0
    || hasLowerUpper && (s.length >= 16 || firstCode >= 97 && firstCode <= 122 && s.length >= 8 || digit > 0 || url > 0)
    || s.length >= 16 && url > 0 && (upper > 0 || lower > 0 && digit > 0 && adjUrl);
  return {
    len: s.length,
    alpha,
    pad,
    hasPad: pad > 0,
    upper,
    lower,
    digit,
    std,
    url,
    hasTwoUpperLower,
    hasLowerUpper,
    isProseWord,
    isStrong,
  };
}
function scanInlineB64Run(
  line: string,
  start: number,
  initialTotal: number,
  initialAlpha: B64Alpha,
  requireInitialDecision: boolean,
  lineStart: boolean,
  prev: string,
  prevEscaped: boolean,
  inDoubleQuote: boolean,
  allowBreaks: boolean,
  seed?: ChunkInfo,
): { run?: InlineB64Run; scanEnd: number } {
  let cursor = start;
  let total = initialTotal;
  let alpha = initialAlpha;
  let runUpper = seed?.upper ?? 0;
  let runLower = seed?.lower ?? 0;
  let runDigit = seed?.digit ?? 0;
  let runStd = seed?.std ?? 0;
  let runUrl = seed?.url ?? 0;
  let runTwoUpperLower = seed?.hasTwoUpperLower ?? false;
  let runLowerUpper = seed?.hasLowerUpper ?? false;
  let count = 0;
  let prevChunkLen = seed?.len ?? 0;
  let maxDataLen = seed?.len ?? 0;
  let multiPlainRun = 0;
  let best: InlineB64Run | undefined;
  const quotedUri = prev === '"' || prev === "'";

  while (cursor < line.length) {
    let tokenStart = cursor;
    let stepHasBreak = false;
    if (count > 0) {
      const hEnd = skipInlineWs(line, cursor, inDoubleQuote);
      const canBreak = allowBreaks && (!best || maxDataLen > 0 && maxDataLen <= 4);
      tokenStart = canBreak ? skipInlineWs(line, hEnd, inDoubleQuote, true) : hEnd;
      stepHasBreak = tokenStart > hEnd;
      if (tokenStart === cursor) break;
    }
    if (tokenStart >= line.length || asciiMatchesAt(line, tokenStart, "data:image")) break;
    const chunk = scanB64Chunk(line, tokenStart);
    if (!chunk.norm || !isB64Boundary(line, chunk.end, inDoubleQuote)) break;
    const info = analyzeB64Chunk(chunk.norm);
    if (!info) break;
    if (alpha === "std" && info.alpha === "url" || alpha === "url" && info.alpha === "std") break;
    const nextAlpha: B64Alpha = alpha === "any" ? info.alpha : alpha;
    const nextTotal = total + info.len;
    const shortGrouped = maxDataLen > 0 && maxDataLen <= 4;
    if (info.isProseWord && info.len >= 2) {
      if (requireInitialDecision && !best && count === 0 && info.len > 4) break;
      multiPlainRun++;
      if (!quotedUri) {
        if (!best) {
          const hasGroupedSignal = shortGrouped && info.len <= 4
            && (runStd > 0 || runTwoUpperLower || runLowerUpper || runUpper > 0 && runDigit > 0);
          if (multiPlainRun >= (hasGroupedSignal ? 3 : 2)) break;
        } else if (multiPlainRun >= (shortGrouped && info.len <= 4 ? 4 : 2)) {
          break;
        }
      } else if ((!shortGrouped || info.len > 4 || stepHasBreak) && multiPlainRun >= 2) {
        break;
      }
    } else if (!info.isProseWord) {
      multiPlainRun = 0;
      if (info.len > maxDataLen) maxDataLen = info.len;
    }
    const nextRunUpper = runUpper + info.upper;
    const nextRunLower = runLower + info.lower;
    const nextRunDigit = runDigit + info.digit;
    const nextRunStd = runStd + info.std;
    const nextRunUrl = runUrl + info.url;
    const nextTwoUpperLower = runTwoUpperLower || info.hasTwoUpperLower;
    const nextLowerUpper = runLowerUpper || info.hasLowerUpper;
    const nextCount = count + 1;
    const afterChunk = skipInlineWs(line, chunk.end, inDoubleQuote);
    const quotedEnd = quotedUri
      && (isMatchingQuoteAt(line, afterChunk, prev, prevEscaped, inDoubleQuote)
        || inDoubleQuote && escapedBreakLen(line, afterChunk) > 0);
    const runAdded = nextTotal - initialTotal;
    const strongRun = nextRunStd > 0
      || nextTwoUpperLower
      || nextRunUpper > 0 && nextRunDigit > 0 && (nextRunLower > 0 || runAdded >= 12)
      || nextLowerUpper && runAdded >= 12
      || nextRunUpper >= 16 && nextRunLower === 0
      || nextRunUrl > 0 && nextRunUpper > 0 && (nextRunLower > 0 || nextRunDigit > 0);

    if (info.hasPad) {
      let padEnd = chunk.end;
      let padTotal = nextTotal;
      let padCount = nextCount;
      const padNext = allowBreaks && (!best || maxDataLen > 0 && maxDataLen <= 4)
        ? skipInlineWs(line, afterChunk, inDoubleQuote, true)
        : afterChunk;
      if (info.pad === 1 && padTotal % 4 === 3 && padNext > chunk.end && line[padNext] === "=" && isB64Boundary(line, padNext + 1, inDoubleQuote)) {
        padEnd = padNext + 1;
        padTotal += 1;
        padCount += 1;
      }
      if (padTotal >= 4 && padTotal % 4 === 0) {
        return {
          run: {
            end: padEnd,
            totalB64: padTotal,
            chunkCount: padCount,
            alphabet: nextAlpha,
            sawPad: true,
            strongRun: true,
          },
          scanEnd: padEnd,
        };
      }
      break;
    }

    let commit = false;
    if (!info.isProseWord) {
      if (requireInitialDecision && !best) {
        commit = quotedEnd && runAdded >= 4 && nextTotal % 4 !== 1 && (strongRun || info.isStrong || nextRunUpper === runAdded)
          || runAdded >= 16 && strongRun && nextTotal % 4 !== 1
          || afterChunk === line.length && runAdded >= 8 && nextTotal % 4 !== 1 && strongRun && (lineStart || nextCount >= 2 && nextRunLower > 0)
          || nextCount === 1 && info.len >= 8 && info.isStrong;
      } else {
        const completesQuantum = total % 4 !== 0 && nextTotal % 4 === 0 && (info.upper > 0 || info.digit > 0 || info.std > 0 || info.url > 0);
        const groupedOk = info.len >= 4 || prevChunkLen <= 4 || completesQuantum || quotedEnd;
        commit = info.isStrong
          || completesQuantum
          || quotedEnd && nextTotal % 4 !== 1 && (nextTotal >= 8 || info.upper === info.len)
          || groupedOk && strongRun && nextTotal >= 12;
      }
    } else if (best && quotedEnd && !stepHasBreak && info.len <= 4 && nextTotal % 4 !== 1 && (shortGrouped || multiPlainRun === 1)) {
      commit = true;
    }

    alpha = nextAlpha;
    total = nextTotal;
    runUpper = nextRunUpper;
    runLower = nextRunLower;
    runDigit = nextRunDigit;
    runStd = nextRunStd;
    runUrl = nextRunUrl;
    runTwoUpperLower = nextTwoUpperLower;
    runLowerUpper = nextLowerUpper;
    prevChunkLen = info.len;
    count = nextCount;
    cursor = chunk.end;

    if (commit) {
      best = {
        end: chunk.end,
        totalB64: total,
        chunkCount: count,
        alphabet: alpha,
        sawPad: false,
        strongRun,
      };
    }
  }
  return { run: best, scanEnd: cursor };
}
function acceptB64Continuation(
  chunk: string,
  totalB64: number,
  wrapLen: number,
  alphabet: B64Alpha,
  closesDelim: boolean,
) {
  if (!chunk) return undefined;
  const info = analyzeB64Chunk(chunk);
  if (!info) return undefined;
  if (alphabet === "std" && info.alpha === "url" || alphabet === "url" && info.alpha === "std") return undefined;
  let nextAlpha: B64Alpha = alphabet === "any" ? info.alpha : alphabet;
  if (alphabet === "any" && info.alpha === "url") {
    const strongUrl = info.hasPad
      || info.len >= 60
      || info.isStrong && (info.len >= 16 || closesDelim || totalB64 >= 40)
      || closesDelim && totalB64 >= 40 && (totalB64 + info.len) % 4 !== 1 && (info.upper > 0 || info.digit > 0);
    if (!strongUrl) return undefined;
    nextAlpha = "url";
  }
  if (info.hasPad) return (totalB64 + info.len) % 4 === 0 ? nextAlpha : undefined;
  if (totalB64 === 0) return info.len >= 60 ? nextAlpha : undefined;
  if (info.len >= 16) return nextAlpha;
  const sumMod4 = (totalB64 + info.len) % 4;
  if (totalB64 % 4 !== 0 && sumMod4 === 0) return nextAlpha;
  const urlValidLen = (nextAlpha === "url" || closesDelim) && sumMod4 !== 1;
  const signal = nextAlpha === "url"
    ? info.isStrong || info.len >= 4 && info.upper > 0 && info.lower === 0 || closesDelim && (info.upper > 0 || info.digit > 0)
    : info.digit > 0 || info.std > 0 || info.hasLowerUpper || info.hasTwoUpperLower;
  return (wrapLen > 0 || totalB64 >= 50) && (sumMod4 === 0 || urlValidLen) && signal ? nextAlpha : undefined;
}
function scanContinuationLine(
  line: string,
  nextStart: number,
  totalB64: number,
  wrapLen: number,
  alphabet: B64Alpha,
  isJsonEscaped: boolean,
  prev: string,
  prevEscaped: boolean,
  inDoubleQuote: boolean,
) {
  const first = scanB64Chunk(line, nextStart);
  if (!first.norm) return undefined;
  const firstInfo = analyzeB64Chunk(first.norm);
  if (firstInfo && !firstInfo.hasPad && inlineWsLen(line, first.end, inDoubleQuote) > 0) {
    const { run } = scanInlineB64Run(line, nextStart, totalB64, alphabet, false, false, prev, prevEscaped, inDoubleQuote, false);
    if (run && run.chunkCount > 1) {
      const after = skipInlineWs(line, run.end, inDoubleQuote);
      const continues = isJsonEscaped ? after === line.length || inDoubleQuote && escapedBreakLen(line, after) > 0 : after === line.length;
      const closesDelim = !continues && isClosingDelim(line, after);
      const addedLen = run.totalB64 - totalB64;
      const closesProse = !continues && !closesDelim
        && inlineWsLen(line, run.end, inDoubleQuote) > 0
        && (run.sawPad && addedLen >= 4 || (wrapLen > 0 || totalB64 >= 50) && run.totalB64 % 4 !== 1 && run.strongRun);
      if ((continues || closesDelim || closesProse) && (run.sawPad || run.strongRun && (addedLen >= 12 || totalB64 >= 40))) {
        return { end: run.end, len: addedLen, alphabet: run.alphabet, sawPad: run.sawPad, continues, closesDelim };
      }
    }
  }
  const after = skipInlineWs(line, first.end, inDoubleQuote);
  const continues = isJsonEscaped ? after === line.length || inDoubleQuote && escapedBreakLen(line, after) > 0 : after === line.length;
  const closesDelim = !continues && isClosingDelim(line, after);
  const nextAlpha = acceptB64Continuation(first.norm, totalB64, wrapLen, alphabet, closesDelim);
  if (!nextAlpha || !firstInfo) return undefined;
  const closesProse = !continues && !closesDelim
    && inlineWsLen(line, first.end, inDoubleQuote) > 0
    && (firstInfo.hasPad && firstInfo.len >= 4 || (wrapLen > 0 || totalB64 >= 50) && (totalB64 + firstInfo.len) % 4 !== 1 && firstInfo.isStrong);
  if (!continues && !closesDelim && !closesProse) return undefined;
  return { end: first.end, len: firstInfo.len, alphabet: nextAlpha, sawPad: firstInfo.hasPad, continues, closesDelim };
}
function svgCloseTagLen(line: string, at: number, inDoubleQuote: boolean) {
  let j: number;
  if (asciiMatchesAt(line, at, "</svg")) j = at + 5;
  else if (asciiMatchesAt(line, at, "<\\/svg")) j = at + 6;
  else return 0;
  j = skipInlineWs(line, j, inDoubleQuote);
  return line[j] === ">" ? j + 1 - at : 0;
}
function startsWithSvgTag(line: string, at: number, inDoubleQuote: boolean) {
  if (!asciiMatchesAt(line, at, "<svg")) return false;
  if (at + 4 >= line.length) return true;
  const c = line.charCodeAt(at + 4);
  return c === 62 || c === 47 || c === 92 || inlineWsLen(line, at + 4, inDoubleQuote, true) > 0;
}
function scanSvgOpenTag(line: string, start: number, inDoubleQuote: boolean) {
  let i = start + 4;
  let attrQuote = "";
  while (i < line.length) {
    const ch = line[i]!;
    if (inDoubleQuote) {
      if (ch === "\\") {
        if (line[i + 1] === '"' && (!attrQuote || attrQuote === '\\"')) {
          attrQuote = attrQuote ? "" : '\\"';
          i += 2;
          continue;
        }
        i += i + 1 < line.length ? 2 : 1;
        continue;
      }
      if (ch === '"') return { next: i, closedJson: true, selfClosing: false };
    }
    if (attrQuote) {
      if (ch === attrQuote) attrQuote = "";
      i++;
      continue;
    }
    if (ch === "'" || !inDoubleQuote && ch === '"') {
      attrQuote = ch;
      i++;
      continue;
    }
    if (ch === ">") {
      return { next: i + 1, closedJson: false, selfClosing: i > start + 4 && line[i - 1] === "/" };
    }
    i++;
  }
  return { next: line.length, closedJson: false, selfClosing: false };
}
function scanSvg(line: string, payloadStart: number, inDoubleQuote: boolean) {
  const open = scanSvgOpenTag(line, payloadStart, inDoubleQuote);
  if (open.closedJson || open.selfClosing || open.next >= line.length) return open.next;
  let depth = 1;
  let i = open.next;
  while (i < line.length && depth > 0) {
    const ch = line[i]!;
    if (inDoubleQuote) {
      if (ch === "\\") { i += i + 1 < line.length ? 2 : 1; continue; }
      if (ch === '"') return i;
    }
    if (ch === "<") {
      const closeLen = svgCloseTagLen(line, i, inDoubleQuote);
      if (closeLen) { i += closeLen; depth--; continue; }
      if (startsWithSvgTag(line, i, inDoubleQuote)) {
        const nested = scanSvgOpenTag(line, i, inDoubleQuote);
        i = nested.next;
        if (nested.closedJson) return i;
        if (!nested.selfClosing) depth++;
        continue;
      }
    }
    i++;
  }
  return i;
}
function scanNonBase64(line: string, payloadStart: number, prev: string, prevEscaped: boolean, inDoubleQuote: boolean) {
  if ((prev === '"' || prev === "'") && prevEscaped) {
    let i = payloadStart;
    while (i < line.length) {
      const ch = line[i]!;
      if (ch === "\\") {
        if (line[i + 1] === prev) return i;
        i += i + 1 < line.length ? 2 : 1;
        continue;
      }
      if (ch === prev || inDoubleQuote && ch === '"') return i;
      i++;
    }
    return line.length;
  }
  if ((prev === '"' || prev === "'") && !prevEscaped) {
    let i = payloadStart;
    while (i < line.length) {
      const ch = line[i]!;
      if (ch === "\\") { i += i + 1 < line.length ? 2 : 1; continue; }
      if (ch === prev || inDoubleQuote && ch === '"') return i;
      i++;
    }
    return line.length;
  }
  const svgAt = skipInlineWs(line, payloadStart, inDoubleQuote);
  if (startsWithSvgTag(line, svgAt, inDoubleQuote)) return scanSvg(line, svgAt, inDoubleQuote);
  const closer = OPEN_TO_CLOSE[prev];
  let i = payloadStart;
  while (i < line.length) {
    const ch = line[i]!;
    if (UNQUOTED_STOP.has(ch) || ch === closer) break;
    if (inDoubleQuote && ch === "\\") {
      if (line[i + 1] === '"' || escapedBreakLen(line, i) > 0 || escapedInlineWsLen(line, i) > 0) break;
      i += i + 1 < line.length ? 2 : 1;
      continue;
    }
    i++;
  }
  return i;
}
function sanitizeImageLine(line: string) {
  if (!DATA_IMAGE_FAST_RE.test(line)) return { text: line, b64Tail: undefined };
  const firstNonWs = skipInlineWs(line, 0, false);
  let lastNonWs = line.length;
  while (lastNonWs > firstNonWs && inlineWsLen(line, lastNonWs - 1, false) > 0) lastNonWs--;
  let pos = 0, quotePos = 0, inDoubleQuote = false, out = "", replaced = false;
  while (pos < line.length) {
    const hit = findDataImage(line, pos);
    if (!hit) break;
    const { start, headerStart } = hit;
    let h = headerStart;
    while (h < line.length && line[h] !== "," && !HEADER_STOP.has(line[h]!)) h++;
    const lineStart = !replaced && start === firstNonWs;
    if (h >= line.length || line[h] !== ",") {
      if (lineStart && h >= lastNonWs) return { text: copy.activity.image, b64Tail: undefined };
      out += line.slice(pos, h);
      pos = h;
      continue;
    }
    inDoubleQuote = advanceQuoteState(line, quotePos, start, inDoubleQuote);
    quotePos = start;
    const isBase64 = h - headerStart >= 7 && asciiMatchesAt(line, h - 7, ";base64");
    const payloadStart = h + 1;
    const prev = start > 0 ? line[start - 1]! : "";
    const prevEscaped = (prev === '"' || prev === "'") && isEscapedAt(line, start - 1);
    const quotedUri = prev === '"' || prev === "'";
    const allowBreaks = inDoubleQuote && quotedUri;
    let end: number;
    let spanTail: B64Tail | undefined;
    if (isBase64) {
      const wsEnd = skipInlineWs(line, payloadStart, inDoubleQuote, allowBreaks);
      let totalB64 = 0, wrapLen = 0, sawPad = false, closedWrap = false;
      let alphabet: B64Alpha | undefined;
      if (wsEnd === payloadStart) {
        const first = scanB64Chunk(line, payloadStart);
        end = first.end;
        totalB64 = first.norm.length;
        wrapLen = totalB64 >= 60 ? totalB64 : 0;
        const firstInfo = first.norm ? analyzeB64Chunk(first.norm) : undefined;
        sawPad = firstInfo?.hasPad ?? first.norm.includes("=");
        alphabet = first.norm ? firstInfo?.alpha : "any";
        if (!isB64Boundary(line, end, inDoubleQuote)) {
          alphabet = undefined;
          if (lineStart) {
            end = line.length;
          } else {
            while (end < line.length && !isB64Boundary(line, end, inDoubleQuote)) {
              if (inDoubleQuote && line[end] === "\\" && end + 1 < line.length && line[end + 1] !== '"' && line[end + 1] !== "'") {
                end += 2;
                continue;
              }
              end++;
            }
          }
        }
        const allowFirstBreak = allowBreaks && totalB64 <= 4;
        if (alphabet && !sawPad && totalB64 > 0 && inlineWsLen(line, end, inDoubleQuote, allowFirstBreak) > 0) {
          const { run } = scanInlineB64Run(line, skipInlineWs(line, end, inDoubleQuote, allowFirstBreak), totalB64, alphabet, false, lineStart, prev, prevEscaped, inDoubleQuote, allowBreaks, firstInfo);
          if (run) {
            end = run.end;
            totalB64 = run.totalB64;
            alphabet = run.alphabet;
            sawPad = run.sawPad;
          }
        }
      } else if (wsEnd >= lastNonWs) {
        end = payloadStart;
        alphabet = "any";
      } else if (inDoubleQuote && escapedBreakLen(line, wsEnd) > 0) {
        end = wsEnd;
        alphabet = "any";
      } else {
        const scanned = scanInlineB64Run(line, wsEnd, 0, "any", true, lineStart, prev, prevEscaped, inDoubleQuote, allowBreaks);
        if (!scanned.run) {
          const skipTo = Math.max(wsEnd, scanned.scanEnd);
          out += line.slice(pos, skipTo);
          pos = skipTo;
          continue;
        }
        end = scanned.run.end;
        totalB64 = scanned.run.totalB64;
        wrapLen = scanned.run.chunkCount === 1 && totalB64 >= 60 ? totalB64 : 0;
        sawPad = scanned.run.sawPad;
        alphabet = scanned.run.alphabet;
      }
      if (alphabet && !sawPad && inDoubleQuote) {
        while (end < line.length) {
          const wsBeforeBrk = skipInlineWs(line, end, inDoubleQuote);
          const brk = escapedBreakLen(line, wsBeforeBrk);
          if (!brk) break;
          const nextStart = skipInlineWs(line, wsBeforeBrk + brk, inDoubleQuote);
          const cont = scanContinuationLine(line, nextStart, totalB64, wrapLen, alphabet, true, prev, prevEscaped, inDoubleQuote);
          if (!cont) break;
          alphabet = cont.alphabet;
          end = cont.end;
          totalB64 += cont.len;
          if (cont.sawPad) { sawPad = true; break; }
          if (!cont.continues || cont.len < 16 || wrapLen > 0 && cont.len < wrapLen) { closedWrap = true; break; }
          if (!wrapLen) wrapLen = cont.len;
        }
      }
      if ((end === payloadStart || totalB64 === 0 && end === wsEnd) && !(lineStart && payloadStart >= lastNonWs)) {
        const skipTo = wsEnd > payloadStart ? wsEnd : payloadStart;
        out += line.slice(pos, skipTo);
        pos = skipTo;
        continue;
      }
      if (alphabet && !sawPad && !closedWrap && (totalB64 > 0 || lineStart) && end >= lastNonWs) {
        spanTail = { total: totalB64, wrapLen, alphabet };
      }
    } else {
      end = scanNonBase64(line, payloadStart, prev, prevEscaped, inDoubleQuote);
      if (end === payloadStart && !(lineStart && payloadStart >= lastNonWs)) {
        out += line.slice(pos, payloadStart);
        pos = payloadStart;
        continue;
      }
      if (lineStart && end > payloadStart && end < line.length && !startsWithSvgTag(line, skipInlineWs(line, payloadStart, inDoubleQuote), inDoubleQuote)) {
        end = line.length;
      }
    }
    if (lineStart && end >= lastNonWs) {
      return { text: copy.activity.image, b64Tail: spanTail };
    }
    out += line.slice(pos, start) + copy.activity.image;
    replaced = true;
    if (spanTail) return { text: out, b64Tail: spanTail };
    pos = end;
    quotePos = !inDoubleQuote && prev === '"' && !prevEscaped && line[end] === '"' ? end + 1 : end;
  }
  return { text: replaced ? out + line.slice(pos) : line, b64Tail: undefined };
}
export function sanitizeImageText(text: string) {
  if (!DATA_IMAGE_FAST_RE.test(text)) return text;
  const parts = text.split(/(\r?\n)/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const { text: cleaned, b64Tail } = sanitizeImageLine(parts[i]!);
    out.push(cleaned);
    let lastSep = parts[i + 1] ?? "";
    let suffix = "";
    if (b64Tail) {
      let { total: totalB64, wrapLen, alphabet } = b64Tail;
      while (i + 2 < parts.length) {
        const rawLine = parts[i + 2]!;
        const start = skipInlineWs(rawLine, 0, false);
        const cont = scanContinuationLine(rawLine, start, totalB64, wrapLen, alphabet, false, "", false, false);
        if (!cont) break;
        alphabet = cont.alphabet;
        i += 2;
        lastSep = parts[i + 1] ?? "";
        totalB64 += cont.len;
        if (!cont.continues) {
          const rest = sanitizeImageLine(rawLine.slice(cont.end));
          if (rest.b64Tail) {
            totalB64 = rest.b64Tail.total;
            wrapLen = rest.b64Tail.wrapLen;
            alphabet = rest.b64Tail.alphabet;
            out.push(rest.text);
            continue;
          }
          suffix = rest.text;
          break;
        }
        if (cont.sawPad || cont.len < 16 || wrapLen > 0 && cont.len < wrapLen) break;
        if (!wrapLen) wrapLen = cont.len;
      }
    }
    if (suffix) out.push(suffix);
    out.push(lastSep);
  }
  return out.join("");
}

export function boundedValue(value: unknown) {
  let count = 512, remaining = 64000, cutAny = false;
  function visit(item: unknown, depth: number, key?: string): unknown {
    if (depth > 12 || count-- <= 0) { cutAny = true; return; }
    if (typeof item === "string") {
      if (remaining <= 0) { cutAny = true; return; }
      const sanitized = sanitizeImageText(item);
      const limit = Math.min(remaining, 8000);
      let text = sanitized;
      if (sanitized.length > limit) {
        cutAny = true;
        text = key && commandKeys.includes(key) ? cut(sanitized, limit) + "\n\n" + copy.activity.commandTruncated : tailKept(sanitized, limit).text;
      }
      remaining -= text.length;
      return text;
    }
    if (!item || typeof item !== "object") return item;
    if (Array.isArray(item)) {
      const out: unknown[] = [];
      for (let i = 0; i < item.length; i++) {
        if (count <= 0) { cutAny = true; break; }
        const nested = visit(item[i], depth + 1);
        if (nested !== undefined) out.push(nested);
      }
      return out;
    }
    const src = item as Json, out: Json = {};
    const imgObj = src.type === "image", imgMime = typeof src.mimeType === "string" && /^image\//i.test(src.mimeType);
    for (const k in src) {
      if (!Object.hasOwn(src, k)) continue;
      if (count <= 0) { cutAny = true; break; }
      const isImg = imgObj && (k === "data" || k === "blob" || k === "base64")
        || imgMime && (k === "blob" || k === "base64");
      const nested = isImg ? copy.activity.image : visit(src[k], depth + 1, k);
      if (nested !== undefined) {
        if (k === "__proto__") Object.defineProperty(out, k, { value: nested, enumerable: true, configurable: true, writable: true });
        else out[k] = nested;
      }
    }
    return out;
  }
  return { value: visit(value, 0), cut: cutAny };
}

export const TOOL_CALL = "tool_call";
export function unwrapToolCall(call: BuzzCall): BuzzCall {
  if (call.tool === TOOL_CALL) {
    const outer = fields(call.input), inner = typeof outer?.name === "string" ? outer : fields(outer?.arguments) ?? fields(outer?.tool_input);
    const name = typeof inner?.name === "string" ? inner.name.trim() : "";
    if (name && name !== TOOL_CALL) return { tool: name, input: fields(inner?.arguments) ?? {} };
  }
  return call;
}
export function proxiedBuzzCall(value: unknown) {
  const { ServerName, ToolName, Arguments } = fields(value) ?? {};
  if (typeof ServerName === "string" && /^buzz(?:_[0-9a-f]{8})?$/.test(lc(ServerName.trim())) && typeof ToolName === "string" && ToolName.trim()) {
    return unwrapToolCall({ tool: ToolName.trim(), input: Arguments });
  }
}
export function namedBuzzCall(label: string | undefined, input: unknown) {
  const tool = label?.match(/^(?:(?:mcp__)?buzz__|mcp_buzz(?:_[0-9a-f]{8})?_|buzz[:.\s]+)([a-z0-9_]+)$/i)?.[1];
  if (tool) return unwrapToolCall({ tool, input });
}
export const isMessageTool = (name?: string) => /^(?:send|reply_in_subthread)$/i.test(name ?? "");
export const isProxiedMcpTool = (name?: string, title?: string) => name === "call_mcp_tool" || title === "call_mcp_tool" || /^MCP Tool\b/i.test(title ?? "");
const unprefix = (title: string) => title.replace(/^(?:run|running|ran)\s+/i, "");
export const cleanToolTitle = (title?: string) => title ? unprefix(title.trim()).replace(/\?$/, "") : undefined;
export function formatMcpToolName(name?: string, title?: string, raw?: unknown) {
  if (isProxiedMcpTool(name, title)) {
    const buzz = proxiedBuzzCall(raw);
    if (buzz) return "buzz." + buzz.tool;
    const server = clean(fields(raw)?.ServerName), tool = clean(fields(raw)?.ToolName);
    if (server && tool) return server + "." + tool;
  }
  for (const c of [name?.trim().replace(/\?$/, ""), cleanToolTitle(title)]) {
    if (!c) continue;
    const buzz = namedBuzzCall(c, raw);
    if (buzz) return "buzz." + buzz.tool;
    const m = /^mcp__([^_][^]*?)__(.+)$/i.exec(c);
    if (m) return m[1] + "." + m[2];
  }
}

const metadata = new Map<string, readonly [string, string, string]>();
for (const [names, title, kind, live = title] of [
  ["run_command shell bash", "Run command", "execute", "Shell"],
  ["manage_task", "Manage task", "execute"],
  ["read_file view_file", "Read", "read"],
  ["list_dir list_files", "List directory", "read", "ListFiles"],
  ["write_file write_to_file", "Write", "edit"],
  ["edit_file replace_file_content multi_replace_file_content", "Edit", "edit"],
  ["delete_file", "Delete", "delete", "Edit"],
  ["move_file", "Move", "move", "Edit"],
  ["grep_search grep", "Grep", "search"],
  ["find_by_name glob", "files", "search", "Glob"],
  ["search_web web_search websearch web-search", "Web search", "fetch", "WebSearch"],
  ["web_fetch read_url_content", "Web fetch", "fetch", "WebFetch"],
  ["invoke_subagent", "Subagent", "other", "Agent"],
  ["swarm", "Swarm", "other"],
  ["schedule", "Schedule", "other"],
] as const) for (const n of names.split(" ")) metadata.set(n, [title, kind, live]);

const generic = new Map<string, string>([["grep", "Grep"], ["grep search", "Grep"], ["files", "files"], ["find files", "files"]]);
for (const w of ["Read", "Edit", "Write", "Delete", "Move"]) { const l = lc(w); generic.set(l, w); generic.set(l + " file", w); }

export function isGenericCommandTitle(title?: string) {
  const l = clean(title);
  return !l || /^(?:(?:run|running|ran|execute|executing|executed)\s+)?(?:run_command|command|shell|bash|terminal)\??$/i.test(l);
}
export function isGenericMcpTitle(title?: string) {
  const l = clean(title);
  return !l || /^MCP Tool\b/i.test(l) || /^(?:(?:run|running|ran)\s+)?(?:mcp__[^_]+__|mcp_buzz(?:_[0-9a-f]{8})?_|buzz__|call_mcp_tool)\S*\??$/i.test(l);
}
export const isGenericToolTitle = (title?: string) => isGenericCommandTitle(title) || isGenericMcpTitle(title) || metadata.has(lc(clean(title)));
export const isPlaceholderToolName = (name: string) => isGenericToolTitle(name) || generic.has(lc(name));
export const extractToolSummary = (raw: unknown) => first(raw, ["toolSummary", "tool_summary"]);
export const isSubagentTool = (name?: string, title?: string) =>
  name === "invoke_subagent" || name === "start_subagent" || /^(?:run |running |ran |invoke |invoking |invoked )?(?:start_subagent|invoke_subagent|subagent)\b/i.test(title?.trim() ?? "");
export const isQuestionTool = (name?: string, title?: string, mcp = false) => !mcp && (name === "ask_question" || /^(?:run|running|ran)\s+ask_question\??$/i.test(title?.trim() ?? ""));
export function isNativeTool(toolName: string, name?: string, title?: string, kind?: string, mcp = false) {
  if (mcp || kind && kind !== "other") return false;
  if (name === toolName) return true;
  if (title === undefined) return false;
  const t = title.trim();
  const rest = t.startsWith("Run ") ? t.slice(4) : t.startsWith("Running ") ? t.slice(8) : undefined;
  return rest !== undefined && (rest === toolName || rest.length === toolName.length + 1 && rest.endsWith("?") && rest.startsWith(toolName));
}
export const isSwarmTool = (name?: string, title?: string, mcp = false) => !mcp && (name === "swarm" || /^(?:run |running |ran )?swarm\??(?:\b|$)/i.test(title?.trim() ?? ""));
const swarmNames = new Set<string>(["swarm", "post_message", "read_board", "swarm_wait"]);
const swarmTitleRe = /^(?:run|running|ran) (swarm|post_message|read_board|swarm_wait)\??$/i;
export function swarmTool(name?: string, title?: string, mcp = false): SwarmTool | undefined {
  if (mcp) return;
  if (name && swarmNames.has(name)) return name as SwarmTool;
  return title?.trim().match(swarmTitleRe)?.[1]?.toLowerCase() as SwarmTool | undefined;
}

const finished = new Set(["completed", "failed", "cancelled"]);
const MULTIPLEX_RE = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):\s*\S/i;
export function multiplexedChildSessionId(sessionId: string, data: Json) {
  const u = data.sessionUpdate;
  if (u !== "tool_call" && u !== "tool_call_update" && u !== "tool_call_content_chunk" || typeof data.toolCallId !== "string") return;
  const m = MULTIPLEX_RE.exec(data.toolCallId);
  if (m && lc(m[1]) !== lc(sessionId.trim())) return m[1];
}

export function updateStepsPlans() {
  const pending = new Map<string, { content: string; priority: "medium"; status: string }[] | undefined>();
  return (sid: string, data: Json): Json | undefined => {
    const id = data.toolCallId, u = data.sessionUpdate;
    if (u !== "tool_call" && u !== "tool_call_update" || typeof id !== "string" || data._meta?.is_mcp_tool_call === true || multiplexedChildSessionId(sid, data)) return data;
    const key = sid + "\0" + id;
    if (!pending.has(key)) {
      if (data.title !== "Run update_steps" || data.kind != null && data.kind !== "other") return data;
      if (pending.size >= 256) pending.delete(pending.keys().next().value!);
    }
    const entries = Array.isArray(data.rawInput?.steps) ? data.rawInput.steps.flatMap((r: Json) =>
      typeof r?.title === "string" && r.status !== "skipped"
        ? [{ content: r.title, priority: "medium" as const, status: r.status === "done" ? "completed" : typeof r.status === "string" ? r.status : "pending" }] : [])
      : pending.get(key);
    if (finished.has(data.status)) { pending.delete(key); if (data.status === "completed" && entries?.length) return { sessionUpdate: "plan", entries }; }
    else pending.set(key, entries);
  };
}

const shell = /^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/;
export function unwrapShellCommand(command: string) {
  const text = command.trim(), m = shell.exec(text);
  if (!m) return text;
  const body = m[2] ?? "";
  return m[1] === "'" ? body.replace(/'"'"'|'\\''/g, "'") : body.replace(/\\([\\"$\x60])/g, "$1");
}
export function extractCommandTitle(input: unknown, output?: unknown) {
  const cmd = first(input, commandKeys) ?? first(output, ["commandLine", "command_line"]);
  const unwrapped = cmd && unwrapShellCommand(cmd);
  return unwrapped ? cap(unwrapped, 240) : undefined;
}
const lookups = ["Query", "query"], patterns = ["Pattern", "pattern"];
export function extractSearchTitle(name: string | undefined, input: unknown) {
  const tool = lc(name?.trim()), grep = tool === "grep" || tool === "grep_search";
  if (!grep && tool !== "find_by_name" && tool !== "glob") return;
  const q = first(input, grep ? [...lookups, ...patterns] : [...patterns, ...lookups]);
  return q ? cap(q, 160) : grep ? "Grep" : "files";
}

export function swarmToolTitle(tool: SwarmTool, raw: unknown): { title: string; kind: "think" | "other" } {
  if (tool === "swarm_wait") return { title: "Wait for swarm board", kind: "think" };
  const input = fields(raw) ?? {}, get = (k: string) => clean(input[k]) ?? "";
  const opt = (k: string, pre: string, fallback: string, post = "") => { const v = get(k); return v ? pre + v + post : fallback; };
  const name = get("name").replace(/^@/, ""), ch = get("channel").replace(/^#/, ""), worker = name ? " @" + name : "";
  let title = "Run swarm";
  if (tool === "read_board") title = input.status === true ? "Read swarm status" : ch && ch !== "main" && ch !== "*" ? "Read #" + ch : "Read swarm board";
  else if (tool === "post_message") title = ch && ch !== "main" ? "Post to #" + ch : "Post to swarm board";
  else switch (lc(get("action"))) {
    case "add": {
      const n = Math.max(Array.isArray(input.tasks) ? input.tasks.length : 0, Number.isFinite(input.n) ? Math.trunc(input.n) : 0);
      title = n > 1 ? `Add ${n} swarm workers${name ? ` (@${name}-1..${n})` : ""}` : "Add swarm worker" + worker;
      break;
    }
    case "kill": title = "Stop swarm worker" + worker; break;
    case "status": title = "Check swarm status"; break;
    case "models": title = "List swarm models"; break;
    case "model": title = opt("model", `Switch ${name ? "@" + name + " model" : "swarm model"} to `, "Switch swarm model" + (name ? " for" + worker : "")); break;
    case "title": title = opt("title", 'Set swarm title "', "Set swarm title", '"'); break;
    case "channel": title = opt("op", "Swarm channel ", "Manage swarm channels", ch ? " #" + ch : ""); break;
    case "join": title = opt("swarm", "Join swarm ", "Join swarm"); break;
  }
  return { title, kind: "other" };
}

export const isWebSearchTool = (name?: string) => typeof name === "string" && metadata.get(lc(name.trim()))?.[2] === "WebSearch";
export const isWebSearchName = isWebSearchTool;
export const formatWebSearchTitle = (query: string) => "Web search: " + query;
export function webSearchQuery(title: string | undefined, kind: string | undefined, locations: unknown, raw: unknown, name?: string) {
  const input = fields(raw);
  if (!input) return;
  if (isWebSearchTool(name)) return clean(input.query);
  if (name?.trim() || !/^search(?:ed|ing)\??$/i.test(title?.trim() ?? "") ||
      lc(kind) !== "search" && lc(kind) !== "fetch" || Array.isArray(locations) && locations.length > 0) return;
  if (Object.keys(input).every(k => k === "query" || k === "domain")) return clean(input.query);
}
export function humanizeToolName(name: string) {
  const title = name.trim();
  if (!title) return copy.activity.tool;
  const lowTitle = lc(title), standard = formatMcpToolName(title) ?? metadata.get(lowTitle)?.[0] ?? generic.get(lowTitle);
  if (standard) return standard;
  if (!/\s/.test(title) && /[_-]/.test(title)) {
    const words = title.split(/[_-]+/).filter(Boolean).join(" ");
    if (words) return words[0]!.toUpperCase() + words.slice(1);
  }
  return title;
}
export const exactToolKind = (name: string) => metadata.get(lc(name.trim()))?.[1];
export function toolKindForName(name: string) {
  const trimmed = name.trim();
  if (!trimmed || isProxiedMcpTool(trimmed) || namedBuzzCall(trimmed, undefined) || /^mcp__/i.test(trimmed)) return;
  return exactToolKind(trimmed) ?? (/edit|replace/i.test(trimmed) ? "edit" : /read|view/i.test(trimmed) ? "read" : /search|grep|find/i.test(trimmed) ? "search" : undefined);
}
export function extractToolPaths(value: unknown) {
  const input = fields(value);
  return [...new Set(fileKeys.map(k => input?.[k]).filter((p): p is string => typeof p === "string" && !!p.trim()))];
}

function programs(command: string) {
  const body = shell.exec(command.trim())?.[2] ?? command, names = new Set<string>();
  let words: string[] = [], word = "", quote = "", depth = 0, occupied = false;
  const isAssign = (tok: string) => {
    const pre = /^[A-Za-z_]\w*/.exec(tok)?.[0];
    if (!pre) return false;
    let tail = tok.slice(pre.length);
    if (tail[0] === "[") {
      let open = 1, i = 1;
      while (open && i < tail.length) open += Number(tail[i] === "[") - Number(tail[i++] === "]");
      if (open || i < 3) return false;
      tail = tail.slice(i);
    }
    return /^\+?=/.test(tail);
  };
  const unwrapNice = (list: readonly string[], start: number) => {
    let i = start + 1;
    for (;;) {
      const opt = list[i];
      if (opt === "--") return list[i + 1] ? i + 1 : start;
      if (!opt?.startsWith("-")) return opt ? i : start;
      if (opt === "-n" || opt === "--adjustment") {
        if (!/^[+-]?\d+$/.test(list[i + 1] ?? "")) return start;
        i += 2;
      } else if (/^(?:(?:-n|--adjustment=)[+-]?|--?)\d+$/.test(opt)) i++;
      else return start;
    }
  };
  const unwrapTime = (list: readonly string[], start: number) => {
    let i = start + 1;
    if (list[i] === "-p") i++;
    if (list[i] === "--") return list[i + 1] ? i + 1 : start;
    while (i < list.length && isAssign(list[i]!)) i++;
    const next = list[i];
    return next && !next.startsWith("-") ? i : start;
  };
  const endWord = () => { if (occupied) words.push(word); word = ""; occupied = false; };
  const endCmd = () => {
    endWord();
    let idx = words.findIndex(v => v && !isAssign(v));
    while (idx >= 0) {
      const base = words[idx]!.split("/").at(-1);
      const next = base === "nice" ? unwrapNice(words, idx) : base === "time" ? unwrapTime(words, idx) : idx;
      if (next <= idx) break;
      idx = next;
    }
    const n = idx >= 0 ? words[idx]?.split("/").at(-1) : undefined;
    if (n && /^[\w.+-]+$/.test(n)) names.add(n);
    words = [];
  };
  for (let i = 0; i < body.length; i++) {
    const c = body.charAt(i);
    if (c === "\\" && quote !== "'") { occupied = true; word += body.charAt(++i); }
    else if (quote) { if (c === quote) quote = ""; else word += c; }
    else if (c === "'" || c === '"') { quote = c; occupied = true; }
    else if (!depth && /[|;&\n]/.test(c)) endCmd();
    else if (!depth && /\s/.test(c)) endWord();
    else {
      if (c === "[" && (depth || /^[A-Za-z_]\w*$/.test(word))) depth++;
      if (c === "]" && depth) depth--;
      occupied = true; word += c;
    }
  }
  endCmd();
  const list = [...names];
  return list.length > 3 ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more` : list.join(", ") || undefined;
}
const brief = (text?: string) => text && cap(text, 80);
const shortPath = (path?: string) => brief(path?.split("/").filter(Boolean).at(-1) ?? path);
const shortQuery = (q?: string) => q && (/^https?:\/\//i.test(q) && URL.canParse?.(q) ? new URL(q).hostname || brief(q) : brief(q));
const live = (tool: string, target?: string): LiveStep => target ? { tool, target } : { tool };
const kindFallback: Record<string, string> = { read: "Read", edit: "Edit", delete: "Edit", move: "Edit", execute: "Shell", fetch: "WebFetch", search: "Grep" };

function liveTool(snap: ToolSnapshot) {
  const { name, rawInput: input, mcp } = snap, title = clean(snap.title) ?? "";
  const explicit = extractToolSummary(input), summary = brief(explicit ?? first(input, ["description", "Role", "role"]));
  const path = shortPath(snap.path ?? first(input, fileKeys)), query = first(input, ["query", "Query", "pattern", "Pattern", "url", "Url"]);
  const cmd = first(input, ["CommandLine", "command", "cmd"]), server = clean(input?.ServerName), tool = clean(input?.ToolName);
  const proxied = server && tool && isProxiedMcpTool(name, title);
  const buzz = lc(((proxied ? proxiedBuzzCall(input) : undefined) ?? namedBuzzCall(clean(name)?.replace(/\?$/, ""), input) ?? namedBuzzCall(cleanToolTitle(title), input))?.tool);
  if (buzz) return { tool: isMessageTool(buzz) ? "send" : buzz === "read" ? "read" : summary ?? buzz, origin: "buzz" as const };
  if (proxied) return live(brief(server + ": " + tool)!);
  const swarm = swarmTool(name, title, mcp);
  if (swarm) return live(brief(swarmToolTitle(swarm, input).title)!);
  const kind = lc(snap.kind), lowTitle = lc(title);
  if (!mcp && (isWebSearchTool(clean(name)) || isWebSearchTool(cleanToolTitle(title)))) {
    return live("WebSearch", shortQuery(query ?? title.match(/^"(.+)"\s+on\s+Web$/i)?.[1]?.trim() ?? title.match(/^web search:\s*(.+)$/i)?.[1]?.trim()));
  }
  const web = !clean(name) && webSearchQuery(title, kind, snap.hasLocations ? [true] : [], input);
  if (web) return live("WebSearch", shortQuery(web));
  const shellStep = () => summary ? live("Bash", summary) : cmd || title ? live("Shell", cmd && programs(cmd)) : undefined;
  const verb = metadata.get(lowTitle)?.[2];
  if (isGenericCommandTitle(title) && (kind === "execute" || cmd || explicit || verb === "Shell")) return shellStep();
  const target = summary || path || shortQuery(query);
  if (/\s/.test(title)) {
    const candidate = target || (cmd && programs(cmd));
    return live(title, candidate && !lowTitle.includes(lc(candidate)) ? candidate : undefined);
  }
  switch (verb ?? (/edit|replace/.test(lowTitle) && kind !== "read" ? "Edit" : kindFallback[kind])) {
    case "Shell": return shellStep();
    case "Write": case "Read": case "Edit": case "ListFiles": return live(verb ?? (kind === "read" ? "Read" : "Edit"), path);
    case "WebFetch": return live("WebFetch", shortQuery(query));
    case "Glob": case "Grep": return live(verb ?? "Grep", shortQuery(query) ?? path);
  }
  if (isSubagentTool(name, title)) return live("Agent", summary);
  if (title) return live(title, target);
}

const STEP_THINKING: LiveStep = Object.freeze({ tool: "Thinking" });
const STEP_WRITING: LiveStep = Object.freeze({ tool: "Writing reply" });
const STEP_TODO: LiveStep = Object.freeze({ tool: "TodoWrite" });
const STEP_COMPACTING: LiveStep = Object.freeze({ tool: "Compacting" });
export function stepFromUpdate(data: Json, tools: Map<string, ToolSnapshot>): LiveStep | undefined {
  const type = data.sessionUpdate;
  if (type === "agent_thought_chunk" || type === "agent_message_chunk") {
    if (data.content?.type === "text" && typeof data.content.text === "string" && /\S/.test(data.content.text)) {
      return type === "agent_thought_chunk" ? STEP_THINKING : STEP_WRITING;
    }
  } else if (type === "plan" || type === "plan_update") return STEP_TODO;
  else if (type === "compaction_summary_chunk" || type === "compaction_update" && !finished.has(data.status)) return STEP_COMPACTING;
  else if (type === "tool_call" || type === "tool_call_update") {
    const id = typeof data.toolCallId === "string" ? data.toolCallId : "", snap = tools.get(id) ?? {};
    for (const k of ["name", "title", "kind"] as const) if (typeof data[k] === "string" && data[k].trim()) snap[k] = data[k];
    if (Array.isArray(data.locations) && data.locations.length) {
      snap.hasLocations = true;
      const path = data.locations.map((l: Json) => clean(l?.path)).find(Boolean);
      if (path) snap.path = path;
    }
    if (fields(data.rawInput)) snap.rawInput = { ...snap.rawInput, ...data.rawInput };
    if (typeof data.status === "string") snap.status = data.status;
    if (data._meta?.is_mcp_tool_call === true) snap.mcp = true;
    if (id) tools.set(id, snap);
    if (type !== "tool_call_update" || !finished.has(snap.status ?? "")) return liveTool(snap);
  }
}
export const stepSignature = ({ origin, tool, target }: LiveStep) => [origin, tool, target].join("\0");
