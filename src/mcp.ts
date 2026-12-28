import type { Delivery, McpHandler } from "@buzz/author";
import type { Json } from "./host";
import { cut, fields, formatMcpToolName, isMessageTool, TOOL_CALL, unwrapQuotedKeys, unwrapToolCall } from "./tools";
export { isMessageTool, namedBuzzCall, proxiedBuzzCall, TOOL_CALL, unwrapToolCall, type BuzzCall } from "./tools";

type HostTool = Json & { name: string };
export type ProxyRequest =
  | { kind: "search"; query: string }
  | { kind: "call"; name: string; arguments: Json }
  | { kind: "refused"; result: Json };

const search = "tool_search", maxBytes = 8000, encoder = new TextEncoder();
const eager = new Set("send reply_in_subthread self_handoff edit delete react read search channel_list channel_get users dm mem_get mem_set mem_rm notes_get notes_set media_get".split(" "));
export const BUZZ_TOOL_PREFIX_LINE =
  'Buzz tool names: Buzz MCP tools are declared to you as `mcp_buzz_<name>` (for example `mcp_buzz_send`, `mcp_buzz_tool_search`, `mcp_buzz_tool_call`), so call the Buzz tools your instructions name bare with that prefix; native Antigravity tools take no prefix, and the `name` argument to `mcp_buzz_tool_call` stays bare (for example `"canvas_get"`).';
export const DEFERRED_TOOLS_LINE =
  "Deferred Buzz tools: only the everyday Buzz tools, `tool_search` and `tool_call` are declared directly. For any Buzz tool not declared directly, including one your instructions name (for example `canvas_get`, `canvas_set`, `agent_read`, `member_add`, `watch_add`, `interest_set`, `plugin_list`), call `tool_search` to get its schema and `tool_call({ name, arguments })` to run it. If `tool_search` is not declared, run it through `tool_call` too.";

