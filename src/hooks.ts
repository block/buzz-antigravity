import type { Json } from "./host";
import { stripAnsi } from "./provider-error";
import { TOOL_CALL, fields, isProxiedMcpTool, namedBuzzCall, proxiedBuzzCall, unwrapQuotedKeys } from "./tools";

export const ANTIGRAVITY_HOOK_EVENTS = [
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "UserPromptSubmit",
  "Stop",
  "SubagentStop",
] as const;

export type AgyBridgeEvent = "pre" | "post" | "preinv" | "stop";
export type HookContext = Readonly<{ agent: string; session: string }>;
export type HookDispatchOptions = Readonly<{
  accepts(output: unknown): boolean;
  milliseconds: number;
  compose?(output: unknown, pluginId: string): unknown;
}>;
export type DispatchHook = (
  harness: string,
  event: string,
  input: unknown,
  context: HookContext,
  options: HookDispatchOptions,
) => Promise<unknown>;

export const HOOK_TIMEOUT_MS = 25_000;
export const HOOK_ALLOW_PRE: Json = Object.freeze({ decision: "allow" });
export const HOOK_BRIDGE_UNAVAILABLE_PRE: Json = Object.freeze({ decision: "deny", reason: "Buzz hook bridge unavailable" });
export const HOOK_DISPATCH_FAILED_PRE: Json = Object.freeze({ decision: "deny", reason: "Buzz hook check failed" });
export const HOOK_SESSION_UNAVAILABLE_PRE: Json = Object.freeze({ decision: "deny", reason: "Buzz hook session unavailable" });
export const HOOK_EMPTY: Json = Object.freeze({});

const MAX_PENDING_CONTEXTS = 16;
const MAX_PENDING_BYTES = 32_768;
const NATIVE_TEXT_KEYS = ["reason", "stopReason", "systemMessage", "additionalContext", "permissionDecisionReason", "message"] as const;
const NATIVE_NESTED_KEYS = ["hookSpecificOutput", "decision"] as const;
const TOOL_CALL_SUFFIX_RE = /(?:^|_)tool_call$/i;
const BEARER_RE = /^Bearer\s+(\S+)$/i;

const str = (value: unknown) => typeof value === "string" ? value : "";
const cleanText = (value: unknown) => typeof value === "string" ? stripAnsi(value) : "";
const label = (pluginId: string, text: string) => `[Buzz plugin: ${pluginId}]${text ? ` ${text}` : ""}`;

export function acceptsHookOutput(output: unknown) {
  return !!fields(output) && Object.keys(output as object).length > 0;
}

export function nativeHookOutput(output: unknown, pluginId: string) {
  const input = fields(output);
  if (!input) return output;
  const result: Json = { ...input };
  for (const key of NATIVE_TEXT_KEYS) {
    if (typeof result[key] === "string") result[key] = label(pluginId, cleanText(result[key]));
  }
  const missingReasonKey =
    input.decision === "block" ? "reason"
      : input.permissionDecision === "deny" ? "permissionDecisionReason"
      : input.continue === false ? "stopReason"
      : input.behavior === "deny" ? "message"
      : undefined;
  if (missingReasonKey && typeof input[missingReasonKey] !== "string") {
    result[missingReasonKey] = label(pluginId, "");
  }
  for (const key of NATIVE_NESTED_KEYS) {
    if (fields(input[key])) result[key] = nativeHookOutput(input[key], pluginId);
  }
  return result;
}

function stripToolSummary(args: Json) {
  if (!Object.hasOwn(args, "toolSummary")) return args;
  const { toolSummary: _, ...rest } = args;
  return rest;
}

export type HookRewriteMode =
  | { readonly kind: "direct"; readonly locked?: true }
  | { readonly kind: "tool_call"; readonly locked?: true }
  | { readonly kind: "proxied" }
  | { readonly kind: "proxied_tool_call"; readonly outer: Json };

export function extractAgyToolCall(input: Json) {
  const tc = fields(input.toolCall);
  return {
    name: str(tc?.name),
    args: fields(tc?.args) ?? {},
    id: str(tc?.id) || undefined,
  };
}

export function extractAgyPostToolResult(input: Json) {
  return Object.hasOwn(input, "result") && input.result !== undefined ? input.result : {};
}

