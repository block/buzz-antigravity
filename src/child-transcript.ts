import { decode, lines } from "./state";
import { decodeArg, resultText } from "./work";
import type { Json, Step } from "./host";
import {
  clean, cut, extractCommandTitle, extractSearchTitle, extractToolPaths, extractToolSummary, fields, formatMcpToolName,
  formatWebSearchTitle, humanizeToolName, isSubagentTool, isSwarmTool, isWebSearchTool, swarmTool, swarmToolTitle, toolKindForName,
} from "./tools";

const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
const limit = (s: string, max = 4000) => s.length <= max ? s : cut(s, max - 1) + "…";
const FAILED_STATUS_RE = /^(ERROR|FAILED|CANCELLED|CANCELED)$/;
const DELIVERED_RE = /<SYSTEM_MESSAGE>[^\S\n]*\n\s*\[Message\]/;
const failed = (s: unknown) => FAILED_STATUS_RE.test(str(s).toUpperCase());
const BOUNDARY = new Set(["PLANNER_RESPONSE", "SYSTEM_MESSAGE", "USER_INPUT", "ERROR_MESSAGE"]);
const ACTIVE = new Set(["RUNNING", "PENDING", "IN_PROGRESS"]);
const SHELL = new Set(["run_command", "shell", "bash"]);

