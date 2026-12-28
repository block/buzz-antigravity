import { afterEach, describe, expect, it } from "vitest";
import { translateStopOutput } from "./hooks";
import { apply } from "./index";
import { proxyBuzzTools } from "./mcp";
import {
  ACTIVITY_KEY, type AnyRec, endTurn, flush, gate, resetDomEnv, seedSignedIn, toolCall, toolUpd, upd, useFakeClock, withHost,
} from "../test/harness.test-utils";

afterEach(resetDomEnv);

function makeDispatcher(
  handler: (event: string, input: AnyRec, context: { agent: string; session: string }) => unknown | Promise<unknown>,
  pluginId = "example.attention-governor",
) {
  const calls: { harness: string; event: string; input: AnyRec; context: { agent: string; session: string } }[] = [];
  const dispatchHook = async (
    harness: string,
    event: string,
    input: AnyRec,
    context: { agent: string; session: string },
    options: { accepts(v: unknown): boolean; milliseconds: number; compose?(v: unknown, id: string): unknown },
  ) => {
    calls.push({ harness, event, input, context });
    const raw = await handler(event, input, context);
    if (!options.accepts(raw)) return;
    return options.compose ? options.compose(raw, pluginId) : raw;
  };
  return { calls, dispatchHook };
}

describe("Antigravity plugin hooks, plugin-instructions & workspace AGENTS.md", () => {
  it("declares hook events, passes --add-dir workspace, shares one hook bridge & isolates secrets", async () => {
    seedSignedIn();
    const { calls, dispatchHook } = makeDispatcher(() => ({}));
    let hookedUrl = "";
    await withHost(apply, {
      dispatchHook,
      conversationFolder: (_m: string, place: { channelId: string }) => place.channelId === "repo-chan" ? "/repos/app" : undefined,
      agyOptions: { hold: true },
    }, async (h) => {
      expect(h.type.hooks?.events).toEqual(expect.arrayContaining([
        "PreToolUse", "PostToolUse", "PostToolUseFailure", "UserPromptSubmit", "Stop", "SubagentStop",
      ]));

      const d1 = h.makeDelivery("in default ws", { channelId: "c1", root: "r1" });
      const d2 = h.makeDelivery("in repo folder", { channelId: "repo-chan", root: "r2" });
      const p1 = h.type.run(d1.delivery), p2 = h.type.run(d2.delivery);
      await h.agy.waitForPrompt(2);

      const bridgeServers = h.mcp.servers.filter((s) => s.options?.sharedSession === true);
      expect(bridgeServers).toHaveLength(1);
      hookedUrl = bridgeServers[0].url;

      expect(h.agy.spawns).toHaveLength(2);
      const [s1, s2] = h.agy.spawns;
      for (const s of [s1, s2]) {
        const idx = s.args.indexOf("--add-dir");
        expect(idx).toBeGreaterThan(-1);
        expect(s.args[idx + 1]).toBe("/workspace");
        expect(s.env.BUZZ_AGY_HOOK_URL).toBe(hookedUrl);
        expect(s.env.BUZZ_AGY_HOOK_TOKEN).toMatch(/^tok-\d+$/);
        expect(s.env.BUZZ_AGY_HOOK_SECRET).toMatch(/^[0-9a-f-]{36}$/);
      }
      expect(s1.env.BUZZ_AGY_HOOK_SECRET).not.toBe(s2.env.BUZZ_AGY_HOOK_SECRET);
      const openedCwds = h.agy.frames.filter((f) => f.method === "session/new").map((f) => f.params.cwd).sort();
      expect(openedCwds).toEqual(["/repos/app", "/workspace"]);

      const badSecret = await h.mcp.rpc(hookedUrl, "ping", { secret: "00000000-0000-4000-8000-000000000000", event: "pre", input: { toolCall: { name: "run_command", args: {} } } });
      expect(badSecret.error?.code).toBe(-32600);
      const initReq = await h.mcp.rpc(hookedUrl, "initialize", {});
      expect(initReq.error?.code).toBe(-32601);
      expect(calls.filter((c) => c.event === "PreToolUse")).toHaveLength(0);

      h.mcp.close(hookedUrl);
      await flush();

      const activeSid1 = h.agy.promptFrames[0].params.sessionId;
      await expect(h.mcp.rpc(hookedUrl, "ping", {
        secret: s1.env.BUZZ_AGY_HOOK_SECRET, event: "pre",
        input: { conversationId: activeSid1, toolCall: { name: "run_command", args: {} } },
      })).rejects.toThrow(/closed/);
      expect(await bridgeServers[0].fn({
        jsonrpc: "2.0", id: 99, method: "ping",
        params: { secret: s1.env.BUZZ_AGY_HOOK_SECRET, event: "pre", input: { conversationId: activeSid1, toolCall: { name: "run_command", args: {} } } },
      })).toEqual({ decision: "deny", reason: "Buzz hook bridge unavailable" });

      s1.releaseNextPrompt({ stopReason: "end_turn" });
      s2.releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([p1, p2, d1.done(), d2.done()]);

      const d3 = h.makeDelivery("after bridge reopen", { channelId: "c3", root: "r3" });
      const p3 = h.type.run(d3.delivery);
      await h.agy.waitForPrompt(3);
      const reopened = h.mcp.servers.filter((s) => s.options?.sharedSession === true);
      expect(reopened).toHaveLength(2);
      expect(h.agy.spawns[2].env.BUZZ_AGY_HOOK_URL).toBe(reopened[1].url);
      h.agy.spawns[2].releaseNextPrompt({ stopReason: "end_turn" });
      await p3; await d3.done();
    });
  });

  it("runs UserPromptSubmit on turns, steers & runOnce, preserves plugin-instructions, blocks with 0 prompts & injects context", async () => {
    seedSignedIn();
    const restored: string[] = [];
    const govText = '<plugin-instructions plugin="example.attention-governor">\nTimers require interval_secs >= 1800.\n</plugin-instructions>';
    const { calls, dispatchHook } = makeDispatcher((event, input) => {
      if (event === "PreToolUse" && input.tool_name === "read_file") {
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", additionalContext: "Keep across steer" } };
      }
      if (event !== "UserPromptSubmit") return {};
      if (input.prompt.includes("QUIET_BLOCK")) return { decision: "block", reason: "Quiet hours active." };
      if (input.prompt.includes("CONTINUE_FALSE")) return { continue: false, stopReason: "Stopped by policy." };
      if (input.prompt.includes("ADD_CTX")) return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "Extra guard context" } };
      if (input.prompt.includes("THROW_HOOK")) throw new Error("boom");
      return {};
    });

    await withHost(apply, {
      dispatchHook,
      kitOverrides: {
        turnPrompt: async (d: AnyRec, _p: AnyRec, op: AnyRec) => ({
          text: `${d.trigger?.event?.content ?? ""}\n\n${govText}`,
          cursor: `cur:${op?.cursor ?? "0"}`,
          restore: () => { restored.push(d.trigger?.event?.content ?? ""); },
        }),
      },
      agyOptions: { hold: true },
    }, async (h) => {
      const blocked = await h.runTurn("QUIET_BLOCK wake", { channelId: "c1", root: "r1" });
      expect(blocked).toEqual({ ok: true });
      expect(h.agy.promptFrames).toHaveLength(0);
      expect(h.replies).toHaveLength(0);
      expect(restored).toEqual(["QUIET_BLOCK wake"]);
      await flush();
      expect(h.activityText()).toContain("[Buzz plugin: example.attention-governor] Quiet hours active.");

      const blockedRunOnce = h.makeStandaloneTurn("CONTINUE_FALSE timer wake", { key: "watch-quiet" });
      const roRes = await h.type.runOnce(blockedRunOnce.turn);
      expect(roRes).toEqual({ ok: true });
      expect(h.agy.promptFrames).toHaveLength(0);
      await flush();
      expect(h.activityText()).toContain("[Buzz plugin: example.attention-governor] Stopped by policy.");

      const allowedRo = h.makeStandaloneTurn(`ADD_CTX timer wake\n\n${govText}`, { key: "watch-ok" });
      const roPromise = h.type.runOnce(allowedRo.turn);
      await h.agy.waitForPrompt(1);
      const roBlocks = h.agy.promptFrames[0].params.prompt.map((b: AnyRec) => b.text).join("\n");
      expect(roBlocks).toContain("<context>\nScope: standalone\nAgent: owner/agent\n</context>");
      expect(roBlocks).toContain(govText);
      expect(roBlocks).toContain("[Buzz plugin: example.attention-governor] Extra guard context");
      h.agy.spawns.at(-1)!.releaseNextPrompt({ stopReason: "end_turn" });
      expect((await roPromise).ok).toBe(true);

      const d = h.makeDelivery("ADD_CTX main turn", { channelId: "c2", root: "r2" });
      const runP = h.type.run(d.delivery);
      await h.agy.waitForPrompt(2);
      const mainBlocks = h.agy.promptFrames[1].params.prompt.map((b: AnyRec) => b.text).join("\n");
      expect(mainBlocks).toContain(govText);
      expect(mainBlocks).toContain("[Buzz plugin: example.attention-governor] Extra guard context");

      const blockedSteer = h.makeDelivery("QUIET_BLOCK steer", { channelId: "c2", root: "r2" });
      await h.type.run(blockedSteer.delivery);
      expect(await blockedSteer.done()).toEqual({ ok: true });
      expect(h.agy.promptFrames).toHaveLength(2);
      expect(restored).toContain("QUIET_BLOCK steer");

      const activeSpawn = h.agy.spawns.at(-1)!;
      const activeSid = h.agy.promptFrames[1].params.sessionId;
      await h.mcp.rpc(activeSpawn.env.BUZZ_AGY_HOOK_URL, "ping", {
        secret: activeSpawn.env.BUZZ_AGY_HOOK_SECRET,
        event: "pre",
        input: { conversationId: activeSid, toolCall: { id: "tc-steer", name: "read_file", args: { Path: "/workspace/a" } } },
      });

      const ctxSteer = h.makeDelivery("ADD_CTX steer", { channelId: "c2", root: "r2" });
      await h.type.run(ctxSteer.delivery);
      await h.agy.waitForPrompt(3);
      const steerBlocks = h.agy.promptFrames[2].params.prompt.map((b: AnyRec) => b.text).join("\n");
      expect(steerBlocks).toContain(govText);
      expect(steerBlocks).toContain("[Buzz plugin: example.attention-governor] Extra guard context");
      expect(await h.mcp.rpc(activeSpawn.env.BUZZ_AGY_HOOK_URL, "ping", {
        secret: activeSpawn.env.BUZZ_AGY_HOOK_SECRET,
        event: "preinv",
        input: { conversationId: activeSid },
      })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Keep across steer" } }],
      });

      activeSpawn.releaseNextPrompt({ stopReason: "end_turn" });
      activeSpawn.releaseNextPrompt({ stopReason: "end_turn" });
      await runP;
      expect((await d.done()).ok).toBe(true);
      expect((await ctxSteer.done()).ok).toBe(true);

      const failOpen = h.makeDelivery("THROW_HOOK turn", { channelId: "c4", root: "r4" });
      const foP = h.type.run(failOpen.delivery);
      await h.agy.waitForPrompt(4);
      h.agy.spawns.at(-1)!.releaseNextPrompt({ stopReason: "end_turn" });
      await foP;
      expect((await failOpen.done()).ok).toBe(true);

      expect(calls.every((c) => c.harness === "com.squareup.antigravity/antigravity" && c.context.agent === "owner/agent" && !!c.context.session)).toBe(true);
    });
  });

  it("handles PreToolUse deny, Buzz tool_call unwrapping, updatedInput overwrite, context injection & continue:false", async () => {
    seedSignedIn();
    const { calls, dispatchHook } = makeDispatcher((event, input) => {
      if (event !== "PreToolUse") return {};
      if (input.tool_name === "mcp__buzz__watch_add") {
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "interval_secs below 1800s floor." } };
      }
      if (input.tool_name === "mcp__buzz__watch_update") {
        const { expires_at: _removed, ...rest } = input.tool_input;
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...rest, interval_secs: 1800 }, additionalContext: "Clamped interval to 1800s." } };
      }
      if (input.tool_name === "mcp__buzz__send") {
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { text: "rewritten" } } };
      }
      if (input.tool_name === "run_command" && input.tool_input.CommandLine === "rm -rf /") {
        return { decision: "block", reason: "Dangerous command." };
      }
      if (input.tool_name === "write_file") {
        return { continue: false, stopReason: "Write halt requested." };
      }
      if (input.tool_name === "edit_file") {
        return { decision: { behavior: "deny" } };
      }
      if (input.tool_name === "search_web") {
        throw new Error("hook crash");
      }
      return {};
    });

    await withHost(apply, { dispatchHook, agyOptions: { hold: true } }, async (h) => {
      const d = h.makeDelivery("tools test");
      const runP = h.type.run(d.delivery);
      await h.agy.waitForPrompt(1);
      const sid = h.agy.promptFrames[0].params.sessionId;
      const { BUZZ_AGY_HOOK_URL: url, BUZZ_AGY_HOOK_SECRET: secret } = h.agy.spawns[0].env;
      const callBridge = (event: string, input: AnyRec) => h.mcp.rpc(url, "ping", { secret, event, input });

      const deniedWatch = await callBridge("pre", {
        conversationId: sid, transcriptPath: "/tmp/t.jsonl",
        toolCall: { id: "tc-1", name: "mcp_buzz_tool_call", args: { name: "watch_add", arguments: { interval_secs: 60 }, toolSummary: "Add timer" } },
      });
      expect(deniedWatch).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] interval_secs below 1800s floor." });
      expect(calls[1].input).toMatchObject({
        session_id: sid, cwd: "/workspace", transcript_path: "/tmp/t.jsonl", hook_event_name: "PreToolUse",
        tool_name: "mcp__buzz__watch_add", tool_input: { interval_secs: 60 }, tool_use_id: "tc-1",
      });

      const deniedProxiedWatch = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-1b", name: "call_mcp_tool", args: { ServerName: "buzz_a1b2c3d4", ToolName: "tool_call", Arguments: { name: "watch_add", arguments: { interval_secs: 30 } } } },
      });
      expect(deniedProxiedWatch).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] interval_secs below 1800s floor." });

      const origProxiedArgs = { ServerName: "buzz", ToolName: "tool_call", Arguments: { name: "watch_update", arguments: { slug: "w2", interval_secs: 120, expires_at: "unbounded" } } };
      const rewrittenProxiedWatch = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-1c", name: "call_mcp_tool", args: origProxiedArgs },
      });
      expect(rewrittenProxiedWatch).toEqual({ decision: "allow", overwrite: { Arguments: { name: "watch_update", arguments: { slug: "w2", interval_secs: 1800 } } } });
      expect({ ...origProxiedArgs, ...rewrittenProxiedWatch.overwrite }.Arguments.arguments).toEqual({ slug: "w2", interval_secs: 1800 });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Clamped interval to 1800s." } }],
      });

      const origWrappedArgs = { name: "watch_update", arguments: { slug: "w1", interval_secs: 300, expires_at: "unbounded" }, toolSummary: "Update timer" };
      const rewrittenWatch = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-2", name: "mcp_buzz_tool_call", args: origWrappedArgs },
      });
      expect(rewrittenWatch).toEqual({ decision: "allow", overwrite: { arguments: { slug: "w1", interval_secs: 1800 } } });
      expect({ ...origWrappedArgs, ...rewrittenWatch.overwrite }.arguments).toEqual({ slug: "w1", interval_secs: 1800 });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Clamped interval to 1800s." } }],
      });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({});

      const origSendArgs = { text: "orig", toolSummary: "Send reply" };
      const rewrittenSend = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3", name: "mcp_buzz_send", args: origSendArgs },
      });
      expect(rewrittenSend).toEqual({ decision: "allow", overwrite: { text: "rewritten" } });
      expect({ ...origSendArgs, ...rewrittenSend.overwrite }).toEqual({ text: "rewritten", toolSummary: "Send reply" });
      const sendCall = calls.find((c) => c.event === "PreToolUse" && c.input.tool_use_id === "tc-3");
      expect(sendCall?.input.tool_name).toBe("mcp__buzz__send");
      expect(sendCall?.input.tool_input).toEqual({ text: "orig" });

      const droppedArgSend = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3b", name: "mcp_buzz_send", args: { text: "orig", channel: "other-chan", toolSummary: "Send reply" } },
      });
      expect(droppedArgSend).toEqual({
        decision: "deny",
        reason: "Buzz hook removed tool arguments that Antigravity cannot drop via overwrite",
      });

      const quotedDeferredDeny = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3c", name: "mcp_buzz_tool_call", args: { '"name"': "watch_add", '"arguments"': { '"interval_secs"': 60 }, '"toolSummary"': "Add timer" } },
      });
      expect(quotedDeferredDeny).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] interval_secs below 1800s floor." });
      expect(calls.find((c) => c.event === "PreToolUse" && c.input.tool_use_id === "tc-3c")?.input).toMatchObject({
        tool_name: "mcp__buzz__watch_add",
        tool_input: { interval_secs: 60 },
      });

      const quotedDirectOverwriteDenied = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3d", name: "mcp_buzz_send", args: { '"text"': "orig" } },
      });
      expect(quotedDirectOverwriteDenied).toEqual({
        decision: "deny",
        reason: "Buzz hook removed tool arguments that Antigravity cannot drop via overwrite",
      });
      expect(calls.find((c) => c.event === "PreToolUse" && c.input.tool_use_id === "tc-3d")?.input).toMatchObject({
        tool_name: "mcp__buzz__send",
        tool_input: { text: "orig" },
      });

      const quotedWrappedOverwriteDenied = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3e", name: "mcp_buzz_tool_call", args: { '"name"': "watch_update", '"arguments"': { '"slug"': "w3", '"interval_secs"': 60 } } },
      });
      expect(quotedWrappedOverwriteDenied).toEqual({
        decision: "deny",
        reason: "Buzz hook removed tool arguments that Antigravity cannot drop via overwrite",
      });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Clamped interval to 1800s." } }],
      });

      const tc3fArgs = { name: "watch_update", arguments: { '"slug"': "w4", '"interval_secs"': 60, '"expires_at"': "unbounded" } };
      const quotedInnerWrappedOverwriteOk = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3f", name: "mcp_buzz_tool_call", args: tc3fArgs },
      });
      expect(quotedInnerWrappedOverwriteOk).toEqual({ decision: "allow", overwrite: { arguments: { slug: "w4", interval_secs: 1800 } } });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Clamped interval to 1800s." } }],
      });

      const tc3gArgs = { ServerName: "buzz", ToolName: "tool_call", Arguments: { '"name"': "watch_update", '"arguments"': { '"slug"': "w5", '"interval_secs"': 60, '"expires_at"': "unbounded" } } };
      const quotedProxiedOverwriteOk = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-3g", name: "call_mcp_tool", args: tc3gArgs },
      });
      expect(quotedProxiedOverwriteOk).toEqual({ decision: "allow", overwrite: { Arguments: { name: "watch_update", arguments: { slug: "w5", interval_secs: 1800 } } } });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Clamped interval to 1800s." } }],
      });

      const forwarded: AnyRec[] = [];
      const proxied = proxyBuzzTools(async (message: unknown) => {
        const req = message as AnyRec;
        if (req.method === "tools/list") {
          return { jsonrpc: "2.0", id: req.id, result: { tools: [{ name: "watch_update", description: "update watch", inputSchema: { type: "object", properties: { slug: { type: "string" }, interval_secs: { type: "number" } } } }] } };
        }
        forwarded.push(req.params);
        return { jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: '{"ok":true}' }] } };
      });
      await proxied({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "tool_call", arguments: { ...tc3fArgs, ...quotedInnerWrappedOverwriteOk.overwrite } } });
      const merged3g = { ...tc3gArgs, ...quotedProxiedOverwriteOk.overwrite };
      await proxied({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: merged3g.ToolName, arguments: merged3g.Arguments } });
      expect(forwarded).toEqual([
        { name: "watch_update", arguments: { slug: "w4", interval_secs: 1800 } },
        { name: "watch_update", arguments: { slug: "w5", interval_secs: 1800 } },
      ]);

      const allowedRead = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-4", name: "read_file", args: { Path: "/workspace/a.md" } },
      });
      expect(allowedRead).toEqual({ decision: "allow" });

      const deniedCmd = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-5", name: "run_command", args: { CommandLine: "rm -rf /" } },
      });
      expect(deniedCmd).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Dangerous command." });

      const terminatedWrite = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-6", name: "write_file", args: { Path: "/tmp/x", Content: "hi" } },
      });
      expect(terminatedWrite).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Write halt requested." });
      const countBeforeQueued = calls.length;
      const blockedAfterTerminate = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-6b", name: "read_file", args: { Path: "/workspace/b.md" } },
      });
      expect(blockedAfterTerminate).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Write halt requested." });
      expect(calls.length).toBe(countBeforeQueued);
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({ terminationBehavior: "terminate" });

      const defaultDenyEdit = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-7", name: "edit_file", args: { Path: "/tmp/x" } },
      });
      expect(defaultDenyEdit).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor]" });

      const failedDispatchSearch = await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-8", name: "search_web", args: { query: "test" } },
      });
      expect(failedDispatchSearch).toEqual({ decision: "deny", reason: "Buzz hook check failed" });

      const preCountBeforeBad = calls.length;
      expect(await callBridge("pre", { conversationId: sid, toolCall: {} })).toEqual({
        decision: "deny", reason: "Buzz hook bridge unavailable",
      });
      expect(await callBridge("pre", {})).toEqual({
        decision: "deny", reason: "Buzz hook session unavailable",
      });
      expect(calls.length).toBe(preCountBeforeBad);

      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await runP;
      expect((await d.done()).ok).toBe(true);
      await flush();
      expect(h.activityText()).toContain("[Buzz plugin: example.attention-governor] Write halt requested.");
    });
  });

  it("dispatches PostToolUse vs PostToolUseFailure and Stop vs SubagentStop with last_assistant_message", async () => {
    seedSignedIn();
    const { calls, dispatchHook } = makeDispatcher((event, input) => {
      if (event === "PostToolUse" && input.tool_name === "mcp__buzz__send") {
        return { decision: "block", reason: "Double-check thread link." };
      }
      if (event === "PostToolUseFailure") {
        return { continue: false, stopReason: "Abort after failure." };
      }
      if (event === "Stop" && !input.stop_hook_active) {
        return { decision: "block", reason: "Include summary before stopping." };
      }
      if (event === "Stop" && input.stop_hook_active) {
        return { continue: false, decision: "block", reason: "Ignored when continue is false" };
      }
      if (event === "SubagentStop" && !input.stop_hook_active) {
        return { decision: "block", reason: "Subagent verify output." };
      }
      return {};
    });

    const promptReady = gate<{ sid: string; emit: (m: AnyRec) => void }>();
    await withHost(apply, {
      dispatchHook,
      agyOptions: {
        hold: true,
        answer: "",
        thought: "",
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/prompt") {
            promptReady.resolve({ sid: f.params.sessionId, emit: ctx.emit });
          }
          return false;
        },
      },
    }, async (h) => {
      const d = h.makeDelivery("post & stop test");
      const runP = h.type.run(d.delivery);
      const { sid, emit } = await promptReady.promise;
      await flush();

      upd({ emit }, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "First draft." } });
      toolCall({ emit }, sid, "tc-1", "Send");
      upd({ emit }, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Final " } });
      upd({ emit }, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "answer." } });
      toolCall({ emit }, sid, "tc-ws", "Read");
      upd({ emit }, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n" } });

      const { BUZZ_AGY_HOOK_URL: url, BUZZ_AGY_HOOK_SECRET: secret } = h.agy.spawns[0].env;
      const callBridge = (event: string, input: AnyRec) => h.mcp.rpc(url, "ping", { secret, event, input });

      expect(await callBridge("post", {
        conversationId: sid,
        toolCall: { id: "tc-1", name: "mcp_buzz_send", args: { text: "posted", toolSummary: "Send" } },
        result: "sent msg-123",
      })).toEqual({});
      const postSendCall = calls.find((c) => c.event === "PostToolUse" && c.input.tool_use_id === "tc-1");
      expect(postSendCall?.input.tool_response).toBe("sent msg-123");
      expect(await callBridge("post", {
        conversationId: "child-sub-1",
        toolCall: { id: "tc-1-sub", name: "mcp_buzz_send", args: { text: "sub posted" } },
        result: "sent sub-456",
      })).toEqual({});
      expect(await callBridge("preinv", { conversationId: "child-sub-1" })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Double-check thread link." } }],
      });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] Double-check thread link." } }],
      });

      expect(await callBridge("post", {
        conversationId: sid,
        toolCall: { id: "tc-2", name: "mcp_buzz_tool_call", args: { name: "watch_add", arguments: { interval_secs: 60 } } },
        error: "denied by hook",
      })).toEqual({});
      const failureCall = calls.find((c) => c.event === "PostToolUseFailure");
      expect(failureCall?.input).toMatchObject({
        session_id: sid, tool_name: "mcp__buzz__watch_add", error: "denied by hook",
      });
      expect(await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-2b", name: "read_file", args: { Path: "/workspace/c.md" } },
      })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Abort after failure." });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({ terminationBehavior: "terminate" });

      const stop1 = await callBridge("stop", { conversationId: sid, continuationActive: false });
      expect(stop1).toEqual({ decision: "continue", reason: "[Buzz plugin: example.attention-governor] Include summary before stopping." });
      const stopCall1 = calls.find((c) => c.event === "Stop" && !c.input.stop_hook_active);
      expect(stopCall1?.input.last_assistant_message).toBe("Final answer.");

      const stop2 = await callBridge("stop", { conversationId: sid, continuationActive: true });
      expect(stop2).toEqual({});
      const stopCall2 = calls.find((c) => c.event === "Stop" && c.input.stop_hook_active);
      expect(stopCall2?.input.last_assistant_message).toBeUndefined();

      const subStop1 = await callBridge("stop", { conversationId: "child-sub-1", continuationActive: false });
      expect(subStop1).toEqual({ decision: "continue", reason: "[Buzz plugin: example.attention-governor] Subagent verify output." });
      const subStop2 = await callBridge("stop", { conversationId: "child-sub-1", continuationActive: true });
      expect(subStop2).toEqual({});
      const subStopCalls = calls.filter((c) => c.event === "SubagentStop");
      expect(subStopCalls.map((c) => c.input.stop_hook_active)).toEqual([false, true]);
      expect(subStopCalls[0].input).toMatchObject({ session_id: sid, agent_id: "child-sub-1", stop_hook_active: false });
      expect(calls.filter((c) => c.event === "Stop")).toHaveLength(2);

      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await runP;
      expect((await d.done()).ok).toBe(true);
    });
  });

  it("denies unattributed PreToolUse during startup and attributes resuming/binding sessions positively", async () => {
    seedSignedIn();
    const { calls, dispatchHook } = makeDispatcher((event, input) => {
      if (event === "PreToolUse" && input.tool_name === "mcp__buzz__watch_add") {
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "bad timer" } };
      }
      if (event === "PreToolUse" && input.tool_name === "read_file") {
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", additionalContext: "from recovery" } };
      }
      return {};
    });

    const newStarted = gate<() => void>();
    const bindStarted = gate<() => void>();
    const resumeStarted = gate<() => void>();
    let holdNew = true, holdBind = false, holdResume = false;
    await withHost(apply, {
      dispatchHook,
      commandHandlers: {
        "setup-folder": async (input?: string) => {
          if (input?.startsWith("bind\n") && holdBind) {
            holdBind = false;
            await new Promise<void>((r) => bindStarted.resolve(r));
          }
          return input === "new\n" ? "/tmp/buzz-antigravity-setup-AbCd1234\n" : input?.startsWith("children\n") ? "absent\n" : "";
        },
      },
      agyOptions: {
        hold: true,
        onFrame: async (f: AnyRec) => {
          if (f.method === "session/new" && holdNew) {
            holdNew = false;
            holdBind = true;
            await new Promise<void>((r) => newStarted.resolve(r));
          } else if (f.method === "session/resume" && holdResume) {
            holdResume = false;
            await new Promise<void>((r) => resumeStarted.resolve(r));
          }
          return false;
        },
      },
    }, async (h) => {
      const sid = "11111111-1111-4111-8111-000000000001";
      const d = h.makeDelivery("startup attribution test");
      const runP = h.type.run(d.delivery);
      const releaseNew = await newStarted.promise;
      await flush();

      const { BUZZ_AGY_HOOK_URL: url, BUZZ_AGY_HOOK_SECRET: secret } = h.agy.spawns[0].env;
      const callBridge = (event: string, input: AnyRec) => h.mcp.rpc(url, "ping", { secret, event, input });

      expect(await callBridge("pre", {
        conversationId: "stray-recovered",
        toolCall: { id: "tc-stray", name: "run_command", args: { CommandLine: "echo hi" } },
      })).toEqual({ decision: "deny", reason: "Buzz hook session unavailable" });
      expect(calls.filter((c) => c.event === "PreToolUse")).toHaveLength(0);

      releaseNew();
      const releaseBind = await bindStarted.promise;
      await flush();

      expect(await callBridge("pre", {
        conversationId: "unrelated-conv",
        toolCall: { id: "tc-unrel", name: "run_command", args: { CommandLine: "echo hi" } },
      })).toEqual({ decision: "deny", reason: "Buzz hook session unavailable" });

      expect(await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-bind-deny", name: "mcp_buzz_tool_call", args: { name: "watch_add", arguments: { interval_secs: 10 } } },
      })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] bad timer" });
      expect(await callBridge("pre", {
        conversationId: sid,
        toolCall: { id: "tc-bind-ok", name: "read_file", args: { Path: "/workspace/a.md" } },
      })).toEqual({ decision: "allow" });
      expect(await callBridge("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] from recovery" } }],
      });

      releaseBind();
      await h.agy.waitForPrompt(1);
      await flush();
      expect(await callBridge("pre", {
        conversationId: "foreign-child",
        rootConversationId: "foreign-root",
        toolCall: { id: "tc-foreign", name: "read_file", args: { Path: "/workspace/a.md" } },
      })).toEqual({ decision: "deny", reason: "Buzz hook session unavailable" });

      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await runP;
      expect((await d.done()).ok).toBe(true);

      h.agy.spawns[0].exit(0);
      await flush();
      holdResume = true;
      const d2 = h.makeDelivery("resume attribution test");
      const runP2 = h.type.run(d2.delivery);
      const releaseResume = await resumeStarted.promise;
      await flush();

      const { BUZZ_AGY_HOOK_URL: url2, BUZZ_AGY_HOOK_SECRET: secret2 } = h.agy.spawns[1].env;
      const callBridge2 = (event: string, input: AnyRec) => h.mcp.rpc(url2, "ping", { secret: secret2, event, input });

      expect(await callBridge2("pre", {
        conversationId: "other-during-resume",
        toolCall: { id: "tc-res-stray", name: "run_command", args: { CommandLine: "echo hi" } },
      })).toEqual({ decision: "deny", reason: "Buzz hook session unavailable" });
      expect(await callBridge2("pre", {
        conversationId: sid,
        toolCall: { id: "tc-res-deny", name: "mcp_buzz_tool_call", args: { name: "watch_add", arguments: { interval_secs: 10 } } },
      })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] bad timer" });
      expect(await callBridge2("pre", {
        conversationId: sid,
        toolCall: { id: "tc-res-ctx", name: "read_file", args: { Path: "/workspace/r.md" } },
      })).toEqual({ decision: "allow" });

      releaseResume();
      await h.agy.waitForPrompt(2);
      await flush();
      expect(await callBridge2("preinv", { conversationId: sid })).toEqual({
        injectSteps: [{ systemMessage: { systemMessage: "[Buzz plugin: example.attention-governor] from recovery" } }],
      });
      h.agy.spawns[1].releaseNextPrompt({ stopReason: "end_turn" });
      await runP2;
      expect((await d2.done()).ok).toBe(true);
    });
  });

  it("preserves child hook effects across parent turns, tracks parked assistant text, blocks follow-up on root termination & stops reusing bridge-failed processes", async () => {
    seedSignedIn();
    const stopMessages: (string | undefined)[] = [];
    const { dispatchHook } = makeDispatcher((event, input) => {
      if (event === "PreToolUse" && input.tool_name === "write_file") {
        return { continue: false, stopReason: "Halt turn." };
      }
      if (event === "Stop") {
        stopMessages.push(input.last_assistant_message);
      }
      return {};
    });

    const clock = useFakeClock();
    try {
      await withHost(apply, {
        dispatchHook,
        supportsGuardedWake: true,
        agyOptions: {
          hold: true,
          answer: "",
          thought: "",
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method !== "session/prompt") return false;
            const text = f.params.prompt.map((b: AnyRec) => b.text).join("\n");
            if (text.includes("ask-open")) {
              toolCall(ctx, f.params.sessionId, "q1", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Proceed?", options: ["Yes", "No"] }] } });
              endTurn(ctx, f);
              return true;
            }
            if (text.includes("park-bg")) {
              upd(ctx, f.params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Turn 1 answer." } });
              toolCall(ctx, f.params.sessionId, "sc1", "schedule", { status: "in_progress", rawInput: { DurationSeconds: 600, Prompt: "check" } });
              endTurn(ctx, f);
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        const bgTurn = h.runTurn("park-bg", { channelId: "c-bg", root: "r-bg" });
        await h.agy.waitForPrompt(1);
        await clock.advance(4000);
        expect((await bgTurn).ok).toBe(true);
        const bgSpawn = h.agy.spawns[0], bgSid = h.agy.promptFrames[0].params.sessionId;
        const callBg = (event: string, input: AnyRec) => h.mcp.rpc(bgSpawn.env.BUZZ_AGY_HOOK_URL, "ping", { secret: bgSpawn.env.BUZZ_AGY_HOOK_SECRET, event, input });

        expect(await callBg("pre", {
          conversationId: "child-bg",
          rootConversationId: bgSid,
          toolCall: { id: "tc-child-halt", name: "write_file", args: { Path: "/tmp/x", Content: "x" } },
        })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Halt turn." });

        upd(bgSpawn, bgSid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Background " } });
        upd(bgSpawn, bgSid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "finished." } });
        await callBg("stop", { conversationId: bgSid, continuationActive: false });
        expect(stopMessages.at(-1)).toBe("Background finished.");

        const parentNext = h.makeDelivery("parent-next", { channelId: "c-bg", root: "r-bg" });
        const parentNextP = h.type.run(parentNext.delivery);
        await h.agy.waitForPrompt(2);
        await flush();
        expect(await callBg("pre", {
          conversationId: "child-bg",
          rootConversationId: bgSid,
          toolCall: { id: "tc-child-2", name: "read_file", args: { Path: "/workspace/a.md" } },
        })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Halt turn." });
        expect(await callBg("preinv", { conversationId: "child-bg", rootConversationId: bgSid })).toEqual({ terminationBehavior: "terminate" });
        bgSpawn.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1 } });
        await clock.advance(4000);
        await parentNextP;
        expect((await parentNext.done()).ok).toBe(true);

        expect((await h.runTurn("ask-open", { channelId: "c-q1", root: "r-q1" })).ok).toBe(true);
        const q1Spawn = h.agy.spawns[1], q1Sid = h.agy.promptFrames[2].params.sessionId;
        const q1Answer = h.makeDelivery("Yes", { channelId: "c-q1", root: "r-q1" });
        const q1AnswerP = h.type.run(q1Answer.delivery);
        await h.agy.waitForPrompt(4);
        await flush();
        toolUpd(q1Spawn, q1Sid, "q1", "completed", { name: "ask_question", title: "Run ask_question" });
        expect(await h.mcp.rpc(q1Spawn.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: q1Spawn.env.BUZZ_AGY_HOOK_SECRET,
          event: "pre",
          input: { conversationId: q1Sid, toolCall: { id: "tc-q1-halt", name: "write_file", args: { Path: "/tmp/y", Content: "y" } } },
        })).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Halt turn." });
        expect(await h.mcp.rpc(q1Spawn.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: q1Spawn.env.BUZZ_AGY_HOOK_SECRET,
          event: "preinv",
          input: { conversationId: q1Sid },
        })).toEqual({ terminationBehavior: "terminate" });
        const promptsBeforeEnd = h.agy.promptFrames.length;
        q1Spawn.releaseNextPrompt({ stopReason: "end_turn" });
        await q1AnswerP;
        expect((await q1Answer.done()).ok).toBe(true);
        expect(h.agy.promptFrames).toHaveLength(promptsBeforeEnd);

        expect((await h.runTurn("ask-open", { channelId: "c-q2", root: "r-q2" })).ok).toBe(true);
        const q2Spawn = h.agy.spawns[2], oldBridgeUrl = q2Spawn.env.BUZZ_AGY_HOOK_URL;
        h.mcp.close(oldBridgeUrl);
        await flush(20);
        expect(bgSpawn.ended + bgSpawn.killed).toBeGreaterThan(0);
        expect(q2Spawn.ended + q2Spawn.killed).toBeGreaterThan(0);

        let wakeIgnored = false;
        const staleWake = h.makeDelivery("bg wake", {
          channelId: "c-bg", root: "r-bg",
          trigger: { type: "plugin", plugin: "com.squareup.antigravity", text: "Background update\nAntigravity wake: stale-period" },
        });
        staleWake.delivery.ignored = () => { wakeIgnored = true; };
        await h.type.run(staleWake.delivery);
        expect(wakeIgnored).toBe(true);

        const q2Answer = h.makeDelivery("No", { channelId: "c-q2", root: "r-q2" });
        const q2AnswerP = h.type.run(q2Answer.delivery);
        await h.agy.waitForPrompt(promptsBeforeEnd + 2);
        await flush();
        const q2Replacement = h.agy.spawns.at(-1)!;
        expect(q2Replacement).not.toBe(q2Spawn);
        expect(q2Replacement.env.BUZZ_AGY_HOOK_URL).not.toBe(oldBridgeUrl);
        expect(await h.mcp.rpc(q2Replacement.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: q2Replacement.env.BUZZ_AGY_HOOK_SECRET,
          event: "pre",
          input: { conversationId: h.agy.promptFrames.at(-1)!.params.sessionId, toolCall: { id: "tc-q2-ok", name: "read_file", args: { Path: "/workspace/a.md" } } },
        })).toEqual({ decision: "allow" });
        q2Replacement.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1 } });
        await clock.advance(4000);
        await q2AnswerP;
        expect((await q2Answer.done()).ok).toBe(true);
      });
    } finally {
      clock.restore();
    }
  });

  it("resolves live session for late recovery termination, scopes termination across steers, and bounds shared bridge creation", async () => {
    seedSignedIn();
    const lateHook = gate<AnyRec>(), steerGate = gate<AnyRec>(), resumeGate = gate<() => void>();
    let holdResume = false;
    const { dispatchHook } = makeDispatcher(async (event, input) => {
      if (event === "PreToolUse" && input.tool_name === "write_file") return { continue: false, stopReason: "Halt root." };
      if (event === "PreToolUse" && input.tool_name === "edit_file") return lateHook.promise;
      if (event === "UserPromptSubmit" && input.prompt.includes("BLOCK_ME_LATER")) return steerGate.promise;
      return {};
    });

    const clock = useFakeClock();
    try {
      await withHost(apply, {
        dispatchHook,
        agyOptions: {
          hold: true,
          answer: "",
          thought: "",
          onFrame: async (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/resume" && holdResume) {
              holdResume = false;
              await new Promise<void>((r) => resumeGate.resolve(r));
              return false;
            }
            if (f.method === "session/prompt" && f.params.prompt.map((b: AnyRec) => b.text).join("\n").includes("ask-on-steer")) {
              toolCall(ctx, f.params.sessionId, "q-steer", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Steer question?", options: ["A", "B"] }] } });
              endTurn(ctx, f);
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        const d1 = h.makeDelivery("turn-1", { channelId: "c-s1", root: "r-s1" });
        const p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        await flush();
        const s1 = h.agy.spawns[0], sid1 = h.agy.promptFrames[0].params.sessionId;
        await h.mcp.rpc(s1.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: s1.env.BUZZ_AGY_HOOK_SECRET, event: "pre",
          input: { conversationId: sid1, toolCall: { id: "tc-s1", name: "write_file", args: { Path: "/tmp/a", Content: "a" } } },
        });
        await h.mcp.rpc(s1.env.BUZZ_AGY_HOOK_URL, "ping", { secret: s1.env.BUZZ_AGY_HOOK_SECRET, event: "preinv", input: { conversationId: sid1 } });
        const steerOk = h.makeDelivery("ask-on-steer", { channelId: "c-s1", root: "r-s1" });
        const steerOkP = h.type.run(steerOk.delivery);
        await h.agy.waitForPrompt(2);
        await flush();
        await Promise.all([p1, steerOkP]);
        expect((await d1.done()).ok).toBe(true);
        expect((await steerOk.done()).ok).toBe(true);
        expect(h.replies.some((r) => r.includes("Steer question?"))).toBe(true);

        const d2 = h.makeDelivery("turn-2", { channelId: "c-s2", root: "r-s2" });
        const p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(3);
        await flush();
        const s2 = h.agy.spawns[1], sid2 = h.agy.promptFrames[2].params.sessionId;
        toolCall(s2, sid2, "wf1", "Run run_workflow", { name: "run_workflow", status: "in_progress" });
        await h.mcp.rpc(s2.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: s2.env.BUZZ_AGY_HOOK_SECRET, event: "pre",
          input: { conversationId: sid2, toolCall: { id: "tc-s2", name: "write_file", args: { Path: "/tmp/b", Content: "b" } } },
        });
        const steerBlocked = h.makeDelivery("BLOCK_ME_LATER", { channelId: "c-s2", root: "r-s2" });
        const steerBlockedP = h.type.run(steerBlocked.delivery);
        await flush();
        s2.releaseNextPrompt({ stopReason: "end_turn" });
        await flush();
        steerGate.resolve({ decision: "block", reason: "Steer rejected." });
        await Promise.all([p2, steerBlockedP]);
        expect((await d2.done()).ok).toBe(true);
        expect((await steerBlocked.done()).ok).toBe(true);

        const d3 = h.makeDelivery("init-rec", { channelId: "c-rec", root: "r-rec" });
        const p3 = h.type.run(d3.delivery);
        await h.agy.waitForPrompt(4);
        await flush();
        const recSpawn1 = h.agy.spawns[2], recSid = h.agy.promptFrames[3].params.sessionId;
        toolCall(recSpawn1, recSid, "q-rec", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Resume?", options: ["Y"] }] } });
        recSpawn1.releaseNextPrompt({ stopReason: "end_turn" });
        await p3;
        expect((await d3.done()).ok).toBe(true);

        recSpawn1.exit(0);
        await flush();
        holdResume = true;
        const d3Ans = h.makeDelivery("Y", { channelId: "c-rec", root: "r-rec" });
        const p3Ans = h.type.run(d3Ans.delivery);
        const releaseResume = await resumeGate.promise;
        await flush();
        const recSpawn2 = h.agy.spawns[3];
        const lateCall = h.mcp.rpc(recSpawn2.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: recSpawn2.env.BUZZ_AGY_HOOK_SECRET, event: "pre",
          input: { conversationId: recSid, toolCall: { id: "tc-late", name: "edit_file", args: { Path: "/tmp/c" } } },
        });
        await flush();
        releaseResume();
        await h.agy.waitForPrompt(5);
        await flush();
        toolUpd(recSpawn2, recSid, "q-rec", "completed", { name: "ask_question", title: "Run ask_question" });
        lateHook.resolve({ continue: false, stopReason: "Late recovery halt." });
        expect(await lateCall).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Late recovery halt." });
        const beforeEnd = h.agy.promptFrames.length;
        recSpawn2.releaseNextPrompt({ stopReason: "end_turn" });
        await p3Ans;
        expect((await d3Ans.done()).ok).toBe(true);
        expect(h.agy.promptFrames).toHaveLength(beforeEnd);
        await flush();
        expect(h.activityText()).toContain("Late recovery halt.");
      });

      const hungServe = gate<AnyRec>();
      let sharedAttempts = 0, lateClosed = false;
      seedSignedIn();
      const withHungFirstBridge = (ctx: Parameters<typeof apply>[0]) => {
        const origServe = ctx.host.serveMcp!;
        return apply({
          ...ctx,
          host: {
            ...ctx.host,
            serveMcp: (handler: Parameters<typeof origServe>[0], opts?: Parameters<typeof origServe>[1]) => {
              if (opts?.sharedSession && ++sharedAttempts === 1) return hungServe.promise;
              return origServe(handler, opts);
            },
          },
        } as unknown as Parameters<typeof apply>[0]);
      };
      await withHost(withHungFirstBridge, { dispatchHook }, async (h) => {
        const first = h.runTurn("timeout-bridge", { channelId: "c-t1", root: "r-t1" });
        await flush();
        await clock.advance(31_000);
        expect((await first).ok).toBe(false);
        expect(sharedAttempts).toBe(1);

        hungServe.resolve({
          url: "http://127.0.0.1:49999/mcp",
          headers: [],
          closed: new Promise<void>(() => {}),
          close: async () => { lateClosed = true; },
        });
        await flush();
        expect(lateClosed).toBe(true);

        const second = h.runTurn("recover-bridge", { channelId: "c-t2", root: "r-t2" });
        await h.agy.waitForPrompt(1);
        await clock.advance(4000);
        expect((await second).ok).toBe(true);
        expect(sharedAttempts).toBe(2);
      });
    } finally {
      clock.restore();
    }
  });

  it("exempts root hook continue:false termination from lostReply after failed Buzz MCP call", async () => {
    seedSignedIn();
    const { dispatchHook } = makeDispatcher((event) => (event === "PostToolUseFailure" ? { continue: false, stopReason: "Halt after send error." } : {}));
    await withHost(apply, {
      dispatchHook,
      failTools: new Map([["send", { result: { isError: true, content: [{ type: "text", text: "rate limited" }] } }]]),
      agyOptions: { hold: true },
    }, async (h) => {
      const d = h.makeDelivery("mention-hook-term"), runP = h.type.run(d.delivery);
      await h.agy.waitForPrompt(1); await flush();
      const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
      expect((await h.mcp.rpc(h.mcp.latestUrl(), "tools/call", { name: "send", arguments: { text: "hi" } })).result?.isError).toBe(true);
      await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
        secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "post",
        input: { conversationId: sid, toolCall: { id: "tc-send", name: "mcp_buzz_send", args: { text: "hi" } }, error: "rate limited" },
      });
      sp.releaseNextPrompt({ stopReason: "end_turn" });
      await runP;
      expect((await d.done()).ok).toBe(true);
      expect(h.replies).toHaveLength(0);
      await flush();
      const saved = h.activityRows();
      expect(saved[0]?.[2]?.at(-1)?.outcome).toBe("done");
    });
  });

  it("holds unsettled 10s verification during pending Stop hooks and invalidates prior final step on continue", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    const enc = (s: string) => new TextEncoder().encode(s);
    try {
      seedSignedIn();
      const stopHold = gate<AnyRec>();
      let stopCalls = 0, sqlStep = 0;
      let rootTr = "";
      const { dispatchHook } = makeDispatcher((event) => {
        if (event !== "Stop") return {};
        return ++stopCalls === 1 ? stopHold.promise : {};
      });
      await withHost(apply, {
        profilePath: prof,
        dispatchHook,
        commandHandlers: {
          "session-log": async () => (sqlStep === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStep, type: 15, status: 3, payload: null, reached: 1 }])}\n`),
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(rootTr).length}\n${rootTr}`,
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("stop-hook-continue"), runP = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));

        sqlStep = 5;
        rootTr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "first" })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "first" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        const stopRpc = h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        stopHold.resolve({ decision: "block", reason: "Run one more check." });
        expect(await stopRpc).toEqual({ decision: "continue", reason: "[Buzz plugin: example.attention-governor] Run one more check." });
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);
        upd(sp, sid, { sessionUpdate: "usage_update", used: 105, size: 1000 });
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        sqlStep = 6;
        rootTr += `${JSON.stringify({ step_index: 6, type: "PLANNER_RESPONSE", status: "DONE", content: "continued" })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "continued" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
        await clock.advance(10_000);
        await runP;
        expect([(await doneP).ok, sp.ended + sp.killed > 0]).toEqual([true, true]);
      });

      for (const order of ["after-continue", "before-continue"] as const) {
        localStorage.clear(); seedSignedIn();
        const holdStop = gate<AnyRec>();
        let calls = 0, step = 0, failContinueLog = false, failedContinueReads = 0;
        let tr = "";
        const { dispatchHook: dh } = makeDispatcher((event) => (event === "Stop" ? (++calls === 1 ? holdStop.promise : {}) : {}));
        await withHost(apply, {
          profilePath: prof,
          dispatchHook: dh,
          commandHandlers: {
            "session-log": async () => {
              if (step === 0) return "431\nnosteps\n";
              if (failContinueLog) { failContinueLog = false; failedContinueReads++; return null; }
              return `431\n${JSON.stringify([{ max: step, type: 15, status: 3, payload: null, reached: 1 }])}\n`;
            },
            "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(tr).length}\n${tr}`,
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d1 = h.makeDelivery(`stop-rollback-${order}`), p1 = h.type.run(d1.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
          let settled = false; const done1 = d1.done().then((r) => (settled = true, r));
          step = 5;
          tr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "first" })}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "first" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          const stopRpc = h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
            secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
          });
          await flush();
          const ds = h.makeDelivery("blocked-steer"), ps = h.type.run(ds.delivery);
          await h.agy.waitForPrompt(2); await flush();
          const fSteer = sp.heldPrompts[1];
          const rejectSteer = () => sp.emit({ id: fSteer.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } });
          let stopRes: AnyRec;
          if (order === "before-continue") {
            rejectSteer(); await flush();
            holdStop.resolve({ decision: "block", reason: "Continue first." });
            stopRes = await stopRpc;
          } else {
            failContinueLog = true;
            holdStop.resolve({ decision: "block", reason: "Continue first." });
            stopRes = await stopRpc;
            await flush();
            rejectSteer(); await flush();
          }
          expect([stopRes, failedContinueReads]).toEqual([
            { decision: "continue", reason: "[Buzz plugin: example.attention-governor] Continue first." },
            order === "after-continue" ? 1 : 0,
          ]);
          upd(sp, sid, { sessionUpdate: "usage_update", used: 105, size: 1000 });
          await clock.advance(12_000);
          expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);
          step = 6;
          tr += `${JSON.stringify({ step_index: 6, type: "PLANNER_RESPONSE", status: "DONE", content: "real-cont" })}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "real-cont" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
          if (order === "after-continue") {
            sp.releaseNextPrompt({ stopReason: "end_turn" });
          } else {
            await clock.advance(10_000);
          }
          await p1;
          expect((await done1).ok).toBe(true);
          h.agy.state.hold = false;
          await h.agy.waitForPrompt(3);
          const spNext = h.agy.spawns.at(-1)!;
          while (spNext.heldPrompts.length) spNext.releaseNextPrompt({ stopReason: "end_turn" });
          await ps;
          expect((await ds.done()).ok).toBe(true);
        });
      }
    } finally { clock.restore(); }
  });

  it("re-acquires Stop-continuation log baseline once on first post-continuation output & strips ANSI from hook notices", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    const enc = (s: string) => new TextEncoder().encode(s);
    try {
      seedSignedIn();
      let stopCalls = 0, sqlStep = 0, failInitialContinue = true;
      let rootTr = "";
      const { dispatchHook } = makeDispatcher((event) => {
        if (event !== "Stop") return {};
        return ++stopCalls === 1 ? { decision: "block", reason: "\x1b[31mCheck once more\x1b[0m \x1b]8;;https://example.com\x07details\x1b]8;;\x07" } : {};
      });
      await withHost(apply, {
        profilePath: prof,
        dispatchHook,
        commandHandlers: {
          "session-log": async () => {
            if (sqlStep === 0) return "431\nnosteps\n";
            if (failInitialContinue) { failInitialContinue = false; return null; }
            return `431\n${JSON.stringify([{ max: sqlStep, type: 15, status: 3, payload: null, reached: 1 }])}\n`;
          },
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(rootTr).length}\n${rootTr}`,
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("stop-baseline-retry"), runP = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));

        sqlStep = 5;
        rootTr = [
          JSON.stringify({ step_index: 2, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [{ name: "read_file" }] }),
          JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "first", created_at: new Date(clock.now()).toISOString() }),
        ].join("\n") + "\n";
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "first" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(2_000);
        const stopRes = await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        expect(stopRes).toEqual({ decision: "continue", reason: "[Buzz plugin: example.attention-governor] Check once more details" });

        upd(sp, sid, { sessionUpdate: "usage_update", used: 105, size: 1000 });
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        toolCall(sp, sid, "cont-tc", "read_file", { name: "read_file", status: "in_progress" });
        await flush(10);
        toolUpd(sp, sid, "cont-tc", "completed");
        upd(sp, sid, { sessionUpdate: "usage_update", used: 110, size: 1000 });
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        sqlStep = 7;
        rootTr += `${JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "recovered-cont", created_at: new Date(clock.now()).toISOString() })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "recovered-cont" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
        await clock.advance(10_000);
        await runP;
        expect([(await doneP).ok, sp.ended + sp.killed > 0]).toEqual([true, true]);
      });

      for (const settleVia of ["verify-10s", "silence-15m"] as const) {
        localStorage.clear(); seedSignedIn();
        let stopFast = 0, stepFast = 0, failFirstFast = true, trFast = "";
        const { dispatchHook: dhFast } = makeDispatcher((event) => (
          event === "Stop" && ++stopFast === 1 ? { decision: "block", reason: "Finish check." } : {}
        ));
        await withHost(apply, {
          profilePath: prof,
          dispatchHook: dhFast,
          commandHandlers: {
            "session-log": async () => {
              if (stepFast === 0) return "431\nnosteps\n";
              if (failFirstFast) { failFirstFast = false; return null; }
              return `431\n${JSON.stringify([{ max: stepFast, type: 15, status: 3, payload: null, reached: 1 }])}\n`;
            },
            "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(trFast).length}\n${trFast}`),
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d = h.makeDelivery(`stop-fast-complete-${settleVia}`), p = h.type.run(d.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
          stepFast = 5;
          trFast = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "pre-stop" })}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "pre-stop" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(2_000);
          await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
            secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
          });
          await clock.advance(2_000);
          stepFast = 7;
          const step7 = JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "already-done", created_at: new Date(clock.now()).toISOString() });
          trFast = settleVia === "verify-10s" ? `${trFast}${step7}\n` : `${step7}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "already-done" } });
          if (settleVia === "verify-10s") {
            upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
            await flush(10);
            await clock.advance(10_000);
          } else {
            await flush(10);
            await clock.advance(15 * 60_000 + 1_000);
          }
          await p;
          const res = await d.done();
          expect([res.ok, h.replies.some((r) => /quiet for 15 minutes/i.test(r)), sp.ended + sp.killed > 0]).toEqual([true, false, true]);
        });
      }

      localStorage.clear(); seedSignedIn();
      let stopSecCalls = 0, stepSec = 0, failInitialSec = true, trSec = "";
      const { dispatchHook: dhSec } = makeDispatcher((event) => (
        event === "Stop" && ++stopSecCalls === 1 ? { decision: "block", reason: "Verify once more." } : {}
      ));
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: dhSec,
        commandHandlers: {
          "session-log": async () => {
            if (stepSec === 0) return "431\nnosteps\n";
            if (failInitialSec) { failInitialSec = false; return null; }
            return `431\n${JSON.stringify([{ max: stepSec, type: 15, status: 3, payload: null, reached: 1 }])}\n`;
          },
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(trSec).length}\n${trSec}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("stop-same-second-precision"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));
        const baseSec = Math.floor(clock.now() / 1000) * 1000;
        if (clock.now() > baseSec) await clock.advance(baseSec + 1000 - clock.now());
        const exactSec = Math.floor(clock.now() / 1000) * 1000;
        const step5SecIso = new Date(exactSec).toISOString().replace(/\.\d+Z$/, "Z");
        stepSec = 5;
        trSec = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "pre-stop-sec", created_at: step5SecIso })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "pre-stop-sec" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(150);
        await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        toolCall(sp, sid, "cont-sec", "read_file", { name: "read_file", status: "in_progress" });
        await flush(10);
        toolUpd(sp, sid, "cont-sec", "completed");
        upd(sp, sid, { sessionUpdate: "usage_update", used: 105, size: 1000 });
        await clock.advance(12_000);
        await clock.advance(12_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        stepSec = 7;
        trSec += `${JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "post-stop-sec" })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "post-stop-sec" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
        await flush(10);
        await clock.advance(10_000);
        await p;
        expect([(await doneP).ok, sp.ended + sp.killed > 0]).toEqual([true, true]);
      });

      for (const settleVia of ["verify-10s", "silence-15m"] as const) {
        localStorage.clear(); seedSignedIn();
        let stopOut = 0, stepOut = 0, failInitialOut = true, failFirstFiles = true, failedFilesReads = 0, trOut = "";
        const { dispatchHook: dhOut } = makeDispatcher((event) => (
          event === "Stop" && ++stopOut === 1 ? { decision: "block", reason: "Finish after outage." } : {}
        ));
        await withHost(apply, {
          profilePath: prof,
          dispatchHook: dhOut,
          commandHandlers: {
            "session-log": async () => {
              if (stepOut === 0) return "431\nnosteps\n";
              if (failInitialOut) { failInitialOut = false; return null; }
              return `431\n${JSON.stringify([{ max: stepOut, type: 15, status: 3, payload: null, reached: 1 }])}\n`;
            },
            "session-files": async (i?: string) => {
              if (i?.includes("@")) return `R ${prof}/antigravity-acp\n`;
              if (failFirstFiles) { failFirstFiles = false; failedFilesReads++; return null; }
              return `R ${prof}/antigravity-acp\nT ${enc(trOut).length}\n${trOut}`;
            },
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d = h.makeDelivery(`stop-transcript-outage-${settleVia}`), p = h.type.run(d.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
          stepOut = 5;
          trOut = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "pre-outage" })}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "pre-outage" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(2_000);
          await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
            secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
          });
          await clock.advance(2_000);
          stepOut = 7;
          trOut += `${JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "done-during-outage" })}\n`;
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done-during-outage" } });
          if (settleVia === "verify-10s") {
            upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
            await flush(10);
            await clock.advance(10_000);
          } else {
            await flush(10);
            await clock.advance(15 * 60_000 + 1_000);
          }
          await p;
          const res = await d.done();
          expect([failedFilesReads, res.ok, h.replies.some((r) => /quiet for 15 minutes/i.test(r)), sp.ended + sp.killed > 0]).toEqual([1, true, false, true]);
        });
      }

      localStorage.clear(); seedSignedIn();
      const { dispatchHook: dh2 } = makeDispatcher((event) => (
        event === "UserPromptSubmit" ? { decision: "block", reason: "\x1b[33mBlocked\x1b[0m notice" } : {}
      ));
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: dh2,
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        expect((await h.runTurn("ansi-prompt-block")).ok).toBe(true);
        await flush();
        const blockedAct = h.activityText();
        expect([blockedAct.includes("Blocked notice"), blockedAct.includes("\x1b")]).toEqual([true, false]);
      });

      localStorage.clear(); seedSignedIn();
      let stopCalls3 = 0, logReadsAfterContinue = 0, afterContinue = false;
      const { dispatchHook: dh3 } = makeDispatcher((event) => {
        if (event === "PreToolUse") return { continue: false, stopReason: "\x1b[31mHalted\x1b[0m by hook" };
        if (event === "Stop") return ++stopCalls3 === 1 ? { decision: "block", reason: "Retry once" } : {};
        return {};
      });
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: dh3,
        commandHandlers: {
          "session-log": async () => {
            if (!afterContinue) return "431\nnosteps\n";
            logReadsAfterContinue++;
            return null;
          },
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("single-retry-cap"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        afterContinue = true;
        await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        expect(logReadsAfterContinue).toBe(1);
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "chunk-1" } });
        await flush(10);
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "chunk-2" } });
        await flush(10);
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "chunk-3" } });
        await flush(10);
        expect(logReadsAfterContinue).toBe(4);
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "chunk-4" } });
        await flush(10);
        expect(logReadsAfterContinue).toBe(4);
        const preRes = await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "pre", input: { conversationId: sid, toolCall: { id: "tc-ansi", name: "run_command", args: {} } },
        });
        expect(preRes).toEqual({ decision: "deny", reason: "[Buzz plugin: example.attention-governor] Halted by hook" });
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await p;
        const doneRes = await d.done();
        await flush();
        const act = h.activityText();
        expect([doneRes.ok, act.includes("Halted by hook"), act.includes("\x1b")]).toEqual([true, true, false]);
      });
    } finally { clock.restore(); }
  });

  it("truncates Stop last_assistant_message on grapheme boundaries and clears steer flag on Stop continuation", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    const enc = (s: string) => new TextEncoder().encode(s);
    try {
      localStorage.clear(); seedSignedIn();
      let capturedLast = "";
      const { dispatchHook: captureStop } = makeDispatcher((event, input) => {
        if (event === "Stop" && typeof input.last_assistant_message === "string") capturedLast = input.last_assistant_message;
        return {};
      });
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: captureStop,
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("stop-grapheme-cap"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `${"A".repeat(16_383)}😀` } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "TAIL" } });
        await flush();
        await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        expect(capturedLast).toBe("A".repeat(16_383));
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await p;
        expect((await d.done()).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      let stopCalls = 0, sqlStep = 0, sqlInput = 0;
      let rootTr = "";
      const { dispatchHook: steerStop } = makeDispatcher((event) => (
        event === "Stop" && ++stopCalls === 1 ? { decision: "block", reason: "Check once more." } : {}
      ));
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: steerStop,
        commandHandlers: {
          "session-log": async () => {
            if (sqlStep === 0) return "431\nnosteps\n";
            return `431\n${JSON.stringify([{ max: sqlStep, type: 15, status: 3, payload: null, reached: 1, input: sqlInput }])}\n`;
          },
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(rootTr).length}\n${rootTr}`,
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("steer-then-stop-1"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const d2 = h.makeDelivery("steer-then-stop-2"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();

        sqlStep = 5; sqlInput = 2;
        rootTr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "steered-ans", created_at: new Date(clock.now()).toISOString() })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "steered-ans" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(2_000);

        const stopRes = await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        expect(stopRes).toEqual({ decision: "continue", reason: "[Buzz plugin: example.attention-governor] Check once more." });

        sqlStep = 7; sqlInput = 0;
        rootTr += `${JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "cont-done", created_at: new Date(clock.now()).toISOString() })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "cont-done" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
        await clock.advance(10_000);
        await Promise.all([p1, p2]);
        expect([(await d1.done()).ok, (await d2.done()).ok, sp.ended + sp.killed > 0]).toEqual([true, true, true]);
      });

      localStorage.clear(); seedSignedIn();
      let pendingStopCalls = 0, pStep = 0, pInput = 0;
      let pTr = "";
      const { dispatchHook: pendingStop } = makeDispatcher((event) => (
        event === "Stop" && ++pendingStopCalls === 1 ? { decision: "block", reason: "Check once more." } : {}
      ));
      await withHost(apply, {
        profilePath: prof,
        dispatchHook: pendingStop,
        commandHandlers: {
          "session-log": async () => (
            pStep === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: pStep, type: 15, status: 3, payload: null, reached: 1, input: pInput }])}\n`
          ),
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(pTr).length}\n${pTr}`,
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("stop-unpersisted-1"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const d2 = h.makeDelivery("stop-unpersisted-2"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();

        pStep = 2; pInput = 1;
        await h.mcp.rpc(sp.env.BUZZ_AGY_HOOK_URL, "ping", {
          secret: sp.env.BUZZ_AGY_HOOK_SECRET, event: "stop", input: { conversationId: sid, continuationActive: false },
        });
        let settled = false; const done1 = d1.done().then((r) => (settled = true, r));
        pStep = 4; pInput = 0;
        pTr = `${JSON.stringify({ step_index: 4, type: "PLANNER_RESPONSE", status: "DONE", content: "pre-steer-cont", created_at: new Date(clock.now()).toISOString() })}\n`;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "pre-steer-cont" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);

        pStep = 6; pInput = 1;
        pTr += `${JSON.stringify({ step_index: 6, type: "PLANNER_RESPONSE", status: "DONE", content: "post-steer-cont", created_at: new Date(clock.now()).toISOString() })}\n`;
        await clock.advance(10_000);
        await Promise.all([p1, p2]);
        expect([(await done1).ok, (await d2.done()).ok, sp.ended + sp.killed > 0]).toEqual([true, true, true]);
      });
    } finally { clock.restore(); }
  });

  it("suppresses Stop continuation for TERMINAL_CUSTOM_HOOK and /compact inputs", () => {
    const blocking = { decision: "block", reason: "Run one more check" };
    expect(translateStopOutput(blocking, { terminationReason: "TERMINAL_CUSTOM_HOOK", lastUserInput: "hello" })).toEqual({});
    expect(translateStopOutput(blocking, { terminationReason: "NO_TOOL_CALL", lastUserInput: "/compact" })).toEqual({});
    expect(translateStopOutput(blocking, { terminationReason: "NO_TOOL_CALL", lastUserInput: "  /COMPACT focus on auth" })).toEqual({});
    expect(translateStopOutput(blocking, { terminationReason: "NO_TOOL_CALL", lastUserInput: "/compacting files" })).toEqual({
      decision: "continue",
      reason: "Run one more check",
    });
    expect(translateStopOutput(blocking, { terminationReason: "NO_TOOL_CALL", lastUserInput: "hello" })).toEqual({
      decision: "continue",
      reason: "Run one more check",
    });
    expect(translateStopOutput(blocking)).toEqual({
      decision: "continue",
      reason: "Run one more check",
    });
  });
});