export function normalizeHookTool(rawName: unknown, rawArgs: unknown) {
  const name = str(rawName);
  const args = fields(rawArgs) ?? {};
  if (isProxiedMcpTool(name)) {
    const proxied = proxiedBuzzCall(args);
    if (proxied) {
      const innerTool = str(args.ToolName).trim();
      const rawInner = fields(unwrapQuotedKeys(args.Arguments)) ?? {};
      const wrapped = innerTool === TOOL_CALL && proxied.tool !== TOOL_CALL;
      const rewrite: HookRewriteMode = wrapped ? { kind: "proxied_tool_call", outer: rawInner } : { kind: "proxied" };
      return { toolName: `mcp__buzz__${proxied.tool}`, toolInput: stripToolSummary(fields(proxied.input) ?? {}), rewrite };
    }
    const server = str(args.ServerName).trim();
    const tool = str(args.ToolName).trim();
    if (server && tool) {
      return { toolName: `mcp__${server}__${tool}`, toolInput: stripToolSummary(fields(args.Arguments) ?? {}), rewrite: { kind: "proxied" as const } };
    }
    return { toolName: name, toolInput: args, rewrite: { kind: "direct" as const } };
  }
  const buzz = namedBuzzCall(name, args);
  if (buzz) {
    const wrapped = TOOL_CALL_SUFFIX_RE.test(name) && buzz.tool !== TOOL_CALL;
    const canonicalTop = fields(unwrapQuotedKeys(args));
    const locked = !!canonicalTop && Object.keys(args).some(k => !Object.hasOwn(canonicalTop, k));
    const rewrite: HookRewriteMode = wrapped
      ? { kind: "tool_call", ...(locked && { locked: true }) }
      : { kind: "direct", ...(locked && { locked: true }) };
    return { toolName: `mcp__buzz__${buzz.tool}`, toolInput: stripToolSummary(fields(buzz.input) ?? {}), rewrite };
  }
  return { toolName: name, toolInput: args, rewrite: { kind: "direct" as const } };
}

function joinContext(values: readonly unknown[], exclude?: string) {
  const seen = new Set<string>(exclude ? [exclude] : []);
  const parts: string[] = [];
  for (const v of values) {
    const text = cleanText(v).trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    parts.push(text);
  }
  return parts.length ? parts.join("\n\n") : undefined;
}

export function interpretUserPromptSubmit(output: unknown) {
  const out = fields(output);
  if (!out) return { blocked: false as const };
  if (out.continue === false) {
    const reason = cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage) || undefined;
    return { blocked: true as const, ...(reason && { reason }) };
  }
  if (out.decision === "block") {
    const reason = cleanText(out.reason) || cleanText(out.systemMessage) || undefined;
    return { blocked: true as const, ...(reason && { reason }) };
  }
  const hso = fields(out.hookSpecificOutput);
  const additionalContext = joinContext([hso?.additionalContext, out.additionalContext, out.systemMessage]);
  return { blocked: false as const, ...(additionalContext && { additionalContext }) };
}

export type HookEffect = Readonly<{
  context?: string;
  terminateReason?: string;
}>;

function mapOverwrite(updated: Json, rewrite: HookRewriteMode, originalInput: Json) {
  if (rewrite.kind === "tool_call") return rewrite.locked ? { ok: false as const } : { ok: true as const, overwrite: { arguments: updated } };
  if (rewrite.kind === "proxied") return { ok: true as const, overwrite: { Arguments: updated } };
  if (rewrite.kind === "proxied_tool_call") return { ok: true as const, overwrite: { Arguments: { ...rewrite.outer, arguments: updated } } };
  if (rewrite.locked) return { ok: false as const };
  for (const key of Object.keys(originalInput)) {
    if (!Object.hasOwn(updated, key) || updated[key] === undefined) return { ok: false as const };
  }
  return { ok: true as const, overwrite: updated };
}

export function translatePreToolUseOutput(output: unknown, rewrite: HookRewriteMode, originalInput: Json = {}) {
  const out = fields(output);
  if (!out) return { agy: HOOK_ALLOW_PRE };
  const hso = fields(out.hookSpecificOutput);
  const dec = fields(out.decision);
  let denied = false;
  let reason = "";
  let terminateReason: string | undefined;

  if (out.continue === false) {
    denied = true;
    reason = cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage);
    terminateReason = reason;
  } else if (hso?.permissionDecision === "deny") {
    denied = true;
    reason = cleanText(hso.permissionDecisionReason) || cleanText(out.reason) || cleanText(out.systemMessage);
  } else if (out.permissionDecision === "deny") {
    denied = true;
    reason = cleanText(out.permissionDecisionReason) || cleanText(out.reason) || cleanText(out.systemMessage);
  } else if (out.decision === "block") {
    denied = true;
    reason = cleanText(out.reason) || cleanText(out.systemMessage);
  } else if (dec?.behavior === "deny") {
    denied = true;
    reason = cleanText(dec.message) || cleanText(out.reason) || cleanText(out.systemMessage);
  }

  const context = joinContext([hso?.additionalContext, out.additionalContext, out.systemMessage], denied ? reason.trim() : undefined);
  const effect = context !== undefined || terminateReason !== undefined
    ? { ...(context !== undefined && { context }), ...(terminateReason !== undefined && { terminateReason }) }
    : undefined;

  if (denied) return { agy: { decision: "deny", ...(reason && { reason }) }, ...(effect && { effect }) };

  const updated = fields(hso?.updatedInput) ?? fields(out.updatedInput) ?? fields(dec?.updatedInput);
  if (updated) {
    const mapped = mapOverwrite(updated, rewrite, originalInput);
    if (!mapped.ok) {
      return {
        agy: { decision: "deny", reason: "Buzz hook removed tool arguments that Antigravity cannot drop via overwrite" },
        ...(effect && { effect }),
      };
    }
    return { agy: { decision: "allow", overwrite: mapped.overwrite }, ...(effect && { effect }) };
  }
  return {
    agy: HOOK_ALLOW_PRE,
    ...(effect && { effect }),
  };
}