function delivered(text: string) {
  const start = text.startsWith("[Message]") ? 0 : text.search(DELIVERED_RE);
  if (start < 0) return "";
  const end = text.indexOf("</SYSTEM_MESSAGE>", start), body = text.slice(start, end < 0 ? undefined : end), i = body.indexOf(" content=");
  return i < 0 ? "" : body.slice(i + 9).trim();
}
export function latestPlannerModel(transcript?: string) {
  if (!transcript) return;
  let end = transcript.length;
  while (end > 0) {
    const nl = transcript.lastIndexOf("\n", end - 1);
    const line = transcript.slice(nl + 1, end).trim();
    if (line) {
      const step = decode(line), model = step?.type === "PLANNER_RESPONSE" ? str(step.model) : "";
      if (model) return model;
    }
    if (nl < 0) break;
    end = nl;
  }
}
function toolStep(name: string, args: unknown, res: Json | undefined, id: string, finalize: boolean): Step {
  const raw = fields(args), input = raw ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, decodeArg(v)])) : args ?? {};
  const prog = str(res?.status).toUpperCase();
  const status = !res || ACTIVE.has(prog) ? finalize ? "cancelled" : "in_progress" : failed(prog) ? "failed" : "completed";
  const err = str(res?.error), out = resultText(res?.content);
  const output = status === "failed" || status === "cancelled" ? err || out : out || err;
  const swarm = swarmTool(name), disp = swarm && swarmToolTitle(swarm, input), toolKind = disp?.kind ?? toolKindForName(name);
  const summary = extractToolSummary(input), web = isWebSearchTool(name) && clean(fields(input)?.query), paths = extractToolPaths(input);
  const title = disp ? limit(disp.title, 160) : formatMcpToolName(name, undefined, input)
    ?? (summary ? limit(summary, 160) : web ? limit(formatWebSearchTitle(web), 160)
      : (SHELL.has(name.trim().toLowerCase()) ? extractCommandTitle(input) : extractSearchTitle(name, input)) ?? humanizeToolName(name));
  return {
    kind: "tool", id, name: title, status, ...(toolKind && { toolKind }),
    ...(isSubagentTool(name) || isSwarmTool(name) ? { subagent: true } : {}),
    ...(paths.length && { paths }), input: limit(JSON.stringify(input), 1000), ...(output && { result: limit(output) }),
  };
}
const SWARM_WAKE_RE = /^\[swarm\] new board message #\d+\b/;
const SWARM_ASSIGN_RE = /^You have just started\. Your assignment\b/;
const TRUNCATION_MARKER = /<truncated \d+ bytes>/;
const CUT_PROBE_LENGTH = 64;
const CUT_EDGE_SLACK = 4;
function echoesPrompt(steps: Json[], requested: string) {
  const echoes = new Set<number>(), first = steps[0];
  if (first?.step_index !== 0) return echoes;
  const norm = (v: string) => v.replace(/\r\n/g, "\n").trim(), expected = norm(requested);
  if (!expected) {
    if (first.type === "SYSTEM_MESSAGE") echoes.add(0);
    return echoes;
  }
  const parts = expected.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
  const truncatedExact = (row: Json, body: string) => {
    if (!Array.isArray(row.truncated_fields) || !row.truncated_fields.includes("content")) return false;
    const m = TRUNCATION_MARKER.exec(body);
    if (!m) return false;
    const pre = body.slice(0, m.index).trimEnd(), post = body.slice(m.index + m[0].length).trimStart();
    const head = pre.slice(0, -CUT_EDGE_SLACK), tail = post.slice(CUT_EDGE_SLACK);
    const headProbe = head.slice(-CUT_PROBE_LENGTH), tailProbe = tail.slice(0, CUT_PROBE_LENGTH);
    if (headProbe.length === CUT_PROBE_LENGTH && tailProbe.length === CUT_PROBE_LENGTH) {
      const at = expected.indexOf(headProbe);
      return at >= 0 && expected.indexOf(tailProbe, at + headProbe.length) >= 0;
    }
    if (pre.length > 0 && post.length > 0 && pre.length + post.length <= expected.length
      && expected.startsWith(pre) && expected.endsWith(post)) return true;
    return head.length > 0 && tail.length > 0 && head.length + tail.length <= expected.length
      && expected.startsWith(head) && expected.endsWith(tail);
  };
  const stepBody = (row: Json) => row.type === "SYSTEM_MESSAGE" ? norm(delivered(str(row.content))) : norm(str(row.content));
  const matchesExact = (row: Json, body: string) => body === expected || truncatedExact(row, body);
  const matchesSwarmAssignment = (row: Json, body: string) => {
    if (!SWARM_ASSIGN_RE.test(body)) return false;
    if (matchesExact(row, body)) return true;
    const bodyAt = body.indexOf("\n\n");
    const assignBody = bodyAt >= 0 ? body.slice(bodyAt + 2).trim() : body;
    return parts.every(part => assignBody.includes(part)) || truncatedExact(row, assignBody);
  };
  let end = -1, sawWake = false;
  for (let i = 0; i < steps.length; i++) {
    const row = steps[i]!;
    if (row.type === "CHECKPOINT") continue;
    if (row.type !== "SYSTEM_MESSAGE" && row.type !== "USER_INPUT") break;
    const body = stepBody(row);
    if (!body) {
      if (row.type === "SYSTEM_MESSAGE") continue;
      break;
    }
    if (sawWake) {
      if (matchesSwarmAssignment(row, body)) { end = i; break; }
      if (row.type === "SYSTEM_MESSAGE" && SWARM_WAKE_RE.test(body)) continue;
      break;
    }
    if (matchesExact(row, body) || matchesSwarmAssignment(row, body)) { end = i; break; }
    if (row.type === "SYSTEM_MESSAGE" && SWARM_WAKE_RE.test(body)) { sawWake = true; continue; }
    break;
  }
  if (end >= 0) {
    for (let i = 0; i <= end; i++) echoes.add(steps[i]!.step_index);
    const next = steps[end + 1];
    if (steps[end]!.type === "SYSTEM_MESSAGE" && next?.type === "USER_INPUT") {
      const nb = stepBody(next);
      if (nb && (matchesExact(next, nb) || matchesSwarmAssignment(next, nb))) echoes.add(next.step_index);
    }
  }
  return echoes;
}
export function transcriptSteps(transcript: string, childId: string, launchPrompt: string, finalize = false, truncated = false) {
  const byIdx = new Map<number, Json>();
  for (const line of lines(transcript)) {
    const row = decode(line), idx = row?.step_index;
    if (row && Number.isSafeInteger(idx) && idx >= 0 && typeof row.type === "string" && !byIdx.has(idx)) byIdx.set(idx, row);
  }
  const rows = [...byIdx.values()].sort((a, b) => a.step_index - b.step_index), echoes = echoesPrompt(rows, launchPrompt), steps: Step[] = [];
  let headCutOff = truncated;
  for (let i = 0; i < rows.length; i++) {
    const { type, content, thinking, error, tool_calls, step_index, status } = rows[i]!;
    if (echoes.has(step_index) || type === "CHECKPOINT") continue;
    if (headCutOff && !BOUNDARY.has(type)) continue;
    headCutOff = false;
    if (type === "SYSTEM_MESSAGE" || type === "USER_INPUT") {
      const p = type === "USER_INPUT" ? str(content) : delivered(str(content));
      if (p) steps.push({ kind: "asked", text: limit(p) });
    } else if (type === "PLANNER_RESPONSE") {
      const thought = str(thinking), out = str(content), fail = str(error);
      if (thought) steps.push({ kind: "thought", text: limit(thought) });
      if (out && out !== fail) steps.push({ kind: "text", text: limit(out) });
      if (fail) steps.push({ kind: "notice", severity: "error", title: limit(fail) });
      if (Array.isArray(tool_calls)) for (const [pos, raw] of tool_calls.entries()) {
        const call = fields(raw);
        if (!call || typeof call.name !== "string" || !call.name.trim()) continue;
        while (rows[i + 1]?.type === "CHECKPOINT") i++;
        const next = rows[i + 1], outcome = next && !BOUNDARY.has(next.type) ? rows[++i] : undefined;
        steps.push(toolStep(call.name, call.args, outcome, `child:${childId}:${step_index}:${pos}`, finalize));
      }
    } else if (type === "ERROR_MESSAGE" || failed(status)) {
      const fail = str(error) || resultText(content);
      if (fail) steps.push({ kind: "notice", severity: "error", title: limit(fail) });
    }
  }
  return steps;
}