const searchTool = {
  name: search,
  description: "Find Buzz tools you do not have yet. It finds tools, not messages. If tool_call is available, pass it the returned tool's name and your arguments. Search by name or purpose: canvases (canvas_*), channel changes (channel_create, channel_update, channel_archive), members (member_*), agents and teams (agent_*, team_*), pins, tabs, the channel's repo, Buzz help, and the tools that plugins add. Exact names work too.",
  inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 500 } }, required: ["query"] },
  annotations: { readOnlyHint: true, destructiveHint: false },
};
const callTool = {
  name: TOOL_CALL,
  description: "Invoke any Buzz MCP tool by exact name, tool_search included (it finds schemas).",
  inputSchema: { type: "object", properties: {
    name: { type: "string", description: "Exact Buzz MCP tool name." },
    arguments: { type: "object", description: "Arguments object for that tool." },
  }, required: ["name"] },
  annotations: { readOnlyHint: false, openWorldHint: false },
};
const content = (text: string) => [{ type: "text", text }];
const problem = (text: string) => ({ content: content(text), isError: true });
const refuse = (text: string): ProxyRequest => ({ kind: "refused", result: problem(text) });
const str = (v: unknown) => typeof v === "string" ? v : "";
export const notFound = (name: string) => problem(`Tool '${name}' not found`);
export function hostTools(value: unknown): HostTool[] {
  const list = fields(value)?.tools;
  return Array.isArray(list) ? list.filter(i => typeof fields(i)?.name === "string") : [];
}
export const listedTools = (value: unknown) => ({
  ...fields(value),
  tools: [
    ...hostTools(value).filter(t => eager.has(t.name)).map(t =>
      isMessageTool(t.name) ? { ...t, _meta: { ...fields(t._meta), "antigravity/alwaysLoad": true } } : t),
    searchTool, callTool,
  ],
});
export function proxyRequest(tool: unknown, args: unknown): ProxyRequest | undefined {
  let input = fields(args);
  if (tool === TOOL_CALL) {
    const name = str(input?.name).trim();
    if (!name) return refuse("name is required.");
    if (name === TOOL_CALL) return refuse("Cannot invoke 'tool_call' via tool_call.");
    const inner = input?.arguments;
    input = fields(inner);
    if (inner !== undefined && !input) return refuse("arguments must be a JSON object.");
    if (name !== search) return { kind: "call", name, arguments: input ?? {} };
  } else if (tool !== search) return;
  const query = input?.query;
  return typeof query === "string" && query.length <= 500 ? { kind: "search", query } : refuse("query must be a string of at most 500 characters.");
}
const TOOLS_TTL_MS = 60_000;
function serialized(v: unknown) {
  try {
    const raw = JSON.stringify(v);
    return { raw, bytes: encoder.encode(raw).length };
  } catch (err) { console.warn("Buzz MCP serialization failed:", err); }
}
export function searchTools(tools: readonly HostTool[], query: string) {
  const words = query.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
  const ranked = tools.flatMap(tool => {
    if (tool.name === search || tool.name === TOOL_CALL) return [];
    const name = tool.name.toLowerCase(), desc = str(tool.description).toLowerCase();
    const score = words.reduce((n, w) => n + (name === w ? 100 : name.includes(w) ? 3 : Number(desc.includes(w))), 0);
    return score ? [{ score, tool }] : [];
  }).sort((a, b) => b.score - a.score);
  const results: Json[] = [], parts: string[] = [];
  let used = 12;
  for (const { tool: { name, description, inputSchema } } of ranked.slice(0, 10)) {
    const basic = { name, description: str(description) }, full = { ...basic, inputSchema };
    const sep = results.length ? 1 : 0;
    const f = serialized(full);
    if (f && used + sep + f.bytes <= maxBytes) { results.push(full); parts.push(f.raw); used += sep + f.bytes; continue; }
    const b = serialized(basic);
    if (b && used + sep + b.bytes <= maxBytes) { results.push(basic); parts.push(b.raw); used += sep + b.bytes; continue; }
    if (!results.length) {
      const trunc = { name, description: cut(basic.description, 200) + " (Truncated: exceeds response budget.)" };
      results.push(trunc);
      parts.push(JSON.stringify(trunc));
    }
    break;
  }
  const answer = { tools: results };
  return { isError: false, structuredContent: answer, content: content(`{"tools":[${parts.join(",")}]}`) };
}
export function withExpectedSchema(response: unknown, schema: unknown) {
  const reply = fields(response), res = fields(reply?.result), items = res?.content;
  if (schema === undefined || res?.isError !== true || !Array.isArray(items) || items.length !== 1 || items[0]?.type !== "text") return response;
  const text = str(items[0].text) + "\nExpected inputSchema: " + JSON.stringify(schema);
  return encoder.encode(text).length > maxBytes ? response : { ...reply, result: { ...res, content: [{ ...items[0], text }] } };
}
export function withoutInstructions(response: unknown) {
  const reply = fields(response), res = fields(reply?.result);
  if (!res || !("instructions" in res)) return response;
  const clean = { ...res }; delete clean.instructions;
  return { ...reply, result: clean };
}
export function proxyBuzzTools(handler: McpHandler): McpHandler {
  let cachedTools: HostTool[] | undefined, cachedByName: Map<string, HostTool> | undefined, cachedAt = 0;
  const saveTools = (result: unknown) => {
    cachedTools = hostTools(result);
    cachedByName = new Map(cachedTools.map(t => [t.name, t]));
    cachedAt = Date.now();
    return cachedTools;
  };
  const loadTools = async (id: unknown, force = false) => {
    if (!force && cachedTools && Date.now() - cachedAt < TOOLS_TTL_MS) return { tools: cachedTools, cached: true };
    const raw = await handler({ jsonrpc: "2.0", id, method: "tools/list", params: {} }), res = fields(raw);
    if (!res?.result) return { raw };
    return { tools: saveTools(res.result), cached: false };
  };
  return async message => {
    const req = fields(message);
    if (!req) return handler(message);
    if (req.method === "initialize") return withoutInstructions(await handler(message));
    if (req.method === "tools/list") {
      const raw = await handler(message), res = fields(raw);
      if (!res?.result) return raw;
      saveTools(res.result);
      return { ...res, result: listedTools(res.result) };
    }
    if (req.method !== "tools/call") return handler(message);
    const params = fields(req.params);
    const rawArgs = params?.arguments;
    const callArgs = rawArgs === undefined ? undefined : unwrapQuotedKeys(rawArgs);
    const proxy = proxyRequest(params?.name, callArgs);
    if (!proxy) return handler(params && callArgs !== rawArgs ? { ...req, params: { ...params, arguments: callArgs } } : message);
    const answer = (result: Json) => ({ jsonrpc: "2.0", id: req.id, result });
    if (proxy.kind === "refused") return answer(proxy.result);
    const hit = await loadTools(req.id);
    if ("raw" in hit) return hit.raw;
    if (proxy.kind === "search") return answer(searchTools(hit.tools, proxy.query));
    let chosen = cachedByName?.get(proxy.name);
    if (!chosen && hit.cached) {
      const fresh = await loadTools(req.id, true);
      if ("raw" in fresh) return fresh.raw;
      chosen = cachedByName?.get(proxy.name);
    }
    if (!chosen) return answer(notFound(proxy.name));
    let forwardArgs = proxy.arguments;
    if (Object.hasOwn(forwardArgs, "toolSummary") && !Object.hasOwn(fields(chosen.inputSchema?.properties) ?? {}, "toolSummary")) {
      const { toolSummary: _stripped, ...rest } = forwardArgs;
      forwardArgs = rest;
    }
    let reply: unknown;
    try {
      reply = await handler({ ...req, params: { ...params, name: proxy.name, arguments: forwardArgs } });
    } catch (err) {
      cachedTools = undefined; cachedByName = undefined;
      throw err;
    }
    const replyRes = fields(fields(reply)?.result);
    if (!replyRes || replyRes.isError === true) { cachedTools = undefined; cachedByName = undefined; }
    return withExpectedSchema(reply, chosen.inputSchema);
  };
}
export type ReplyFacts = { posted: boolean; lastBuzzCall?: "worked" | "failed" };
export const NO_REPLY: ReplyFacts = { posted: false };
export function noteFrame(facts: ReplyFacts, data: Json): ReplyFacts {
  if (data.status !== "failed" || data.sessionUpdate !== "tool_call" && data.sessionUpdate !== "tool_call_update") return facts;
  const tool = formatMcpToolName(typeof data.name === "string" ? data.name : undefined, typeof data.title === "string" ? data.title : undefined, data.rawInput);
  return tool?.startsWith("buzz.") ? { ...facts, lastBuzzCall: "failed" } : facts;
}
export function noteCall(facts: ReplyFacts, req: Json, reply: Json | undefined): ReplyFacts {
  if (!reply?.result || reply.result.isError === true) return { ...facts, lastBuzzCall: "failed" };
  return { posted: facts.posted || isMessageTool(unwrapToolCall({ tool: String(req.params?.name), input: req.params?.arguments }).tool), lastBuzzCall: "worked" };
}
export const lostReply = (turn: ReplyFacts & { place: boolean; trigger: Delivery["trigger"]["type"]; hookTerminated?: boolean }) =>
  turn.place && turn.trigger === "mention" && !turn.posted && !turn.hookTerminated && turn.lastBuzzCall === "failed";