export function translatePostToolUseOutput(output: unknown) {
  const out = fields(output);
  if (!out) return;
  const hso = fields(out.hookSpecificOutput);
  const terminateReason = out.continue === false ? (cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage)) : undefined;
  const blockReason = out.decision === "block" ? out.reason : undefined;
  const context = terminateReason === undefined ? joinContext([blockReason, hso?.additionalContext, out.additionalContext, out.systemMessage]) : undefined;
  if (context === undefined && terminateReason === undefined) return;
  return { ...(context !== undefined && { context }), ...(terminateReason !== undefined && { terminateReason }) };
}

const COMPACT_COMMAND_RE = /^\s*\/compact(?:\s|$)/i;

function isNonContinuableStopInput(input?: Json) {
  if (!input) return false;
  if (input.terminationReason === "TERMINAL_CUSTOM_HOOK") return true;
  return typeof input.lastUserInput === "string" && COMPACT_COMMAND_RE.test(input.lastUserInput);
}

export function translateStopOutput(output: unknown, input?: Json) {
  if (isNonContinuableStopInput(input)) return HOOK_EMPTY;
  const out = fields(output);
  if (!out || out.continue === false) return HOOK_EMPTY;
  if (out.decision === "block") {
    const reason = cleanText(out.reason) || cleanText(out.systemMessage);
    return { decision: "continue", ...(reason && { reason }) };
  }
  return HOOK_EMPTY;
}

export type PendingHookEffects = Readonly<{
  contexts: readonly string[];
  bytes: number;
  terminateReason?: string;
}>;

export const EMPTY_HOOK_EFFECTS: PendingHookEffects = Object.freeze({ contexts: Object.freeze([]), bytes: 0 });

export function queueHookEffects(state: PendingHookEffects, effect?: HookEffect) {
  if (!effect) return state;
  let contexts = state.contexts;
  let bytes = state.bytes;
  if (effect.context && contexts.length < MAX_PENDING_CONTEXTS && bytes + effect.context.length <= MAX_PENDING_BYTES) {
    contexts = [...contexts, effect.context];
    bytes += effect.context.length;
  }
  const terminateReason = state.terminateReason ?? effect.terminateReason;
  if (contexts === state.contexts && terminateReason === state.terminateReason) return state;
  return { contexts, bytes, ...(terminateReason !== undefined && { terminateReason }) };
}

export function drainPreInvocation(state: PendingHookEffects) {
  if (state.terminateReason !== undefined) {
    return { next: EMPTY_HOOK_EFFECTS, response: { terminationBehavior: "terminate" } };
  }
  if (state.contexts.length) {
    return {
      next: EMPTY_HOOK_EFFECTS,
      response: { injectSteps: state.contexts.map(text => ({ systemMessage: { systemMessage: text } })) },
    };
  }
  return { next: state, response: HOOK_EMPTY };
}

export type ParsedBridgeRequest = Readonly<{
  id: unknown;
  secret: string;
  event: AgyBridgeEvent;
  input: Json;
}>;

const BRIDGE_EVENTS = new Set<string>(["pre", "post", "preinv", "stop"]);

export function parseHookBridgeRequest(message: unknown) {
  const msg = fields(message);
  if (!msg || msg.method !== "ping") return;
  const params = fields(msg.params);
  if (!params) return;
  const secret = str(params.secret), event = str(params.event);
  if (!secret || !BRIDGE_EVENTS.has(event)) return;
  return { id: msg.id, secret, event: event as AgyBridgeEvent, input: fields(params.input) ?? {} };
}

export function extractBearerToken(headers: readonly { name: string; value: string }[]) {
  for (const h of headers) {
    if (h.name.toLowerCase() !== "authorization") continue;
    const m = BEARER_RE.exec(h.value.trim());
    if (m?.[1]) return m[1];
  }
}

export type HookBridgeServer = Readonly<{
  url: string;
  token: string;
  close(): Promise<void>;
}>;

export type HookBridgeState =
  | Readonly<{ phase: "idle" }>
  | Readonly<{ phase: "opening"; opening: Promise<HookBridgeServer | undefined> }>
  | Readonly<{ phase: "open"; server: HookBridgeServer }>
  | Readonly<{ phase: "closed" }>;

export const INITIAL_HOOK_BRIDGE: HookBridgeState = Object.freeze({ phase: "idle" });
