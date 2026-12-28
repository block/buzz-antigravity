import { afterEach, describe, expect, it, vi } from "vitest";
import { Account } from "./account";
import { createAcp, ProcessExited } from "./acp";
import { createStore } from "./config";
import { copy } from "./copy";
import { apply } from "./index";
import { createTurnMachine, scheduleSleepAware } from "./turn";
import {
  ACTIVITY_KEY, ALWAYS_LISTED, type AnyRec, createBuzzHost, createMemoryAgentStore, defaultUpstreamTools,
  enc, encodeErrorStepPayload, encodeLaunchedChildPayload, endTurn, flush, gate, MODELS_KEY, onPrompt, outcomeRow, resetDomEnv, seedSignedIn, toolCall, toolUpd, upd, useFakeClock, withHost,
} from "../test/harness.test-utils";

afterEach(resetDomEnv);

describe("ACP transport, Buzz MCP proxy, turns, warm/evict, reply-check & multimodal", () => {
  it("isolates slots, surrogate-chunks >256 KiB, handles permissions & -32601", async () => {
    seedSignedIn();
    const replies = new Map<number, AnyRec>();
    let sent = false;
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if ([999, 501, 502, 503].includes(f.id)) { replies.set(f.id, f); return true; }
          if (f.method === "session/prompt" && !sent) {
            sent = true;
            const sid = f.params.sessionId;
            ctx.emit({ id: 999, method: "client/unknown", params: {} });
            const perm = (id: number, sessionId: string, toolCallId: string, options: AnyRec[]) => ctx.emit({ id, method: "session/request_permission", params: { sessionId, toolCall: { toolCallId }, options } });
            perm(501, sid, "e1", [{ optionId: "always", kind: "allow_always" }, { optionId: "once", kind: "allow_once" }]);
            perm(502, sid, "interaction_1", [{ optionId: "once", kind: "allow_once" }]);
            perm(503, "unknown", "e2", [{ optionId: "once", kind: "allow_once" }]);
          }
          return false;
        },
      },
    }, async (h) => {
      const [r1, r2] = await Promise.all([
        h.runTurn("A".repeat(262_143) + "😀".repeat(2000), { channelId: "c1", root: "r1" }),
        h.runTurn("c2", { channelId: "c2", root: "r2" }),
      ]);
      expect([r1.ok, r2.ok]).toEqual([true, true]);
      await flush();

      expect(h.agy.spawns).toHaveLength(2);
      const dirs = h.agy.spawns.map((s) => { expect(s.args).toContain("--process-per-session"); expect(s.args).toContain("--dangerously-skip-permissions"); return s.args[s.args.indexOf("--app-data-dir") + 1]; });
      expect(dirs[0]).toMatch(/^sessions\/[0-9a-f-]{36}$/); expect(dirs[1]).toMatch(/^sessions\/[0-9a-f-]{36}$/); expect(dirs[0]).not.toBe(dirs[1]);
      expect(h.agy.state.splitSurrogateChunks).toHaveLength(0); expect(h.agy.chunks.length).toBeGreaterThan(1);
      const init = h.agy.frames.find((f) => f.method === "initialize")?.params;
      expect([init.protocolVersion, init.clientCapabilities.fs]).toEqual([2, { readTextFile: false, writeTextFile: false }]);
      expect([replies.get(999)?.error?.code, replies.get(501)?.result?.outcome?.optionId, replies.get(502)?.result?.outcome?.outcome, replies.get(503)?.result?.outcome?.outcome]).toEqual([-32601, "once", "cancelled", "cancelled"]);
    });
  });

  it("sets eagerMcpServers, fallback digest, user MCP wait, buzz collision & 18+2 proxy + alwaysLoad", async () => {
    seedSignedIn();
    const profile = "/home/tester/.local/state/buzz-antigravity", waits: string[] = [], ready = gate<void>();
    const big = Array.from({ length: 15 }, (_, i) => ({ name: `custom_alpha_${i}`, description: `A${i} ${"👩‍👩‍👧‍👦".repeat(120)}`, inputSchema: { type: "object", properties: { p: { type: "string", description: "x".repeat(600) } } } }));
    await withHost(apply, {
      profilePath: profile,
      files: { [`${profile}/config/mcp_config.json`]: enc(JSON.stringify({ mcpServers: { buzz: { command: "x" }, linear: { command: "l" }, off: { command: "o", disabled: true } } })) },
      mcpTools: defaultUpstreamTools(big),
      failTools: new Map([["canvas_set", { result: { isError: true, content: [{ type: "text", text: "missing" }] } }]]),
      commandHandlers: { "agy-check": async (i) => (i === "present\n" ? "/usr/local/bin/agy\n" : (waits.push(i ?? ""), "")) },
      agyOptions: { hold: true, onFrame: (f: AnyRec) => (f.method === "session/prompt" && ready.resolve(), false) },
    }, async (h) => {
      const d = h.makeDelivery("mcp"), p = h.type.run(d.delivery);
      await ready.promise;
      const open = h.agy.frames.find((f) => f.method === "session/new")?.params;
      expect(open._meta?.antigravity?.eagerMcpServers).toEqual(["buzz"]);
      expect(open._meta?.antigravity?.systemPrompt?.append).toMatch(/Buzz base instructions/);
      expect(waits).toHaveLength(1); expect(waits[0]).toMatch(/\nlinear\n/); expect(waits[0]).not.toContain("\nbuzz\n"); expect(waits[0]).not.toContain("\noff\n");

      const url = h.mcp.latestUrl();
      expect((await h.mcp.rpc(url, "initialize")).result.instructions).toBeUndefined();
      const tools: AnyRec[] = (await h.mcp.rpc(url, "tools/list")).result.tools, names = tools.map((t) => t.name), byName = new Map(tools.map((t) => [t.name, t]));
      expect(names).toHaveLength(ALWAYS_LISTED.length + 2); expect(names).not.toContain("canvas_get");
      expect([byName.get("send")?._meta?.["antigravity/alwaysLoad"], byName.get("reply_in_subthread")?._meta?.["antigravity/alwaysLoad"], byName.get("read")?._meta?.["antigravity/alwaysLoad"]]).toEqual([true, true, undefined]);

      const call = (name: string, args: AnyRec) => h.mcp.rpc(url, "tools/call", { name, arguments: args });
      expect((await call("tool_search", { query: "canvas_get" })).result.content[0].text).toContain("canvas_get");
      const bigOut = (await call("tool_search", { query: "custom_alpha" })).result.content[0].text;
      expect(enc(bigOut).length).toBeLessThanOrEqual(8000); expect(bigOut).not.toContain("\uFFFD");
      expect([(await call("tool_call", { name: "tool_call", arguments: {} })).result.isError, (await call("tool_call", { name: "canvas_set", arguments: { content: "x", expected: 1 } })).result.isError]).toEqual([true, true]);

      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" }); await p; await d.done(); await flush();
      expect(h.activityText()).toMatch(/Conflicting.*Remove or rename it/i);
    });

    localStorage.clear(); seedSignedIn(); const waitsOff: string[] = [];
    await withHost(apply, {
      profilePath: profile,
      files: { [`${profile}/config/mcp_config.json`]: enc(JSON.stringify({ mcpServers: { buzz: { command: "x", disabled: true }, linear: { command: "l" } } })) },
      commandHandlers: { "agy-check": async (i) => (i === "present\n" ? "/usr/local/bin/agy\n" : (waitsOff.push(i ?? ""), "")) },
    }, async (h) => {
      expect((await h.runTurn("mcp-disabled-buzz")).ok).toBe(true);
      expect([waitsOff.length, /\nlinear\n/.test(waitsOff[0] ?? ""), (waitsOff[0] ?? "").includes("\nbuzz\n")]).toEqual([1, true, false]);
      await flush();
      expect(h.activityText()).toMatch(/Conflicting.*Remove or rename it/i);
    });

    seedSignedIn();
    await withHost(apply, { agyOptions: { supportsSystemPromptAppend: false } }, async (fb) => {
      for (const msg of ["t1", "t2", "/help"]) await fb.runTurn(msg);
      const txt = (i: number) => fb.agy.promptFrames[i].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect(txt(0)).toContain("Buzz base instructions"); expect(txt(1)).not.toContain("Buzz base instructions"); expect(txt(2).trimStart().startsWith("/help")).toBe(true);
    });
  });

  it("handles silence, host-sleep, cancel + 3s crash & TRUNC", async () => {
    const clock = useFakeClock();
    seedSignedIn();
    try {
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d = h.makeDelivery("sleepy"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1);
        clock.shift(20 * 60_000); await clock.advance(60_000);
        expect(h.agy.spawns[0].heldPrompts).toHaveLength(1);
        await clock.advance(16 * 60_000); await p;
        expect((await d.done()).ok).toBe(false);
      });
      seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d = h.makeDelivery("stop"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); expect(d.hasStopper()).toBe(true);
        d.stop(); await p; expect((await d.done()).stopped).toBe(true);
      });
      seedSignedIn();
      await withHost(apply, { agyOptions: { onFrame: onPrompt((f, ctx) => { ctx.emit({ id: f.id, result: { stopReason: "cancelled" } }); setTimeout(() => ctx.exit(1), 500); }) } }, async (h) => {
        const d = h.makeDelivery("crash"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await clock.advance(4_000); await p;
        expect((await d.done()).ok).toBe(false);
      });
    } finally { clock.restore(); }

    seedSignedIn();
    localStorage.setItem(`com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`, JSON.stringify({
      id: "sess-huge", cwd: "/workspace", identity: JSON.stringify(["gemini-api-key", "", "", "~/.buzz"]), at: Date.now(),
    }));
    await withHost(apply, { commandHandlers: { "setup-folder": async (i) => (i?.startsWith("children\n") ? "shared\nTRUNC\n" : "") } }, async (h) => {
      const res = await h.runTurn("reopen");
      expect(res.ok).toBe(false);
      expect(h.replies.join("\n") + (res.error ?? "")).toMatch(/Start new session|too large or unreadable/i);
    });

    seedSignedIn();
    const childUuid = "22222222-2222-4222-8222-222222222222", moved: string[] = [];
    localStorage.setItem(`com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`, JSON.stringify({
      id: "sess-pb", cwd: "/workspace", identity: JSON.stringify(["gemini-api-key", "", "", "~/.buzz"]), at: Date.now(),
    }));
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i) => {
          if (i?.startsWith("children\n")) return `shared\n${JSON.stringify([{ h: encodeLaunchedChildPayload(childUuid) }])}\n`;
          if (i?.startsWith("move\n")) { moved.push(i); return "bound\n"; }
          return "";
        },
      },
    }, async (h) => {
      expect((await h.runTurn("reopen-pb")).ok).toBe(true);
      expect(moved[0]).toContain(`conversations/${childUuid}.db`);
    });
  });

const v403 = (url: string) => outcomeRow(JSON.stringify({ error: { code: 403, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", domain: "cloudcode-pa.googleapis.com", reason: "VALIDATION_REQUIRED", metadata: { validation_url: url } }] } }));

  it.each([
    { name: "quota", log: outcomeRow("RESOURCE_EXHAUSTED: quota exceeded, retryDelay: 42s"), stop: "refusal", match: /quota|limit|42/i, forbid: /^$/, left: 1 },
    { name: "T1 78B", log: `431\n${JSON.stringify([{ max: 3, type: 17, status: null, payload: encodeErrorStepPayload("RESOURCE_EXHAUSTED: quota limit reached for model gemini-fast, retryDelay: 35s", Uint8Array.of(0xfa, 0x01)), reached: 1 }])}`, stop: "end_turn", match: /quota|limit|35/i, forbid: /NRESOURCE_EXHAUSTED/, left: 1 },
    { name: "M10 sig", log: outcomeRow("messages.0.content.0.thinking.signature: Field required"), stop: "end_turn", match: /session|reset|start|again/i, forbid: /^$/, left: 0 },
    { name: "403 ok", log: v403("https://accounts.google.com/signin/continue?sarp=1"), stop: "end_turn", match: /Verify your Google account in \[Antigravity settings\]\(buzz:\/\/settings/, forbid: /accounts\.google\.com|sarp=1/, left: 1 },
    { name: "403 strip", log: v403("https://evil.example/phish"), stop: "end_turn", match: /verify|google|account/i, forbid: /evil\.example/, left: 1 },
    { name: "redact+ReDoS", log: outcomeRow(`Error 500, Message: \x1b[31merr\x1b(B\u202E\u200B\u2066\uFEFF Bearer jwt-secret sk-live-99999999999999999999 https://u:p@api.example/v1?api_key=leak ${"x".repeat(4000)}, Status: INTERNAL`), stop: "end_turn", match: /err Bearer \[REDACTED\] \[REDACTED\] https:\/\/api\.example\/v1/, forbid: /jwt-secret|sk-live-999|u:p@|api_key=leak|\x1b|\(B|[\u200B\u202E\u2066\uFEFF]/, left: 1 },
    { name: "media-budget-brick", log: `431\n${JSON.stringify([{ max: 6, type: 17, status: 3, payload: encodeErrorStepPayload("agent executor error: pre-invocation hook: context summarization: resolving message[4] media: mediaresolve: request inline media budget exceeded: request media exceeds limit 25165824"), reached: 1 }])}`, stop: "end_turn", match: /inline media limit.*fresh session/i, forbid: /mediaresolve|25165824/, left: 0 },
    { name: "malformed-media-turn1", log: outcomeRow("Error 400, Message: Unable to process input: the file or media data is empty, corrupted, or malformed., Status: INVALID_ARGUMENT"), stop: "end_turn", match: /no longer use this saved session/i, forbid: /^$/, left: 0 },
    { name: "H3 raw pb", log: `431\n${JSON.stringify([{ max: 3, type: 17, status: null, payload: encodeErrorStepPayload("internal gRPC blob without status code"), reached: 1 }])}`, stop: "end_turn", match: /Antigravity stopped this turn because of an error\./, forbid: /internal gRPC blob/, left: 1 },
  ])("failure: $name", async ({ name, log, stop, match, forbid, left }) => {
    seedSignedIn(); let c = 0;
    await withHost(apply, {
      commandHandlers: { "session-log": async () => (++c === 1 ? "431\nnosteps\n" : log) },
      agyOptions: { onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, result: { stopReason: stop } })) },
    }, async (h) => {
      const res = await h.runTurn(name), out = h.replies.join("\n") + (res.error ?? "");
      expect(res.ok).toBe(false); expect(out).toMatch(match); expect(out).not.toMatch(forbid);
      expect(h.type.sessions.list("owner/agent")).toHaveLength(left);
    });
  });

  it("rejects silent empty turn & keeps session on -32602", async () => {
    seedSignedIn(); let lc = 0, n = 0;
    await withHost(apply, {
      commandHandlers: { "session-log": async () => (++lc === 1 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: 0, type: 14, status: null, payload: null, reached: 0 }])}`) },
      agyOptions: { thought: "", answer: "", usage: {} },
    }, async (h) => expect((await h.runTurn("?")).ok).toBe(false));
    localStorage.clear(); seedSignedIn();
    let lc2 = 0, pCount = 0; const probeGate = gate<string>();
    await withHost(apply, {
      commandHandlers: {
        "session-log": async () => (++lc2 <= 2 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: 0, type: 14, status: null, payload: null, reached: 0 }])}`),
        "session-files": async () => probeGate.promise,
      },
      agyOptions: {
        hold: true,
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/prompt" && ++pCount === 2) { endTurn(ctx, f, { usage: {} }); return true; }
          return false;
        },
      },
    }, async (h) => {
      const d1 = h.makeDelivery("base"), p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      const d2 = h.makeDelivery("late-steer"), p2 = h.type.run(d2.delivery);
      await h.agy.waitForPrompt(2); await flush(20);
      const sid = h.agy.promptFrames[1].params.sessionId;
      upd(h.agy.spawns[0], sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "late output during probe" } });
      probeGate.resolve("R /home/tester/.local/state/buzz-antigravity/antigravity-acp\nT 0\n");
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([p1, p2]);
      expect([(await d1.done()).ok, (await d2.done()).ok]).toEqual([true, true]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: { onFrame: (f: AnyRec, ctx: AnyRec) => (f.method === "session/prompt" && ++n === 1 ? (ctx.emit({ id: f.id, error: { code: -32602, message: "Invalid prompt: audio/webm Bearer secret-tok" } }), true) : false) },
    }, async (h) => {
      const r1 = await h.runTurn("bad"), out = h.replies.join("\n") + (r1.error ?? "");
      expect(r1.ok).toBe(false); expect(out).toMatch(/audio\/webm/i); expect(out).not.toContain("secret-tok");
      expect([(await h.runTurn("ok")).ok, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([true, 1]);
    });
  });

  it("steers + rollback, pins/evicts warm sessions & /compact", async () => {
    seedSignedIn(); let count = 0; const second = gate<void>();
    await withHost(apply, {
      agyOptions: { hold: true, onFrame: (f: AnyRec, ctx: AnyRec) => (f.method === "session/prompt" && ++count === 2 ? (second.resolve(), ctx.emit({ id: f.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } }), true) : false) },
    }, async (h) => {
      const d1 = h.makeDelivery("t1"), p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1); expect(h.acceptedCalls).toHaveLength(1);
      const d2 = h.makeDelivery("steer"), p2 = h.type.run(d2.delivery);
      await second.promise; await flush();
      expect(JSON.stringify(h.agy.promptFrames[1].params)).toContain("new-message-arrived-while-you-were-working");
      h.agy.state.hold = false; h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([p1, p2]);
      expect([(await d1.done()).ok, (await d2.done()).ok]).toEqual([true, true]);
      expect(h.agy.promptFrames.length).toBeGreaterThanOrEqual(3);
    });

    const clock = useFakeClock(); seedSignedIn(); let limitOnce = true;
    const hRoom = createBuzzHost(apply, { supportsGuardedWake: true, onSpawn: async (id: string) => { if (id === "agy" && hRoom.agy.spawns.length >= 2 && limitOnce) { limitOnce = false; throw "Too many processes are running"; } return null; } });
    try {
      await hRoom.runTurn("q", { channelId: "c-q", root: "r1" });
      hRoom.agy.state.onFrame = (f: AnyRec, ctx: AnyRec) => { if (f.method === "session/prompt") { toolCall(ctx, f.params.sessionId, "sc1", "schedule", { rawInput: { DurationSeconds: 600, Prompt: "check" } }); toolUpd(ctx, f.params.sessionId, "sc1", "completed"); } return false; };
      await hRoom.runTurn("p", { channelId: "c-p", root: "r2" }); hRoom.agy.state.onFrame = null;
      expect((await hRoom.runTurn("room", { channelId: "c-n", root: "r3" })).ok).toBe(true);
      expect(hRoom.agy.spawns[0].killed + hRoom.agy.spawns[0].ended).toBeGreaterThan(0);
      expect(hRoom.agy.spawns[1].killed + hRoom.agy.spawns[1].ended).toBe(0);
      const sid = [...hRoom.agy.sessions.keys()][hRoom.agy.sessions.size - 1], last = hRoom.agy.spawns[hRoom.agy.spawns.length - 1];
      for (let i = 0; i < 8; i++) upd(last, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "x".repeat(600_000) } });
      await flush(30); expect(hRoom.agy.frames.some((f) => f.method === "session/close")).toBe(true);
      await clock.advance(31 * 60_000);
    } finally { hRoom.unload(); clock.restore(); }

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/new") return false;
          const sid = "11111111-1111-4111-8111-000000000099"; ctx.sessions.set(sid, { model: "gemini-fast" });
          ctx.emit({ id: f.id, result: { sessionId: sid, configOptions: [{ id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast" }] }] } });
          upd(ctx, sid, { sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }] }); return true;
        },
      },
    }, async (h) => {
      const cfg = h.defaultConfig();
      h.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: cfg }] });
      await h.runTurn("hi");
      await h.type.sessionControls.run({ key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: cfg }, { channelId: "chan-1", root: "root-1" }, "compact");
      expect(h.agy.promptFrames.some((f) => JSON.stringify(f.params).includes("/compact"))).toBe(true);
    });
  });

  it("preserves long-running steers, serializes overlapping outliving steers & cleans timed-out parked calls", async () => {
    const clock = useFakeClock();
    seedSignedIn();
    try {
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("p1"), p1 = h.type.run(d1.delivery); await h.agy.waitForPrompt(1);
        const d2 = h.makeDelivery("long-steer"), p2 = h.type.run(d2.delivery); await h.agy.waitForPrompt(2);
        const sid = h.agy.promptFrames[1].params.sessionId;
        for (let i = 0; i < 4; i++) {
          await clock.advance(5 * 60_000);
          upd(h.agy.spawns[0], sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `step ${i}` } });
        }
        h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" }); h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
        await Promise.all([p1, p2]); expect([(await d1.done()).ok, (await d2.done()).ok]).toEqual([true, true]);
      });
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("o1"), p1 = h.type.run(d1.delivery); await h.agy.waitForPrompt(1);
        const s1 = h.makeDelivery("s1"), ps1 = h.type.run(s1.delivery); await h.agy.waitForPrompt(2);
        const s2 = h.makeDelivery("s2"), ps2 = h.type.run(s2.delivery); await h.agy.waitForPrompt(3);
        const s3 = h.makeDelivery("s3"), ps3 = h.type.run(s3.delivery); await h.agy.waitForPrompt(4);
        const sp = h.agy.spawns[0], [f1, f2, f3, f4] = sp.heldPrompts.splice(0, 4);
        sp.emit({ id: f4.id, result: { stopReason: "end_turn" } }); sp.emit({ id: f1.id, result: { stopReason: "end_turn" } });
        await Promise.all([p1, ps3]); expect([(await d1.done()).ok, (await s3.done()).ok]).toEqual([true, true]);
        s1.stop(); await ps1;
        expect([(await s1.done()).stopped, h.agy.frames.some((f) => f.method === "session/cancel")]).toEqual([true, false]);
        sp.emit({ id: f3.id, result: { stopReason: "end_turn" } }); await ps2;
        expect([(await s2.done()).ok, h.agy.frames.some((f) => f.method === "session/cancel"), f2.id > 0]).toEqual([true, true, true]);
      });
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("o1"), p1 = h.type.run(d1.delivery); await h.agy.waitForPrompt(1);
        const s1 = h.makeDelivery("s1"), ps1 = h.type.run(s1.delivery); await h.agy.waitForPrompt(2);
        const s2 = h.makeDelivery("s2"), ps2 = h.type.run(s2.delivery); await h.agy.waitForPrompt(3);
        const s3 = h.makeDelivery("s3"), ps3 = h.type.run(s3.delivery); await h.agy.waitForPrompt(4);
        const sp = h.agy.spawns[0], [f1, f2, f3, f4] = sp.heldPrompts.splice(0, 4);
        sp.emit({ id: f4.id, result: { stopReason: "end_turn" } }); sp.emit({ id: f1.id, result: { stopReason: "end_turn" } }); await Promise.all([p1, ps3]);
        sp.emit({ id: f2.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } });
        await flush(20); expect(h.agy.spawns).toHaveLength(1);
        h.agy.state.hold = false; sp.emit({ id: f3.id, result: { stopReason: "end_turn" } }); await Promise.all([ps1, ps2]);
        expect([(await s1.done()).ok, (await s2.done()).ok, h.agy.spawns.length]).toEqual([true, true, 2]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { supportsGuardedWake: true }, async (h) => {
        expect((await h.runTurn("park-me")).ok).toBe(true);
        const url = h.mcp.latestUrl();
        const firstCall = h.mcp.rpc(url, "tools/call", { name: "read", arguments: {} }, 77);
        await clock.advance(30_000);
        expect((await firstCall).error).toBeDefined();
        const secondCall = h.mcp.rpc(url, "tools/call", { name: "read", arguments: {} }, 77);
        expect((await h.runTurn("wake-reuse")).ok).toBe(true);
        expect((await secondCall).result?.content?.[0]?.text).toContain('"ok":true');
      });

      localStorage.clear(); seedSignedIn();
      const probeBlock = gate<string>();
      await withHost(apply, {
        commandHandlers: {
          "session-files": async (i) => (i?.includes("@") ? probeBlock.promise : "R /home/tester/.local/state/buzz-antigravity/antigravity-acp\nT 0\n"),
        },
        agyOptions: { hold: true },
      }, async (h) => {
        const d = h.makeDelivery("resume-in-probe"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1);
        const sid = h.agy.promptFrames[0].params.sessionId;
        await clock.advance(15 * 60_000 + 1_000);
        upd(h.agy.spawns[0], sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "still alive" } });
        probeBlock.resolve("R /home/tester/.local/state/buzz-antigravity/antigravity-acp\nT 0\n");
        await clock.advance(1_000);
        h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
        await p;
        expect((await d.done()).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("start-cmd"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const sid = h.agy.promptFrames[0].params.sessionId;
        toolCall(h.agy.spawns[0], sid, "bg1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "tail -f log" } });
        h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
        await clock.advance(31 * 60_000);
        await p1;
        expect((await d1.done()).ok).toBe(true);
        const d2 = h.makeDelivery("next-turn-silent"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2);
        await clock.advance(35 * 60_000);
        await p2;
        expect((await d2.done()).ok).toBe(false);
      });
    } finally { clock.restore(); }
  });

  it("handles ask_question, USD cost, Solo named, contextTokens & action", async () => {
    seedSignedIn();
    let tn = 0;
    const store = createMemoryAgentStore();
    await withHost(apply, {
      agentStorage: store,
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          const sid = f.params.sessionId;
          if (++tn === 1) {
            upd(ctx, sid, { sessionUpdate: "session_info_update", title: "Deploy check" });
            upd(ctx, sid, { sessionUpdate: "usage_update", used: 18_420, size: 128_000, cost: { currency: "USD", amount: 0.10 } });
            upd(ctx, sid, { sessionUpdate: "usage_update", cost: { currency: "USD", amount: 0.25 } });
            toolCall(ctx, sid, "q1", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Which target?", options: ["Staging", "Prod"] }] } });
            endTurn(ctx, f, { usage: { inputTokens: 100, outputTokens: 20 } });
            return;
          }
          if (tn === 2) {
            toolUpd(ctx, sid, "q1", "completed", { name: "ask_question", title: "Run ask_question" });
            upd(ctx, sid, { sessionUpdate: "usage_update", cost: { currency: "USD", amount: 0.05 } });
          }
          upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "silent note" } });
          endTurn(ctx, f, { usage: { inputTokens: 10, outputTokens: 5 } });
        }),
      },
    }, async (h) => {
      expect((await h.runTurn("deploy?", { topLevel: true })).ok).toBe(true);
      expect(h.replies[0]).toMatch(/Which target\?/);
      expect([h.replyOptions[0]?.notifyOwner, h.namedTitles, h.actionCalls.includes("q1"), h.toolCtxCalls[0]?.[2]?.contextTokens?.()]).toEqual([true, ["Deploy check"], true, 18_420]);
      expect(store.writes.filter((w) => w.key.includes("/session/")).length).toBeLessThanOrEqual(2);
      expect([(await h.runTurn("1", { topLevel: true })).ok, tn]).toEqual([true, 3]);
      const rows = await h.type.usage({ key: "owner/agent", config: h.defaultConfig() }, { since: 0, signal: new AbortController().signal });
      expect(rows[0].observations[0].tokens.input).toBe(100);
      expect(rows[0].gaps.length).toBeGreaterThanOrEqual(1);
    });
  });

  it.each([
    { name: "failed send", mode: "mention", tool: "mcp_buzz_send", status: "failed", input: undefined, ok: false },
    { name: "failed call_mcp_tool", mode: "mention", tool: "call_mcp_tool", status: "failed", input: { ServerName: "buzz", ToolName: "send", Arguments: { text: "hi" } }, ok: false },
    { name: "failed shell", mode: "mention", tool: "run_command", status: "failed", input: undefined, ok: true },
    { name: "ok send", mode: "mention", tool: "mcp_buzz_send", status: "completed", input: undefined, ok: true },
    { name: "runOnce fail", mode: "once", tool: "mcp_buzz_send", status: "failed", input: undefined, ok: true },
  ])("lost-reply: $name", async ({ mode, tool, status, input, ok }) => {
    seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          const sid = f.params.sessionId;
          toolCall(ctx, sid, "tr", tool, input ? { rawInput: input } : {});
          toolUpd(ctx, sid, "tr", status, { name: tool, title: tool, ...(input ? { rawInput: input } : {}) });
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      const runners: Record<string, () => Promise<AnyRec>> = { mention: () => h.runTurn("reply"), once: () => h.type.runOnce(h.makeStandaloneTurn("watch").turn) };
      expect((await runners[mode]()).ok).toBe(ok);
    });
  });

  it("handles 1.5.27 multimodal, steer AttachmentError, chips/bidi, U+2060 & steps", async () => {
    seedSignedIn();
    const png = new Uint8Array(40_000); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const bmp = new Uint8Array([0x42, 0x4d, 0x1e, 0, 0, 0, 0, 0, 0, 0, 0x1a, 0, 0, 0]);
    const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const fakeHtml = enc("<html><body>404 Not Found</body></html>");
    const u16 = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00]), nul = new Uint8Array([0x41, 0x00, 0x42]);
    const pdf = enc("%PDF-1.4\nhi\n"), wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    const fitTxt = enc("f".repeat(32 * 1024)), bigTxt = enc("b".repeat(32 * 1024 + 1));
    const cdn = "https://cdn.example/", im = (n: string, m: string, s: number) => ["imeta", `url ${cdn}${n}`, `m ${m}`, `size ${s}`];
    const media = new Map<string, AnyRec>([
      [`${cdn}pic.bin`, { path: "/tmp/pic.bin", size: png.length, type: "application/octet-stream" }],
      [`${cdn}photo.bmp`, { path: "/tmp/photo.bmp", size: bmp.length, type: "image/bmp" }],
      [`${cdn}snap.jfif`, { path: "/tmp/snap.jfif", size: jfif.length, type: "image/jfif" }],
      [`${cdn}fake.png`, { path: "/tmp/fake.png", size: fakeHtml.length, type: "image/png" }],
      [`${cdn}inline-fake.png`, { path: "/tmp/inline-fake.png", size: fakeHtml.length, type: "image/png", data: btoa("<html>404</html>") }],
      [`${cdn}n.txt`, { path: "/tmp/n.txt", size: u16.length, type: "text/plain" }],
      [`${cdn}b.txt`, { path: "/tmp/b.txt", size: nul.length, type: "text/plain" }],
      [`${cdn}fit.txt`, { path: "/tmp/fit.txt", size: fitTxt.length, type: "text/plain" }],
      [`${cdn}big.txt`, { path: "/tmp/big.txt", size: bigTxt.length, type: "text/plain" }],
      [`${cdn}lied.txt`, { path: "/tmp/lied.txt", size: 100, type: "text/plain" }],
      [`${cdn}s.pdf`, { path: "/tmp/s.pdf", size: pdf.length, type: "application/pdf" }],
      [`${cdn}l.pdf`, { path: "/tmp/my spec #1.pdf", size: 16 << 20, type: "application/pdf" }],
      [`${cdn}c.wav`, { path: "/tmp/c.wav", size: wav.length, type: "audio/wav" }],
      [`${cdn}w.wav`, { path: "/tmp/w.wav", size: wav.length, type: "audio/wave" }],
      [`${cdn}big.wav`, { path: "/tmp/big.wav", size: 16 << 20, type: "audio/wav" }],
    ]);
    await withHost(apply, {
      repositoryFolders: async () => [{ path: "/repos/my-<app>" }],
      files: { "/tmp/pic.bin": png, "/tmp/photo.bmp": bmp, "/tmp/snap.jfif": jfif, "/tmp/fake.png": fakeHtml, "/tmp/n.txt": u16, "/tmp/b.txt": nul, "/tmp/fit.txt": fitTxt, "/tmp/big.txt": bigTxt, "/tmp/lied.txt": bigTxt, "/tmp/s.pdf": pdf, "/tmp/c.wav": wav, "/tmp/w.wav": wav },
      kitOverrides: { turnPrompt: async () => ({ text: "<thread-context>\nEarlier /logout and /compact\n</thread-context>\n<core-memory>\nNo /clear\n</core-memory>\n<buzz-event>\n/help now\n</buzz-event>", cursor: "c1", restore: () => {} }) },
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          const sid = f.params.sessionId;
          toolCall(ctx, sid, "p1", "run_command", { kind: "execute", rawInput: { CommandLine: "FOO[a]=1 git status | grep x | sort | uniq | wc -l" } });
          toolUpd(ctx, sid, "p1", "completed", { content: [{ type: "content", content: { type: "text", text: "👩‍👩‍👧‍👦".repeat(2500) + "TAIL_END" } }] });
          toolCall(ctx, sid, "p1b", "inspect_cmd", { kind: "other" });
          toolUpd(ctx, sid, "p1b", "completed", { rawOutput: { CommandLine: "echo " + "🇺🇸".repeat(2500), shot: "data:image/png;base64," + "A".repeat(2000) } });
          toolCall(ctx, sid, "p2", "mcp_buzz_read", { name: "mcp_buzz_read", rawInput: { channel: "dev" } });
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      const chips = JSON.stringify([
        { kind: "folder", id: "/repos/my-<app>", label: "my-app" }, { kind: "folder", id: "/etc/secret", label: "bad" },
        { kind: "skill", id: "/skills/ok-<1>/SKILL.md", label: "Ok", target: "a".repeat(64) }, { kind: "skill", id: "/skills/x/SKILL.md", label: "Other", target: "b".repeat(64) },
      ]);
      const res = await h.runTurn("/help now", {
        media,
        tags: [
          im("pic.bin", "image/jpeg", png.length), im("pic.bin", "image/jpeg", png.length),
          im("photo.bmp", "image/bmp", bmp.length), im("snap.jfif", "image/jfif", jfif.length),
          im("fake.png", "image/png", fakeHtml.length), im("inline-fake.png", "image/png", fakeHtml.length),
          im("n.txt", "text/plain", u16.length), im("b.txt", "text/plain", nul.length),
          im("fit.txt", "text/plain", fitTxt.length), im("big.txt", "text/plain", bigTxt.length), im("lied.txt", "text/plain", 100),
          im("s.pdf", "application/pdf", pdf.length), im("l.pdf", "application/pdf", 16 * 1024 * 1024),
          im("c.wav", "audio/wav", wav.length), im("w.wav", "audio/wave", wav.length), im("big.wav", "audio/wav", 16 * 1024 * 1024), im("huge.bin", "application/octet-stream", 55 * 1024 * 1024),
          ["buzz-tokens-v1", chips],
        ],
      });
      expect(res.ok).toBe(true);

      const p: AnyRec[] = h.agy.promptFrames[0].params.prompt;
      const has = (fn: (b: AnyRec) => boolean) => expect(p.find(fn)).toBeDefined();
      expect(p.filter((b) => b.type === "image").map((b) => b.mimeType)).toEqual(["image/png", "image/bmp", "image/jpeg"]);
      has((b) => b.type === "resource" && b.resource?.text === "Hi");
      has((b) => b.type === "resource" && b.resource?.uri === "file:///tmp/fit.txt" && b.resource?.text === "f".repeat(32 * 1024));
      expect(p.some((b) => b.type === "resource" && /\/tmp\/(?:big|lied)\.txt$/.test(b.resource?.uri ?? ""))).toBe(false);
      has((b) => b.type === "resource" && b.resource?.mimeType === "application/pdf" && typeof b.resource?.blob === "string");
      expect(p.some((b) => (b.type === "resource" || b.type === "resource_link") && /my%20spec/.test(b.resource?.uri ?? b.uri ?? ""))).toBe(false);
      expect(p.filter((b) => b.type === "audio").map((b) => b.mimeType)).toEqual(["audio/wav", "audio/wave"]);
      const text = p.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      for (const s of ["media_get", "/tmp/big.txt", "/tmp/lied.txt", "/tmp/fake.png", "/tmp/inline-fake.png", "/tmp/my spec #1.pdf", "/tmp/big.wav", "/\u2060logout", "/\u2060compact", "/\u2060clear", "<buzz-event>\n/help now\n</buzz-event>", "/repos/my-\\u003capp\\u003e", "/skills/ok-\\u003c1\\u003e/SKILL.md"]) expect(text).toContain(s);
      for (const s of ["/etc/secret", "/skills/x/SKILL.md"]) expect(text).not.toContain(s);

      await h.runTurn("bidi", { tags: [["buzz-tokens-v1", JSON.stringify([{ kind: "skill", id: "evil\u0007bell", label: "bad\u202E", target: "a".repeat(64) }])]] });
      expect(JSON.stringify(h.agy.promptFrames[1].params)).not.toContain("evil\u0007bell");
      await flush();
      const act = h.activityText();
      for (const s of ["Earlier output truncated", "TAIL_END", "Command truncated", "[Image]"]) expect(act).toContain(s);
      expect(act).not.toContain("\uFFFD");
      expect(h.steps.some((s) => s.origin === "buzz")).toBe(true);
      expect(h.steps.some((s) => s.origin === undefined && /and 2 more/.test(s.target ?? ""))).toBe(true);
    });

    seedSignedIn();
    await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
      const parent = h.makeDelivery("parent"), pParent = h.type.run(parent.delivery);
      await h.agy.waitForPrompt(1);
      const badRes = await h.runTurn("bad", { media: new Map([["https://cdn.example/x.png", { path: "/tmp/nope.png", size: 100, type: "image/png" }]]), tags: [["imeta", "url https://cdn.example/x.png", "m image/png", "size 100"]] });
      expect([badRes.ok, h.agy.spawns[0].killed]).toEqual([false, 0]);
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await pParent;
      expect((await parent.done()).ok).toBe(true);
    });
  });

  it("bounds concurrent media prefetch, releases completed entries, and stops scheduling on error, sibling prompt failure, or abort", async () => {
    seedSignedIn();
    const pngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const promptFail = gate<void>();
    await withHost(apply, {
      kitOverrides: {
        turnPrompt: async (d: AnyRec, _p: AnyRec, op: AnyRec) => {
          if (d.trigger?.event?.content === "prompt-fail") { await promptFail.promise; throw new Error("turnPrompt boom"); }
          return { text: d.trigger?.type === "mention" ? d.trigger.event?.content ?? "" : d.promptText ?? "", cursor: `cur:${op?.cursor ?? "0"}`, restore: () => {} };
        },
      },
    }, async (h) => {
      const tags20 = Array.from({ length: 20 }, (_, i) => ["imeta", `url https://cdn.example/img-${i}.png`, "m image/png", "size 100", `filename img-${i}.png`]);
      const startedErr: string[] = [];
      const errGates = new Map<string, ReturnType<typeof gate<AnyRec>>>();
      const dErr = h.makeDelivery("too-big", {
        tags: tags20,
        agent: {
          media: async (u: string) => {
            startedErr.push(u);
            if (u.endsWith("/img-0.png")) return { path: "/tmp/img-0.png", size: 11 * 1024 * 1024, type: "image/png", data: pngB64 };
            const g = gate<AnyRec>();
            errGates.set(u, g);
            return g.promise;
          },
        },
      });
      const rErr = await h.type.run(dErr.delivery).then(() => dErr.done());
      expect([rErr.ok, startedErr.length <= 3, /too large|10 MB/i.test(h.replies.join("\n") + (rErr.error ?? ""))]).toEqual([false, true, true]);
      for (const g of errGates.values()) g.resolve({ path: "/tmp/late.png", size: 68, type: "image/png", data: pngB64 });

      const tags6 = Array.from({ length: 6 }, (_, i) => ["imeta", `url https://cdn.example/ok-${i}.png`, "m image/png", "size 68", `filename ok-${i}.png`]);
      let inFlight = 0, maxInFlight = 0;
      const startedOk: string[] = [];
      const okGates = new Map<string, ReturnType<typeof gate<AnyRec>>>();
      const okSeen = Array.from({ length: 6 }, () => gate<void>());
      const dOk = h.makeDelivery("bounded-ok", {
        tags: tags6,
        agent: {
          media: async (u: string) => {
            const idx = startedOk.length;
            startedOk.push(u);
            inFlight++;
            maxInFlight = Math.max(maxInFlight, inFlight);
            const g = gate<AnyRec>();
            okGates.set(u, g);
            okSeen[idx]?.resolve();
            try { return await g.promise; }
            finally { inFlight--; }
          },
        },
      });
      const pOk = h.type.run(dOk.delivery);
      await okSeen[2]!.promise;
      await flush(10);
      expect([startedOk.length, maxInFlight]).toEqual([3, 3]);
      for (let i = 0; i < 6; i++) {
        const u = `https://cdn.example/ok-${i}.png`;
        okGates.get(u)!.resolve({ path: `/tmp/ok-${i}.png`, size: 68, type: "image/png", data: pngB64 });
        if (i + 3 < 6) await okSeen[i + 3]!.promise;
        expect(maxInFlight).toBeLessThanOrEqual(3);
      }
      await pOk;
      expect([(await dOk.done()).ok, startedOk.length, h.agy.promptFrames.at(-1)!.params.prompt.filter((b: AnyRec) => b.type === "image").length]).toEqual([true, 6, 6]);

      const startedAbort: string[] = [];
      const abortGates = new Map<string, ReturnType<typeof gate<AnyRec>>>();
      const abort3 = gate<void>();
      const dAbort = h.makeDelivery("abort-media", {
        tags: tags6,
        agent: {
          media: async (u: string) => {
            startedAbort.push(u);
            const g = gate<AnyRec>();
            abortGates.set(u, g);
            if (startedAbort.length === 3) abort3.resolve();
            return g.promise;
          },
        },
      });
      const pAbort = h.type.run(dAbort.delivery);
      await abort3.promise;
      await flush(10);
      expect(startedAbort.length).toBe(3);
      dAbort.stop();
      for (const g of abortGates.values()) g.resolve({ path: "/tmp/aborted.png", size: 68, type: "image/png", data: pngB64 });
      await pAbort;
      expect([startedAbort.length, (await dAbort.done()).stopped]).toEqual([3, true]);

      const promptsBeforeFail = h.agy.promptFrames.length;
      const startedSibling: string[] = [];
      const siblingGates = new Map<string, ReturnType<typeof gate<AnyRec>>>();
      const sibling3 = gate<void>();
      const dPrompt = h.makeDelivery("prompt-fail", {
        tags: tags20,
        agent: {
          media: async (u: string) => {
            startedSibling.push(u);
            const g = gate<AnyRec>();
            siblingGates.set(u, g);
            if (startedSibling.length === 3) sibling3.resolve();
            return g.promise;
          },
        },
      });
      const pPrompt = h.type.run(dPrompt.delivery);
      await sibling3.promise;
      await flush(10);
      expect(startedSibling.length).toBe(3);
      promptFail.resolve();
      await pPrompt;
      const rPrompt = await dPrompt.done();
      for (const g of siblingGates.values()) g.resolve({ path: "/tmp/late-sibling.png", size: 68, type: "image/png", data: pngB64 });
      await flush(10);
      expect([rPrompt.ok, Boolean(rPrompt.stopped), startedSibling.length, h.agy.promptFrames.length, /Antigravity couldn't finish the turn\./.test(rPrompt.error ?? ""), /attachment|too large/i.test(rPrompt.error ?? "")]).toEqual([false, false, 3, promptsBeforeFail, true, false]);
    });
  });

  it("handles resume fallback/-32000 retry, 404 continue once, draining_failure, reply rejection & stray stdout", async () => {
    seedSignedIn();
    localStorage.setItem(`com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`, JSON.stringify({ id: "11111111-1111-4111-8111-000000000077", key: "chan-1/root-1", cwd: "/workspace", identity: JSON.stringify(["gemini-api-key", "", "", "~/.buzz"]), at: Date.now(), defaults: {} }));
    let resumes = 0;
    await withHost(apply, { agyOptions: { onFrame: (f: AnyRec, ctx: AnyRec) => (f.method === "session/resume" ? (ctx.emit({ id: f.id, error: ++resumes === 1 ? { code: -32000, message: "Unauth" } : { code: -32002, message: "Missing" } }), true) : false) } }, async (h) => {
      expect((await h.runTurn("fallback")).ok).toBe(true);
      expect(["authenticate", "session/resume", "session/new"].map((m) => h.agy.frames.filter((f) => f.method === m).length)).toEqual([2, 2, 1]);
      await flush();
      expect(h.activityText()).toContain("Started a new Antigravity session");
    });
    localStorage.clear(); seedSignedIn();
    await withHost(apply, { agyOptions: { onFrame: (f: AnyRec, ctx: AnyRec) => (f.method === "session/new" ? (ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }), true) : false) } }, async (h) => {
      await h.type.provider.check();
      const r = await h.runTurn("reauth-cap");
      expect([
        r.ok,
        Boolean(r.signedOut),
        h.agy.frames.filter((f: AnyRec) => f.method === "authenticate").length,
        h.agy.spawns.length,
        h.agy.spawns[1].args.some((a: string) => a.endsWith("-helper")),
        h.type.provider.snapshot().readiness,
      ]).toEqual([false, false, 3, 2, true, "ready"]);
    });
    localStorage.clear(); seedSignedIn();
    const err404 = (max: number) => outcomeRow("Error 404, Message: model endpoint transient, Status: NOT_FOUND", max, 17);
    const logs = ["431\nnosteps\n", err404(3), err404(3), err404(5)]; let li = 0;
    await withHost(apply, { commandHandlers: { "session-log": async () => logs[Math.min(li++, logs.length - 1)] } }, async (h) => {
      expect([(await h.runTurn("retry-404")).ok, h.agy.promptFrames.length, h.agy.promptFrames[1].params.prompt[0].text]).toEqual([false, 2, "continue"]);
    });
    localStorage.clear(); seedSignedIn(); const mcpHit = gate<void>(), mcpGate = gate<AnyRec>();
    await withHost(apply, { failTools: new Map([["read", () => (mcpHit.resolve(), mcpGate.promise)]]), agyOptions: { hold: true } }, async (h) => {
      const d = h.makeDelivery("drain"), p = h.type.run(d.delivery); await h.agy.waitForPrompt(1);
      const url = h.mcp.latestUrl(), inflight = h.mcp.rpc(url, "tools/call", { name: "read", arguments: {} }); await mcpHit.promise;
      h.agy.spawns[0].emit({ id: h.agy.spawns[0].heldPrompts.shift().id, error: { code: -32602, message: "bad input" } });
      let settled = false; const doneP = d.done().then((r) => (settled = true, r)); await flush(20); expect(settled).toBe(false);
      expect((await h.mcp.rpc(url, "tools/call", { name: "read", arguments: {} })).error?.message).toBe("No active turn");
      mcpGate.resolve({ result: { content: [{ type: "text", text: '{"ok":true}' }] } });
      expect((await inflight).result.content[0].text).toContain('"ok":true'); await p; expect((await doneP).ok).toBe(false);
    });
    localStorage.clear(); seedSignedIn();
    const proc = (globalThis as AnyRec).process, unhandled: unknown[] = [], onRej = (e: unknown) => { unhandled.push(e); }; proc.on("unhandledRejection", onRej);
    try {
      let n = 0;
      await withHost(apply, { kitOverrides: { reply: async () => { if (n === 1) throw new Error("reply boom"); } }, agyOptions: { onFrame: onPrompt((f, ctx) => (++n === 1 ? ctx.emit({ id: f.id, error: { code: -32602, message: "bad" } }) : endTurn(ctx, f))) } }, async (h) => {
        await expect(h.runTurn("h2-fail")).rejects.toThrow("reply boom");
        expect((await h.runTurn("h2-ok")).ok).toBe(true); await flush(20);
      });
      expect(unhandled).toHaveLength(0);
    } finally { proc.off("unhandledRejection", onRej); }
    const clock = useFakeClock(); localStorage.clear(); seedSignedIn(); let sn = 0;
    try {
      await withHost(apply, { agyOptions: { onFrame: onPrompt((f, ctx) => (++sn === 1 ? (ctx.emitRaw('stray line\n{"not":"rpc"}\n'), endTurn(ctx, f)) : ctx.emitRaw("noise\n".repeat(101)))) } }, async (h) => {
        expect((await h.runTurn("stray-ok")).ok).toBe(true);
        const d2 = h.makeDelivery("stray-flood"), p2 = h.type.run(d2.delivery); await h.agy.waitForPrompt(2); await clock.advance(300); await p2;
        expect((await d2.done()).ok).toBe(false);
      });
    } finally { clock.restore(); }
  });

  it("enforces PARK_WAKE_LIMIT, onWakeDropped, PIN_MAX_MS, 30s attachment readFile & error classifications", async () => {
    type Ctx = Parameters<typeof apply>[0];
    const clock = useFakeClock(), withWake = (wake: AnyRec) => (ctx: Ctx) => apply({ ...ctx, agents: { ...ctx.agents, supportsGuardedWake: true, wake } } as unknown as Ctx);
    try {
      seedSignedIn(); let wakeHit = gate<string>();
      await withHost(withWake(async (_m: string, p: AnyRec) => (wakeHit.resolve(p.text), { status: "delivered" })), {}, async (h) => {
        await h.runTurn("init"); const sp = h.agy.spawns[0], sid = [...h.agy.sessions.keys()][0];
        for (let i = 1; i <= 8; i++) {
          wakeHit = gate<string>();
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `bg ${i}` } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          const dw = h.makeDelivery("w", { trigger: { type: "plugin", plugin: "com.squareup.antigravity", text: await wakeHit.promise } }), wp = h.type.run(dw.delivery);
          await flush(10); await clock.advance(5_000); await wp; expect((await dw.done()).ok).toBe(true);
        }
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "bg 9" } }); await flush(20);
        expect([/8 automatic updates/.test(h.replies.join("\n")), h.agy.frames.some((f) => f.method === "session/close")]).toEqual([true, true]);
      });
      localStorage.clear(); seedSignedIn();
      await withHost(withWake(async () => ({ status: "dropped" })), {}, async (h) => {
        await h.runTurn("init"); upd(h.agy.spawns[0], [...h.agy.sessions.keys()][0], { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "bg" } }); await flush(20);
        expect([h.agy.frames.some((f) => f.method === "session/close"), /could not deliver a background wake/i.test(h.activityText())]).toEqual([true, true]);
      });
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { onFrame: onPrompt((f, ctx) => { toolCall(ctx, f.params.sessionId, "q1", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Pin?", options: ["A"] }] } }); endTurn(ctx, f); }) } }, async (h) => {
        await h.runTurn("pin");
        await clock.advance(241 * 60_000); expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(false);
        await clock.advance(31 * 60_000); expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(true);
      });
      localStorage.clear(); seedSignedIn(); let readHit = gate<void>();
      const pngOk = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const withHangRead = (ctx: Ctx) => apply({ ...ctx, host: { ...ctx.host, readFile: (p: string, o?: AnyRec) => (p === "/tmp/hang.png" ? (readHit.resolve(), new Promise(() => {})) : (ctx.host as AnyRec).readFile(p, o)) } } as Ctx);
      await withHost(withHangRead, { files: { "/tmp/ok.png": pngOk } }, async (h) => {
        for (let i = 0; i < 9; i++) {
          readHit = gate<void>();
          const d = h.makeDelivery("att", { media: new Map([["https://cdn.example/hang.png", { path: "/tmp/hang.png", size: 100, type: "image/png" }]]), tags: [["imeta", "url https://cdn.example/hang.png", "m image/png", "size 100", "filename hang.png"]] });
          const p = h.type.run(d.delivery); await readHit.promise; await clock.advance(30_000); await p; const r1 = await d.done();
          expect([r1.ok, /Couldn't read.*hang\.png/i.test((h.replies.at(-1) ?? "") + (r1.error ?? ""))]).toEqual([false, true]);
        }
        const okRes = await h.runTurn("after-hang", { media: new Map([["https://cdn.example/ok.png", { path: "/tmp/ok.png", size: pngOk.length, type: "image/png" }]]), tags: [["imeta", "url https://cdn.example/ok.png", "m image/png", `size ${pngOk.length}`, "filename ok.png"]] });
        expect([okRes.ok, h.agy.promptFrames.at(-1)?.params.prompt.some((b: AnyRec) => b.type === "image" && b.mimeType === "image/png")]).toEqual([true, true]);
      });
      let lc = 0;
      for (const cfg of [
        { agyOptions: { onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, error: { code: -32603, message: "token failed: invalid_rapt" } })) } },
        { agyOptions: { onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { error_subtype: "invalid_grant" } } })) } },
        { commandHandlers: { "session-log": async () => (++lc % 2 === 1 ? "431\nnosteps\n" : outcomeRow("oauth2: invalid_grant: expired")) }, agyOptions: { onFrame: onPrompt((f, ctx) => endTurn(ctx, f)) } },
      ]) {
        localStorage.clear(); seedSignedIn();
        await withHost(apply, cfg, async (h) => {
          await h.type.provider.check(); const r = await h.runTurn("grant"), out = h.replies.join("\n") + (r.error ?? "");
          expect([r.ok, h.type.provider.snapshot().readiness, /Sign in to Antigravity/i.test(out), h.store.keys().some((k: string) => k.includes("/session/"))]).toEqual([false, "attention", true, true]);
        });
      }
      localStorage.clear(); seedSignedIn(); let step = 0;
      const errs = [
        { code: -32603, message: "Internal error", data: { details: 'RESOURCE_EXHAUSTED, "quotaResetDelay": "2h30m"' } },
        { code: -32603, message: "Internal error", data: { error: { code: 403, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", domain: "cloudcode-pa.googleapis.com", reason: "VALIDATION_REQUIRED", metadata: { validation_url: "https://accounts.google.com/signin/continue?sarp=1" } }] } } },
        { code: -32603, message: "NON_RETRYABLE_QUOTA_EXCEEDED" },
      ];
      await withHost(apply, { agyOptions: { onFrame: onPrompt((f, ctx) => (step < errs.length ? ctx.emit({ id: f.id, error: errs[step++] }) : endTurn(ctx, f))) } }, async (h) => {
        const [r1, r2, r3, r4] = [await h.runTurn("q-delay"), await h.runTurn("val-url"), await h.runTurn("non-retry"), await h.runTurn("healthy")];
        expect([r1.ok, r2.ok, r3.ok, r4.ok, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([false, false, false, true, 1]);
        expect([/usage limit\. Try again after /i.test(h.replies[0]), /Verify your Google account in \[Antigravity settings\]\(buzz:\/\/settings/.test(h.replies[1]) && !/accounts\.google\.com|sarp=1/.test(h.replies[1]), /usage limit/i.test(h.replies[2])]).toEqual([true, true, true]);
      });
    } finally { clock.restore(); }
  });

  it("classifies stream/network drops & invalid chunks with reached-gated auto-continue once", async () => {
    const stepRow = (msg: string, max: number, reached: 0 | 1) => `431\n${JSON.stringify([{ max, type: 17, status: null, payload: encodeErrorStepPayload(msg), reached }])}`;
    const cases: { name: string; msg: string; reached: 0 | 1; match: RegExp; forbid?: RegExp; prompts: number }[] = [
      { name: "idle-reached", msg: "request failed: stream idle timeout", reached: 1, match: /timed out waiting for a response/i, prompts: 2 },
      { name: "idle-unreached", msg: "request failed: stream idle timeout", reached: 0, match: /timed out waiting for a response/i, prompts: 1 },
      { name: "net-banner-reached", msg: "There was a network issue connecting to the server, please try again.", reached: 1, match: /network issue connecting to Antigravity/i, prompts: 2 },
      { name: "net-banner-unreached", msg: "There was a network issue connecting to the server, please try again.", reached: 0, match: /network issue connecting to Antigravity/i, prompts: 1 },
      { name: "go-eof", msg: 'request failed: Post "https://cloudcode-pa.googleapis.com/v1": unexpected EOF', reached: 1, match: /network issue connecting to Antigravity/i, prompts: 2 },
      { name: "go-reset", msg: "stream reading error: read tcp 1.2.3.4:443: connection reset by peer", reached: 1, match: /network issue connecting to Antigravity/i, prompts: 2 },
      { name: "eof-marker-neg", msg: "stream reading error: EOF_MARKER", reached: 1, match: /stopped this turn because of an error/i, forbid: /network issue/i, prompts: 1 },
      { name: "eof-digit-neg", msg: "stream reading error: EOF2", reached: 1, match: /stopped this turn because of an error/i, forbid: /network issue/i, prompts: 1 },
      { name: "bad-chunk", msg: 'iterateResponseStream: invalid stream chunk: {"secret":"RAW_CHUNK_LEAK"}', reached: 0, match: /malformed response stream chunk/i, forbid: /RAW_CHUNK_LEAK/, prompts: 2 },
    ];
    for (const c of cases) {
      localStorage.clear(); seedSignedIn();
      const logs = ["431\nnosteps\n", stepRow(c.msg, 3, c.reached), stepRow(c.msg, 3, c.reached), stepRow(c.msg, 5, c.reached)];
      let li = 0;
      await withHost(apply, { commandHandlers: { "session-log": async () => logs[Math.min(li++, logs.length - 1)] } }, async (h) => {
        const res = await h.runTurn(c.name), out = h.replies.join("\n") + (res.error ?? "");
        expect([res.ok, h.agy.promptFrames.length, h.agy.promptFrames[1]?.params.prompt[0].text, c.match.test(out), c.forbid?.test(out) ?? false])
          .toEqual([false, c.prompts, c.prompts === 2 ? "continue" : undefined, true, false]);
      });
    }
    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          ctx.emit({ id: f.id, result: { stopReason: "error", error: { message: 'iterateResponseStream: invalid stream chunk: {"content":"TEST_CHUNK_TEXT"}' } } });
        }),
      },
    }, async (h) => {
      const res = await h.runTurn("result-error-chunk"), out = h.replies.join("\n") + (res.error ?? "");
      expect([res.ok, h.agy.promptFrames.length, h.agy.promptFrames[1]?.params.prompt[0].text, /malformed response stream chunk/i.test(out), /TEST_CHUNK_TEXT/.test(out)])
        .toEqual([false, 2, "continue", true, false]);
    });
    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn();
      let li = 0;
      await withHost(apply, {
        commandHandlers: { "session-log": async () => (++li === 1 ? "431\nnosteps\n" : stepRow("request failed: stream idle timeout", 3, 1)) },
        agyOptions: { hold: true },
      }, async (h) => {
        const d = h.makeDelivery("retired-idle"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await clock.advance(16 * 60_000); await p;
        const r = await d.done(), out = h.replies.join("\n") + (r.error ?? "");
        expect([r.ok, h.agy.promptFrames.length, /timed out waiting for a response/i.test(out)]).toEqual([false, 1, true]);
      });
    } finally { clock.restore(); }
  });

  it("retires stopped process before queued follow-up & recycles quiet agent-platform processes >=45m", async () => {
    seedSignedIn();
    const cancelHit = gate<void>(), releaseCancel = gate<void>();
    await withHost(apply, {
      agyOptions: {
        hold: true, answerCancel: false,
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/cancel") {
            cancelHit.resolve();
            void releaseCancel.promise.then(() => { const h = ctx.spawn.heldPrompts.shift(); if (h) ctx.emit({ id: h.id, result: { stopReason: "cancelled" } }); });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const d1 = h.makeDelivery("stop-me"), p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      d1.stop(); await cancelHit.promise;
      h.agy.state.hold = false;
      const d2 = h.makeDelivery("queued-after-stop"), p2 = h.type.run(d2.delivery);
      await flush(); releaseCancel.resolve();
      await Promise.all([p1, p2]);
      expect([(await d1.done()).stopped, (await d2.done()).ok, h.agy.spawns.length, h.agy.spawns[0].ended + h.agy.spawns[0].killed > 0]).toEqual([true, true, 2, true]);
    });

    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn(localStorage, { method: "agent-platform", project: "p", location: "us-central1" });
      await withHost(apply, {
        supportsGuardedWake: true,
        agyOptions: {
          onFrame: onPrompt((f, ctx) => {
            const txt = JSON.stringify(f.params);
            if (txt.includes("ask-hold")) toolCall(ctx, f.params.sessionId, "q1", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Keep?", options: ["Yes"] }] } });
            if (txt.includes("sched-hold")) toolCall(ctx, f.params.sessionId, "sc1", "schedule", { name: "schedule", status: "in_progress", rawInput: { DurationSeconds: 600, Prompt: "bg" } });
            endTurn(ctx, f);
          }),
        },
      }, async (h) => {
        expect((await h.runTurn("adc-1", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        const sid1 = h.agy.promptFrames[0].params.sessionId;
        await clock.advance(25 * 60_000); expect((await h.runTurn("adc-25m", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        await clock.advance(19 * 60_000); expect((await h.runTurn("adc-44m", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        expect(h.agy.spawns).toHaveLength(1);
        await clock.advance(2 * 60_000); expect((await h.runTurn("adc-46m", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        expect([h.agy.spawns.length, h.agy.spawns[0].ended + h.agy.spawns[0].killed > 0, h.agy.frames.some((f) => f.method === "session/resume" && f.params.sessionId === sid1)]).toEqual([2, true, true]);

        expect((await h.runTurn("ask-hold", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        await clock.advance(46 * 60_000);
        expect((await h.runTurn("Yes", { channelId: "c-adc", root: "r1" })).ok).toBe(true);
        expect(h.agy.spawns).toHaveLength(2);

        expect((await h.runTurn("sched-hold", { channelId: "c-bg", root: "r2" })).ok).toBe(true);
        const bgSpawns = h.agy.spawns.length;
        await clock.advance(46 * 60_000);
        expect((await h.runTurn("human-with-bg", { channelId: "c-bg", root: "r2" })).ok).toBe(true);
        expect(h.agy.spawns).toHaveLength(bgSpawns);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {}, async (h) => {
        expect((await h.runTurn("key-1")).ok).toBe(true);
        await clock.advance(25 * 60_000); expect((await h.runTurn("key-25m")).ok).toBe(true);
        await clock.advance(21 * 60_000); expect((await h.runTurn("key-46m")).ok).toBe(true);
        expect(h.agy.spawns).toHaveLength(1);
      });
    } finally { clock.restore(); }
  });

  it("verifies unsettled replies at 10s via plannerFinal, detaches background commands & guards openWirePrompts/replyOpen", async () => {
    type Ctx = Parameters<typeof apply>[0];
    const clock = useFakeClock();
    const withWake = (wake: AnyRec) => (ctx: Ctx) => apply({ ...ctx, agents: { ...ctx.agents, supportsGuardedWake: true, wake } } as unknown as Ctx);
    const prof = "/home/tester/.local/state/buzz-antigravity";
    try {
      localStorage.clear(); seedSignedIn();
      let lc = 0, rootTr = "", sfListing: "ok" | "null" | "bad-read" | "bad-roster" = "ok";
      let holdSf: ReturnType<typeof gate<void>> | undefined, sfHit: ReturnType<typeof gate<void>> | undefined;
      const dynFiles = new Map<string, Uint8Array>();
      const dynApply = (ctx: Ctx) => apply({ ...ctx, host: { ...ctx.host, readFile: async (p: string) => { const d = dynFiles.get(p); if (!d) throw new Error(`ENOENT: ${p}`); return d; } } } as unknown as Ctx);
      await withHost(dynApply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (++lc === 1 ? "431\nnosteps\n" : '431\n[{"max":5,"type":15,"status":3,"payload":null,"reached":1}]\n'),
          "session-files": async (input?: string) => {
            if (sfHit && !input?.includes("@")) { sfHit.resolve(); sfHit = undefined; await holdSf?.promise; }
            if (sfListing === "null") return null;
            const sid = input?.trim().split(/\s+/)[0] ?? "";
            if (input?.includes("@")) {
              return sfListing === "bad-roster"
                ? `R ${prof}/antigravity-acp\nF 120 1000 brain/${sid}/.system_generated/swarm/members.json\n`
                : `R ${prof}/antigravity-acp\n`;
            }
            const readLine = sfListing === "bad-read" ? "FM 16 1000 read.json\n" : "";
            return `R ${prof}/antigravity-acp\n${readLine}T ${enc(rootTr).length}\n${rootTr}`;
          },
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("unsettled"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        dynFiles.set(`${prof}/antigravity-acp/brain/${sid}/.system_generated/messages/read.json`, enc("{corrupt"));
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));
        const step5 = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "done" })}\n`;
        for (const bad of [
          `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [{ name: "read_file" }] })}\n`,
          `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", truncated_fields: ["tool_calls"] })}\n`,
          `${step5}${JSON.stringify({ step_index: 6, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [{ name: "read_file" }] })}\n`,
          `${step5}{"step_index":6,"type":`,
          `${JSON.stringify({ step_index: 4, type: "PLANNER_RESPONSE", status: "DONE" })}\n`,
          "",
        ]) {
          rootTr = bad;
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(11_000);
          expect(settled).toBe(false);
        }
        rootTr = step5;
        for (const mode of ["null", "bad-read", "bad-roster"] as const) {
          sfListing = mode;
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(11_000);
          expect(settled).toBe(false);
        }
        sfListing = "ok";

        const hit = sfHit = gate<void>(), hold = holdSf = gate<void>();
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await hit.promise;
        upd(sp, sid, { sessionUpdate: "usage_update", used: 105, size: 1000 });
        hold.resolve(); holdSf = undefined;
        await clock.advance(5_000);
        expect(settled).toBe(false);

        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "still talking" } });
        await clock.advance(6_000);
        expect(settled).toBe(false);

        rootTr = `${JSON.stringify({ step_index: 4, type: "PLANNER_RESPONSE", status: "DONE", content: "lag" })}\n`;
        upd(sp, sid, { sessionUpdate: "usage_update", used: 108, size: 1000 });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } });
        await clock.advance(11_000);
        expect(settled).toBe(false);
        rootTr = step5;
        await clock.advance(10_000);
        await p;
        expect([(await doneP).ok, sp.ended + sp.killed > 0]).toEqual([true, true]);
      });

      localStorage.clear(); seedSignedIn();
      let sqlStepSteer = 0;
      const steerTr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "steered ok" })}\n`;
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (sqlStepSteer === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStepSteer, type: 15, status: 3, payload: null, reached: 1, input: 2 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(steerTr).length}\n${steerTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("steer-retire-1"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("steer-retire-2"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        sqlStepSteer = 5;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "steered ok" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await Promise.all([p1, p2]);
        const [r1, r2] = [await d1.done(), await d2.done()];
        expect([r1.ok, !!r1.stopped, r2.ok, !!r2.stopped, sp.ended + sp.killed > 0]).toEqual([true, false, true, false, true]);
      });

      const runDetachSetup = async (
        emitProgress: (sp: AnyRec, sid: string) => void,
        afterDetach?: (ctx: { h: AnyRec; sp: AnyRec; sid: string; dSteer: AnyRec; pSteer: Promise<unknown>; doneSteer: Promise<AnyRec>; wakeHit: ReturnType<typeof gate<AnyRec>>; setLog: (step: number, tr: string) => void }) => Promise<void>,
      ) => {
        localStorage.clear(); seedSignedIn();
        let curStep2 = 0, curTr2 = ""; const wakeHit = gate<AnyRec>();
        await withHost(withWake(async (_m: string, payload: AnyRec) => (wakeHit.resolve(payload), { status: "delivered" })), {
          profilePath: prof,
          commandHandlers: {
            "session-log": async () => (curStep2 === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: curStep2, type: 15, status: 3, payload: null, reached: 1, input: 2 }])}\n`),
            "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(curTr2).length}\n${curTr2}`),
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d1 = h.makeDelivery("detach-cmd"), p1 = h.type.run(d1.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const dSteer = h.makeDelivery("detach-steer"), pSteer = h.type.run(dSteer.delivery);
          await h.agy.waitForPrompt(2); await flush();
          const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
          curStep2 = 5;
          curTr2 = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "running bg" })}\n`;
          toolCall(sp, sid, "cmd1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Started cmd" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(5_000);
          emitProgress(sp, sid);
          await clock.advance(5_000);
          await p1;
          const r1 = await d1.done(), doneSteer = dSteer.done();
          expect([r1.ok, !!r1.stopped, sp.ended + sp.killed, h.agy.frames.some((f) => f.method === "session/cancel")]).toEqual([true, false, 0, false]);
          if (afterDetach) {
            await afterDetach({ h, sp, sid, dSteer, pSteer, doneSteer, wakeHit, setLog: (step, tr) => { curStep2 = step; curTr2 = tr; } });
          } else {
            sp.releaseNextPrompt({ stopReason: "end_turn" });
            sp.releaseNextPrompt({ stopReason: "end_turn" });
            await pSteer;
          }
        });
      };

      for (const emitChunk of [
        (sp: AnyRec, sid: string) => upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "cmd1", content: { type: "text", text: "chunk" } }),
        (sp: AnyRec, sid: string) => upd(sp, sid, { sessionUpdate: "terminal_output_chunk", toolCallId: "cmd1", content: { type: "text", text: "term" } }),
      ]) {
        await runDetachSetup(emitChunk);
      }

      await runDetachSetup(
        (sp, sid) => toolUpd(sp, sid, "cmd1", "in_progress", { content: [{ type: "content", content: { type: "text", text: "tick" } }] }),
        async ({ h, sp, sid, pSteer, doneSteer, wakeHit, setLog }) => {
          const d2 = h.makeDelivery("followup-while-cmd", { config: { model: "gemini-deep" } }), p2 = h.type.run(d2.delivery);
          await h.agy.waitForPrompt(3); await flush();
          expect([h.agy.spawns.length, h.agy.frames.some((f: AnyRec) => f.method === "session/cancel")]).toEqual([1, false]);
          setLog(7, `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "running bg" })}\n${JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "still bg" })}\n`);
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Still running" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 110, size: 1000 });
          await clock.advance(10_000);
          await p2;
          expect((await d2.done()).ok).toBe(true);

          await clock.advance(16 * 60_000);
          await pSteer;
          const rSteer = await doneSteer;
          expect([rSteer.ok, !!rSteer.stopped, h.replies.some((r: string) => /quiet for 15 minutes/i.test(r)), sp.ended + sp.killed]).toEqual([true, false, false, 0]);

          toolUpd(sp, sid, "cmd1", "completed");
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Command finished." } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
          const wakePayload = await wakeHit.promise;
          expect(wakePayload.text).toContain("Antigravity wake:");
          const dw = h.makeDelivery("w", { trigger: { type: "plugin", plugin: "com.squareup.antigravity", text: wakePayload.text } }), wp = h.type.run(dw.delivery);
          await flush(10); await clock.advance(5_000); await wp;
          expect((await dw.done()).ok).toBe(true);

          h.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: h.defaultConfig() }] });
          await expect(h.type.sessionControls.run({ key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: h.defaultConfig() }, { channelId: "chan-1", root: "root-1" }, "compact")).rejects.toThrow(/active turn to finish/i);
          await clock.advance(31 * 60_000);
          expect(h.agy.frames.some((f: AnyRec) => f.method === "session/close")).toBe(false);
          sp.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 111, outputTokens: 45 } });
          sp.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 222, outputTokens: 55 } });
          sp.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 333, outputTokens: 65 } });
          await flush(5);
          const usageRows = await h.type.usage({ key: "owner/agent", config: h.defaultConfig() }, { since: 0, signal: new AbortController().signal });
          const obs = usageRows.flatMap((s: AnyRec) => s.observations);
          expect(obs.map((o: AnyRec) => [o.model, o.tokens])).toEqual([
            ["gemini-fast", { input: 111, output: 45 }],
            ["gemini-fast", { input: 222, output: 55 }],
            ["gemini-deep", { input: 333, output: 65 }],
          ]);
          await clock.advance(31 * 60_000);
          expect(h.agy.frames.some((f: AnyRec) => f.method === "session/close")).toBe(true);
        },
      );

      const runDetachedSteers = async (steerLabels: readonly string[], body: (ctx: {
        h: AnyRec; sid: string; sp: AnyRec; sessionKey: string;
        d1: AnyRec; p1: Promise<unknown>; steers: { d: AnyRec; p: Promise<unknown>; f: AnyRec; done: Promise<AnyRec>; settled: () => boolean }[];
      }) => Promise<void>) => {
        localStorage.clear(); seedSignedIn();
        let step = 0, tr = "";
        const sessionKey = `com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`;
        await withHost(withWake(async () => ({ status: "delivered" })), {
          profilePath: prof,
          commandHandlers: {
            "session-log": async () => (step === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: step, type: 15, status: 3, payload: null, reached: 1, input: 1 + steerLabels.length }])}\n`),
            "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(tr).length}\n${tr}`),
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d1 = h.makeDelivery("base-cmd"), p1 = h.type.run(d1.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sp = h.agy.spawns[0], sid = h.agy.promptFrames[0].params.sessionId;
          const steers: { d: AnyRec; p: Promise<unknown>; f: AnyRec; done: Promise<AnyRec>; settled: () => boolean }[] = [];
          for (let idx = 0; idx < steerLabels.length; idx++) {
            const d = h.makeDelivery(steerLabels[idx]), p = h.type.run(d.delivery);
            await h.agy.waitForPrompt(idx + 2); await flush();
            let doneFlag = false;
            const done = d.done().then((r) => (doneFlag = true, r));
            steers.push({ d, p, f: sp.heldPrompts[idx + 1], done, settled: () => doneFlag });
          }
          step = 5;
          tr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "detached" })}\n`;
          toolCall(sp, sid, "cmd1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "detached" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await body({ h, sid, sp, sessionKey, d1, p1, steers });
        });
      };
      const rejectBlocked = (sp: AnyRec, frame: AnyRec) => sp.emit({
        id: frame.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } },
      });
      const finishLatest = (h: AnyRec, result: AnyRec = { stopReason: "end_turn" }) => {
        const latest = h.agy.spawns.at(-1)!;
        latest.emit({ id: latest.heldPrompts.at(-1).id, result });
      };
      await runDetachedSteers(["steer-one", "steer-two"], async ({ h, sid, sp, d1, p1, steers: [s1, s2] }) => {
        await clock.advance(9_999);
        rejectBlocked(sp, s1.f);
        await clock.advance(2);
        await p1;
        await h.agy.waitForPrompt(4);
        expect(JSON.stringify(h.agy.promptFrames[3].params)).toContain("steer-one");
        toolUpd(sp, sid, "cmd1", "completed");
        sp.emit({ id: s2.f.id, result: { stopReason: "end_turn" } });
        finishLatest(h);
        await clock.advance(5_000);
        await Promise.all([s1.p, s2.p]);
        expect([(await d1.done()).ok, (await s2.done).ok, (await s1.done).ok]).toEqual([true, true, true]);
      });
      await runDetachedSteers(["steer-one", "steer-two"], async ({ h, sid, sp, sessionKey, d1, p1, steers: [s1, s2] }) => {
        await clock.advance(10_001);
        await p1;
        expect([(await d1.done()).ok, s1.settled(), s2.settled()]).toEqual([true, false, false]);
        const m3 = h.makeDelivery("mention-three"), pm3 = h.type.run(m3.delivery);
        await h.agy.waitForPrompt(4); await flush();
        expect(JSON.stringify(h.agy.promptFrames[3].params)).toContain("mention-three");
        const cursorBeforeReject = JSON.parse(h.store.get(sessionKey) ?? "{}").cursor;
        rejectBlocked(sp, s1.f);
        await flush(10);
        expect([cursorBeforeReject, JSON.parse(h.store.get(sessionKey) ?? "{}").cursor]).toEqual(["cur:cur:cur:cur:0", "cur:cur:cur:cur:0"]);
        toolUpd(sp, sid, "cmd1", "completed");
        sp.emit({ id: s2.f.id, result: { stopReason: "end_turn" } });
        finishLatest(h);
        await clock.advance(5_000);
        await pm3;
        await h.agy.waitForPrompt(5);
        expect(JSON.stringify(h.agy.promptFrames[4].params)).toContain("steer-one");
        finishLatest(h);
        await clock.advance(5_000);
        await Promise.all([s1.p, s2.p]);
        expect([(await m3.done()).ok, (await s1.done).ok, (await s2.done).ok]).toEqual([true, true, true]);
      });
      await runDetachedSteers(["steer-one", "steer-two"], async ({ h, sid, sp, d1, p1, steers: [s1, s2] }) => {
        await clock.advance(10_001);
        await p1;
        sp.emit({ id: sp.heldPrompts[0].id, result: { stopReason: "end_turn" } });
        sp.emit({ id: s2.f.id, result: { stopReason: "end_turn" } });
        await s2.p;
        expect([(await d1.done()).ok, (await s2.done).ok, s1.settled()]).toEqual([true, true, false]);
        for (let tick = 0; tick < 14; tick++) {
          await clock.advance(60_000);
          toolUpd(sp, sid, "cmd1", "in_progress", { content: [{ type: "content", content: { type: "text", text: `t${tick}` } }] });
        }
        await clock.advance(59_000);
        const m3 = h.makeDelivery("new-before-expiry"), pm3 = h.type.run(m3.delivery);
        await h.agy.waitForPrompt(4); await flush();
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "still working" } });
        await clock.advance(5_000);
        const rS1 = await s1.done;
        expect([rS1.ok, /did not confirm this follow-up message after 15 minutes/i.test(rS1.error ?? ""), /Buzz stopped the turn/i.test(rS1.error ?? ""), h.agy.frames.some((f: AnyRec) => f.method === "session/cancel"), sp.ended + sp.killed]).toEqual([false, true, false, false, 0]);
        toolUpd(sp, sid, "cmd1", "completed");
        finishLatest(h);
        await clock.advance(5_000);
        await pm3;
        const rM3 = await m3.done();
        expect([rM3.ok, !!rM3.stopped, h.agy.frames.some((f: AnyRec) => f.method === "session/cancel")]).toEqual([true, false, false]);
      });
      await runDetachedSteers(["steer-one", "steer-two"], async ({ h, sid, sp, d1, p1, steers: [s1, s2] }) => {
        await clock.advance(10_001);
        await p1;
        sp.emit({ id: sp.heldPrompts[0].id, result: { stopReason: "end_turn" } });
        sp.emit({ id: s2.f.id, result: { stopReason: "end_turn" } });
        await clock.advance(15 * 60_000 + 1_000);
        expect([(await d1.done()).ok, (await s2.done).ok, (await s1.done).ok, h.agy.frames.some((f: AnyRec) => f.method === "session/cancel"), sp.ended + sp.killed]).toEqual([true, true, false, false, 0]);
        toolUpd(sp, sid, "cmd1", "completed");
        await flush(10);
        expect(sp.ended + sp.killed).toBe(0);
      });
      await runDetachedSteers(["steer-one", "steer-two", "steer-three"], async ({ h, sid, sp, d1, p1, steers: [s1, s2, s3] }) => {
        await clock.advance(9_999);
        rejectBlocked(sp, s2.f);
        await clock.advance(2);
        await p1;
        sp.emit({ id: sp.heldPrompts[0].id, result: { stopReason: "end_turn" } });
        sp.emit({ id: s3.f.id, result: { stopReason: "end_turn" } });
        await s3.p;
        const m4 = h.makeDelivery("mention-four"), pm4 = h.type.run(m4.delivery);
        await h.agy.waitForPrompt(5); await flush();
        expect(JSON.stringify(h.agy.promptFrames[4].params)).toContain("mention-four");
        toolUpd(sp, sid, "cmd1", "completed");
        finishLatest(h);
        await clock.advance(5_000);
        await pm4;
        sp.emit({ id: s1.f.id, result: { stopReason: "end_turn" } });
        await h.agy.waitForPrompt(6); await flush();
        expect(JSON.stringify(h.agy.promptFrames[5].params)).toContain("steer-two");
        finishLatest(h);
        await clock.advance(5_000);
        await Promise.all([s1.p, s2.p]);
        expect([(await d1.done()).ok, (await m4.done()).ok, (await s1.done).ok, (await s2.done).ok, (await s3.done).ok]).toEqual([true, true, true, true, true]);
      });
      await runDetachedSteers(["steer-one", "steer-two", "steer-three"], async ({ h, sid, sp, p1, steers: [s1, s2, s3] }) => {
        await clock.advance(9_999);
        rejectBlocked(sp, s2.f);
        await clock.advance(2);
        await p1;
        sp.emit({ id: sp.heldPrompts[0].id, result: { stopReason: "end_turn" } });
        sp.emit({ id: s3.f.id, result: { stopReason: "end_turn" } });
        const m4 = h.makeDelivery("mention-four-fifo"), pm4 = h.type.run(m4.delivery);
        await h.agy.waitForPrompt(5); await flush();
        rejectBlocked(sp, s1.f);
        toolUpd(sp, sid, "cmd1", "completed");
        finishLatest(h);
        await clock.advance(5_000);
        await pm4;
        await h.agy.waitForPrompt(6); await flush();
        expect(JSON.stringify(h.agy.promptFrames[5].params)).toContain("steer-one");
        finishLatest(h);
        await clock.advance(5_000);
        await h.agy.waitForPrompt(7); await flush();
        expect(JSON.stringify(h.agy.promptFrames[6].params)).toContain("steer-two");
        finishLatest(h);
        await clock.advance(5_000);
        await Promise.all([s1.p, s2.p, s3.p]);
        expect([(await m4.done()).ok, (await s1.done).ok, (await s2.done).ok, (await s3.done).ok, h.agy.promptFrames.length]).toEqual([true, true, true, true, 7]);
      });
      for (const retryOutcome of ["ok", "fail"] as const) {
        await runDetachedSteers(["only-steer"], async ({ h, sid, sp, d1, p1, steers: [s1] }) => {
          await clock.advance(10_001);
          await p1;
          expect([(await d1.done()).ok, s1.settled()]).toEqual([true, false]);
          rejectBlocked(sp, s1.f);
          await h.agy.waitForPrompt(3); await flush();
          expect(JSON.stringify(h.agy.promptFrames[2].params)).toContain("only-steer");
          toolUpd(sp, sid, "cmd1", "completed");
          finishLatest(h, retryOutcome === "ok" ? { stopReason: "end_turn" } : { stopReason: "error", error: { message: "retry exploded" } });
          await clock.advance(5_000);
          await s1.p;
          const rS1 = await s1.done;
          expect([rS1.ok, h.replies.some((r: string) => /retry exploded/i.test(r))]).toEqual([retryOutcome === "ok", retryOutcome === "fail"]);
        });
      }

      localStorage.clear(); seedSignedIn();
      let lc3 = 0;
      const singleStep5 = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "running bg" })}\n`;
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (++lc3 === 1 ? "431\nnosteps\n" : '431\n[{"max":5,"type":15,"status":3,"payload":null,"reached":1}]\n'),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(singleStep5).length}\n${singleStep5}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d = h.makeDelivery("no-wake-no-detach"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));
        toolCall(sp, sid, "cmd1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(15_000);
        expect(settled).toBe(false);
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        toolUpd(sp, sid, "cmd1", "completed");
        await clock.advance(5_000); await p; expect((await doneP).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: onPrompt((f, ctx) => {
            toolCall(ctx, f.params.sessionId, "w1", "run_command", { kind: "execute", status: "in_progress" });
            endTurn(ctx, f);
          }),
        },
      }, async (h) => {
        const d = h.makeDelivery("ws-after-usage"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush(20);
        let settled = false; const doneP = d.done().then((r) => (settled = true, r));
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        toolUpd(sp, sid, "w1", "completed");
        upd(sp, sid, { sessionUpdate: "usage_update", used: 50, size: 1000 });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } });
        await clock.advance(1_000); expect(settled).toBe(false);
        await clock.advance(4_000); expect(settled).toBe(true); await p;
        expect((await doneP).ok).toBe(true);
      });
    } finally { clock.restore(); }
  });

  it("falls back to saved disk paths on aggregate 15 MiB media overflow while rejecting >10 MiB single images", async () => {
    seedSignedIn();
    const MiB = 1024 * 1024;
    const pngHdr = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const pdf8 = new Uint8Array(8 * MiB); pdf8.set(enc("%PDF-1.4\nhi\n"));
    const png8 = new Uint8Array(8 * MiB); png8.set(pngHdr);
    const png11 = new Uint8Array(11 * MiB); png11.set(pngHdr);
    const inlinePng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const cdn = "https://cdn.example/", im = (n: string, m: string, s: number) => ["imeta", `url ${cdn}${n}`, `m ${m}`, `size ${s}`, `filename ${n}`];
    const media = new Map<string, AnyRec>([
      [`${cdn}doc8.pdf`, { path: "/tmp/doc8.pdf", size: 8 * MiB, type: "application/pdf" }],
      [`${cdn}img8a.png`, { path: "/tmp/img8a.png", size: 8 * MiB, type: "image/png", data: inlinePng }],
      [`${cdn}img8b.png`, { path: "/tmp/img8b.png", size: 8 * MiB, type: "image/png", data: inlinePng }],
      [`${cdn}img8lied.png`, { path: "/tmp/img8lied.png", size: 1 * MiB, type: "image/png" }],
      [`${cdn}img11.png`, { path: "/tmp/img11.png", size: 11 * MiB, type: "image/png", data: inlinePng }],
      [`${cdn}img11lied.png`, { path: "/tmp/img11lied.png", size: 1 * MiB, type: "image/png" }],
    ]);
    await withHost(apply, {
      files: { "/tmp/doc8.pdf": pdf8, "/tmp/img8lied.png": png8, "/tmp/img11lied.png": png11 },
    }, async (h) => {
      const rPdfPng = await h.runTurn("pdf-then-png", { media, tags: [im("doc8.pdf", "application/pdf", 8 * MiB), im("img8a.png", "image/png", 8 * MiB)] });
      const bPdfPng: AnyRec[] = h.agy.promptFrames[0].params.prompt;
      const tPdfPng = bPdfPng.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      expect([rPdfPng.ok, bPdfPng.filter((b) => b.type === "resource").length, bPdfPng.filter((b) => b.type === "image").length, tPdfPng.includes("/tmp/img8a.png")]).toEqual([true, 1, 0, true]);

      const rPngPdf = await h.runTurn("png-then-pdf", { media, tags: [im("img8a.png", "image/png", 8 * MiB), im("doc8.pdf", "application/pdf", 8 * MiB)] });
      const bPngPdf: AnyRec[] = h.agy.promptFrames[1].params.prompt;
      const tPngPdf = bPngPdf.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      expect([rPngPdf.ok, bPngPdf.filter((b) => b.type === "image").length, bPngPdf.filter((b) => b.type === "resource").length, tPngPdf.includes("/tmp/doc8.pdf")]).toEqual([true, 1, 0, true]);

      const rTwoPng = await h.runTurn("two-pngs", { media, tags: [im("img8a.png", "image/png", 8 * MiB), im("img8b.png", "image/png", 8 * MiB)] });
      const bTwoPng: AnyRec[] = h.agy.promptFrames[2].params.prompt;
      const tTwoPng = bTwoPng.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      expect([rTwoPng.ok, bTwoPng.filter((b) => b.type === "image").length, tTwoPng.includes("/tmp/img8b.png")]).toEqual([true, 1, true]);

      const rLiedAggregate = await h.runTurn("two-pngs-post-read", { media, tags: [im("img8a.png", "image/png", 8 * MiB), im("img8lied.png", "image/png", 1 * MiB)] });
      const bLiedAgg: AnyRec[] = h.agy.promptFrames[3].params.prompt;
      const tLiedAgg = bLiedAgg.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      expect([rLiedAggregate.ok, bLiedAgg.filter((b) => b.type === "image").length, tLiedAgg.includes("/tmp/img8lied.png")]).toEqual([true, 1, true]);

      const rSingleBig = await h.runTurn("single-11m", { media, tags: [im("img11.png", "image/png", 11 * MiB)] });
      expect([rSingleBig.ok, /too large/i.test((h.replies.at(-1) ?? "") + (rSingleBig.error ?? ""))]).toEqual([false, true]);

      const rSingleLied = await h.runTurn("single-11m-lied", { media, tags: [im("img11lied.png", "image/png", 1 * MiB)] });
      expect([rSingleLied.ok, /Couldn't read/i.test((h.replies.at(-1) ?? "") + (rSingleLied.error ?? ""))]).toEqual([false, true]);
    });
  });

  it("releases silent detached commands without killing agy and unpins slots after 30m silence while protecting active work", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    try {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { supportsGuardedWake: true, agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("stuck-stdin"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        toolCall(sp, sid, "stdin-1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(31 * 60_000);
        await p1;
        expect([(await d1.done()).ok, sp.ended + sp.killed]).toEqual([true, 0]);

        const d2 = h.makeDelivery("fast-after-release"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2);
        let d2Settled = false; const done2 = d2.done().then((r) => (d2Settled = true, r));
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(5_000);
        await p2;
        expect([d2Settled, (await done2).ok, h.agy.spawns.length, sp.ended + sp.killed]).toEqual([true, true, 1, 0]);

        await clock.advance(31 * 60_000);
        expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(false);
        await clock.advance(241 * 60_000);
        expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { supportsGuardedWake: true, agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("active-bg"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        toolCall(sp, sid, "live-1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "watch" } });
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(20 * 60_000);
        upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "live-1", content: { type: "text", text: "pulse" } });
        await clock.advance(15 * 60_000);
        let settled = false; const done1 = d1.done().then((r) => (settled = true, r));
        await flush();
        expect(settled).toBe(false);
        toolUpd(sp, sid, "live-1", "completed");
        upd(sp, sid, { sessionUpdate: "usage_update", used: 50, size: 1000 });
        await flush(20);
        await clock.advance(5_000);
        await p1;
        expect((await done1).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      let sqlStep = 0, rootTr = "";
      await withHost(apply, {
        profilePath: prof,
        supportsGuardedWake: true,
        commandHandlers: {
          "session-log": async () => (sqlStep === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStep, type: 15, status: 3, payload: null, reached: 1 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(rootTr).length}\n${rootTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("detached-open-wire-release"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const ts = new Date(clock.now()).toISOString();
        sqlStep = 5;
        rootTr = [
          JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [
            { id: "other-call-id", name: "run_command", args: { CommandLine: "cat" } },
            { id: "cmd-by-toolid", name: "run_command", args: { CommandLine: "sleep 999" } },
          ] }),
          JSON.stringify({ step_index: 2, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-1` }),
          JSON.stringify({ step_index: 3, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-2` }),
          JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "waiting" }),
        ].join("\n") + "\n";
        toolCall(sp, sid, "cmd-by-taskid", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        toolUpd(sp, sid, "cmd-by-taskid", "in_progress", { rawOutput: { task_id: `${sid}/task-1` } });
        toolCall(sp, sid, "cmd-by-toolid", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 999" } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "waiting" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await p1;
        expect([(await d1.done()).ok, sp.heldPrompts.length, h.agy.frames.some((f) => f.method === "session/close")]).toEqual([true, 1, false]);
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), sp.killed + sp.ended, await h.processLimitHandlers[0]!()]).toEqual([false, 0, true]);
        expect(sp.killed + sp.ended).toBeGreaterThan(0);
      });

      localStorage.clear(); seedSignedIn();
      let sqlStepPin = 0, rootTrPin = "";
      await withHost(apply, {
        profilePath: prof,
        supportsGuardedWake: true,
        commandHandlers: {
          "session-log": async () => (sqlStepPin === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStepPin, type: 15, status: 3, payload: null, reached: 1 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(rootTrPin).length}\n${rootTrPin}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("pin-unrelated-task"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const ts = new Date(clock.now()).toISOString();
        sqlStepPin = 5;
        rootTrPin = [
          JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [
            { id: "cmd-rel", name: "run_command", args: { CommandLine: "cat" } },
            { id: "cmd-live-task", name: "run_command", args: { CommandLine: "make all" } },
          ] }),
          JSON.stringify({ step_index: 2, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-1` }),
          JSON.stringify({ step_index: 3, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-2` }),
          JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "building" }),
        ].join("\n") + "\n";
        toolCall(sp, sid, "cmd-rel", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "cmd-rel", content: { type: "text", text: `watching peer ${sid}/task-2 logs` } });
        toolUpd(sp, sid, "cmd-rel", "in_progress", { rawOutput: { task_id: `${sid}/task-1` } });
        toolCall(sp, sid, "cmd-active-peer", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "watch" } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "building" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await p1;
        await clock.advance(20 * 60_000);
        upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "cmd-active-peer", content: { type: "text", text: "still running" } });
        await clock.advance(15 * 60_000);
        expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(false);
        await clock.advance(20 * 60_000);
        expect(h.agy.frames.some((f) => f.method === "session/close")).toBe(false);
        const d2 = h.makeDelivery("flush-peer-frames"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        sp.emit({ id: sp.heldPrompts.at(-1).id, result: { stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1 } } });
        await clock.advance(5_000);
        await p2;
        expect((await d2.done()).ok).toBe(true);
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), await h.processLimitHandlers[0]!()]).toEqual([false, false]);
        rootTrPin += JSON.stringify({ step_index: 6, type: "SYSTEM_MESSAGE", content: `[Message] sender=${sid}/task-2 content=Task id "${sid}/task-2" finished with result: ok` }) + "\n"
          + JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "done" }) + "\n";
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), sp.killed + sp.ended, await h.processLimitHandlers[0]!()]).toEqual([false, 0, true]);
        expect(sp.killed + sp.ended).toBeGreaterThan(0);
      });

      localStorage.clear(); seedSignedIn();
      let sqlStepConflict = 0, rootTrConflict = "";
      await withHost(apply, {
        profilePath: prof,
        supportsGuardedWake: true,
        commandHandlers: {
          "session-log": async () => (sqlStepConflict === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStepConflict, type: 15, status: 3, payload: null, reached: 1 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(rootTrConflict).length}\n${rootTrConflict}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("conflict-preserves-peer"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const ts = new Date(clock.now()).toISOString();
        sqlStepConflict = 5;
        rootTrConflict = [
          JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [
            { id: "cmd-conflict", name: "run_command", args: { CommandLine: "cat" } },
            { id: "cmd-peer", name: "run_command", args: { CommandLine: "make all" } },
          ] }),
          JSON.stringify({ step_index: 2, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-1` }),
          JSON.stringify({ step_index: 3, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-2` }),
          JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "building" }),
        ].join("\n") + "\n";
        toolCall(sp, sid, "cmd-conflict", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        toolUpd(sp, sid, "cmd-conflict", "in_progress", { rawOutput: { task_id: `${sid}/task-2` } });
        toolUpd(sp, sid, "cmd-conflict", "in_progress", { rawOutput: { task_id: `${sid}/task-1` } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "building" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await p1;
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), await h.processLimitHandlers[0]!()]).toEqual([false, false]);
        rootTrConflict += JSON.stringify({ step_index: 6, type: "SYSTEM_MESSAGE", content: `[Message] sender=${sid}/task-2 content=Task id "${sid}/task-2" finished with result: ok` }) + "\n"
          + JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "done" }) + "\n";
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), sp.killed + sp.ended, await h.processLimitHandlers[0]!()]).toEqual([false, 0, true]);
        expect(sp.killed + sp.ended).toBeGreaterThan(0);
      });

      localStorage.clear(); seedSignedIn();
      let sqlStepCopied = 0, rootTrCopied = "";
      await withHost(apply, {
        profilePath: prof,
        supportsGuardedWake: true,
        commandHandlers: {
          "session-log": async () => (sqlStepCopied === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: sqlStepCopied, type: 15, status: 3, payload: null, reached: 1 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(rootTrCopied).length}\n${rootTrCopied}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("copied-launch-preserves-peer"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const ts = new Date(clock.now()).toISOString();
        sqlStepCopied = 5;
        rootTrCopied = [
          JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [
            { id: "cmd-conflict", name: "run_command", args: { CommandLine: "cat" } },
            { id: "cmd-peer", name: "run_command", args: { CommandLine: "make all" } },
          ] }),
          JSON.stringify({ step_index: 2, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-1` }),
          JSON.stringify({ step_index: 3, type: "GENERIC", status: "RUNNING", created_at: ts, content: `Tool is running as a background task with task id: ${sid}/task-2` }),
          JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "building" }),
        ].join("\n") + "\n";
        toolCall(sp, sid, "cmd-conflict", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "cmd-conflict", content: { type: "text", text: `peer log:\nTool is running as a background task with task id: ${sid}/task-2\nstill waiting` } });
        toolUpd(sp, sid, "cmd-conflict", "in_progress", { rawOutput: { task_id: `${sid}/task-2` } });
        toolCall(sp, sid, "cmd-unmapped", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        upd(sp, sid, { sessionUpdate: "tool_call_content_chunk", toolCallId: "cmd-unmapped", content: { type: "text", text: `peer log:\nTool is running as a background task with task id: ${sid}/task-2\nstill waiting` } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "building" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await p1;
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), await h.processLimitHandlers[0]!()]).toEqual([false, false]);
        rootTrCopied += JSON.stringify({ step_index: 6, type: "SYSTEM_MESSAGE", content: `[Message] sender=${sid}/task-2 content=Task id "${sid}/task-2" finished with result: ok` }) + "\n"
          + JSON.stringify({ step_index: 7, type: "PLANNER_RESPONSE", status: "DONE", content: "done" }) + "\n";
        await clock.advance(31 * 60_000);
        expect([h.agy.frames.some((f) => f.method === "session/close"), sp.killed + sp.ended, await h.processLimitHandlers[0]!()]).toEqual([false, 0, true]);
        expect(sp.killed + sp.ended).toBeGreaterThan(0);
      });
    } finally { clock.restore(); }
  });

  it("retires poisoned process on omitted model configOption and surfaces Agent Platform quota-project hint", async () => {
    for (const [auth, cfg, match] of [
      [{ method: "agent-platform", project: "p", location: "us-central1" }, undefined, /businessaicode\.googleapis\.com.*USER_PROJECT_DENIED.*set-quota-project/i],
      [{ method: "gemini-api-key", project: "", location: "" }, { model: "" }, /could not load its model list/i],
    ] as const) {
      localStorage.clear(); seedSignedIn(localStorage, auth);
      let newCount = 0;
      await withHost(apply, {
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/new" && ++newCount === 1) {
              ctx.emit({ id: f.id, result: { sessionId: "11111111-1111-4111-8111-000000000101", configOptions: [{ id: "mode", category: "mode", currentValue: "default", options: [{ value: "default", name: "Default" }] }] } });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        const r1 = await h.runTurn("omitted-model", cfg ? { config: cfg } : undefined), out = h.replies.join("\n") + (r1.error ?? "");
        expect([r1.ok, match.test(out), /doesn't offer that model/i.test(out)]).toEqual([false, true, false]);
        const r2 = await h.runTurn("recovered-model", cfg ? { config: cfg } : undefined);
        expect([r2.ok, h.agy.spawns.length]).toEqual([true, 2]);
      });
    }
  });

  it("bounds close() on wedged child exit and preserves folder protection until late exit settles", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    try {
      localStorage.clear(); seedSignedIn();
      const boundSlots = new Map<string, string>(), clears: string[] = [];
      let wedgedKill = 0, spawnNum = 0;
      const lateExit1 = gate<number | null>();
      const hBound = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          profile: async (i) => {
            if (i?.includes("\nclear ") || i?.startsWith("clear ")) clears.push(i);
            return `${prof}\n`;
          },
          "setup-folder": async (i) => {
            const parts = (i ?? "").trimEnd().split("\n");
            if (parts[0] === "bind" && parts[1] && parts[2]) { boundSlots.set(parts[1], parts[2]); return "bound\n"; }
            if (parts[0] === "children" && parts[1]) return boundSlots.has(parts[1]) ? `slot ${boundSlots.get(parts[1])}\n` : "absent\n";
            return "";
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hBound.agy.spawn(id, o);
          if (++spawnNum === 1) return { ...p, kill: async () => { wedgedKill++; }, exited: lateExit1.promise };
          return p;
        },
      });
      try {
        expect((await hBound.runTurn("wedged-bound-1")).ok).toBe(true);
        let retired = false;
        const retiring = hBound.type.retire("owner/agent").then(() => { retired = true; });
        await flush();
        expect([wedgedKill, retired]).toEqual([1, false]);
        await clock.advance(5_000);
        await retiring;
        expect(retired).toBe(true);

        const blockedReopen = await hBound.runTurn("reopen-before-late-exit");
        expect([blockedReopen.ok, /profile folder/i.test((hBound.replies.at(-1) ?? "") + (blockedReopen.error ?? "")), clears.length, hBound.agy.spawns.length]).toEqual([false, true, 0, 1]);

        lateExit1.resolve(null);
        await flush(10);
        const recovered = await hBound.runTurn("reopen-after-late-exit");
        expect([recovered.ok, clears.length > 0, hBound.agy.spawns.length]).toEqual([true, true, 2]);
      } finally { hBound.unload(); }

      localStorage.clear(); seedSignedIn();
      const drops: string[] = [];
      const lateExit2 = gate<number | null>(), newSeen = gate<void>();
      const hUnbound = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "setup-folder": async (i) => {
            const parts = (i ?? "").trimEnd().split("\n");
            if (parts[0] === "drop" && parts[1]) { drops.push(parts[1]); return ""; }
            if (parts[0] === "children") return "absent\n";
            return "";
          },
        },
        agyOptions: {
          onFrame: (f: AnyRec) => {
            if (f.method === "session/new") { newSeen.resolve(); return true; }
            return false;
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hUnbound.agy.spawn(id, o);
          return { ...p, kill: async () => {}, exited: lateExit2.promise };
        },
      });
      try {
        const d = hUnbound.makeDelivery("wedged-unbound"), p = hUnbound.type.run(d.delivery);
        await newSeen.promise; await flush();
        const retiring = hUnbound.type.retire("owner/agent");
        await clock.advance(5_000);
        await retiring;
        await p.then(() => undefined, () => undefined);
        expect(drops).toHaveLength(0);

        lateExit2.resolve(null);
        await flush(10);
        expect(drops).toHaveLength(1);
        expect(drops[0]).toMatch(/^sessions\/[0-9a-f-]{36}$/);
      } finally { hUnbound.unload(); }

      localStorage.clear(); seedSignedIn();
      const rejBoundSlots = new Map<string, string>(), rejClears: string[] = [], rejDrops: string[] = [];
      let rejectBoundExit!: (err: Error) => void;
      const boundRejExited = new Promise<number | null>((_r, rej) => { rejectBoundExit = rej; });
      const hRejBound = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          profile: async (i) => {
            if (i?.includes("\nclear ") || i?.startsWith("clear ")) rejClears.push(i);
            return `${prof}\n`;
          },
          "setup-folder": async (i) => {
            const parts = (i ?? "").trimEnd().split("\n");
            if (parts[0] === "bind" && parts[1] && parts[2]) { rejBoundSlots.set(parts[1], parts[2]); return "bound\n"; }
            if (parts[0] === "children" && parts[1]) return rejBoundSlots.has(parts[1]) ? `slot ${rejBoundSlots.get(parts[1])}\n` : "absent\n";
            if (parts[0] === "drop" && parts[1]) { rejDrops.push(parts[1]); return ""; }
            return "";
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hRejBound.agy.spawn(id, o);
          return { ...p, kill: async () => {}, exited: boundRejExited };
        },
      });
      try {
        expect((await hRejBound.runTurn("rej-bound-1")).ok).toBe(true);
        const retiring = hRejBound.type.retire("owner/agent");
        await flush();
        rejectBoundExit(new Error("exit watch failed"));
        await retiring;
        await flush(10);
        const reopen = await hRejBound.runTurn("rej-bound-reopen");
        expect([reopen.ok, /profile folder/i.test((hRejBound.replies.at(-1) ?? "") + (reopen.error ?? "")), rejClears.length, rejDrops.length, hRejBound.agy.spawns.length]).toEqual([false, true, 0, 0, 1]);
      } finally { hRejBound.unload(); }

      localStorage.clear(); seedSignedIn();
      const rejUnboundDrops: string[] = [], newSeenRej = gate<void>();
      let rejectUnboundExit!: (err: Error) => void;
      const unboundRejExited = new Promise<number | null>((_r, rej) => { rejectUnboundExit = rej; });
      const hRejUnbound = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "setup-folder": async (i) => {
            const parts = (i ?? "").trimEnd().split("\n");
            if (parts[0] === "drop" && parts[1]) { rejUnboundDrops.push(parts[1]); return ""; }
            if (parts[0] === "children") return "absent\n";
            return "";
          },
        },
        agyOptions: {
          onFrame: (f: AnyRec) => (f.method === "session/new" ? (newSeenRej.resolve(), true) : false),
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hRejUnbound.agy.spawn(id, o);
          return { ...p, kill: async () => {}, exited: unboundRejExited };
        },
      });
      try {
        const d = hRejUnbound.makeDelivery("rej-unbound"), p = hRejUnbound.type.run(d.delivery);
        await newSeenRej.promise; await flush();
        const retiring = hRejUnbound.type.retire("owner/agent");
        await flush();
        rejectUnboundExit(new Error("exit watch failed"));
        await retiring;
        await p.then(() => undefined, () => undefined);
        await flush(10);
        expect(rejUnboundDrops).toHaveLength(0);
      } finally { hRejUnbound.unload(); }
    } finally { clock.restore(); }
  });

  it("surfaces non-zero exit code and logs line-by-line redacted stderr without leaking secrets", async () => {
    const warnSpy = vi.spyOn(console, "warn");
    try {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: onPrompt((_f, ctx) => {
            ctx.emitStderr(`${"older-line\n".repeat(12)}\x1b[31mfatal crash Bearer secret-jwt-123\x1b[0m\n${" ".repeat(4080)}\n`);
            ctx.emitStderr("split Bea");
            ctx.emitStderr("rer split-tok-999\n");
            ctx.emitStderr(`${"x".repeat(600)} Bearer mega-secret-999\n`);
            ctx.emitStderr("last-diagnostic-line\n");
            ctx.exit(137);
          }),
        },
      }, async (h) => {
        const r = await h.runTurn("crash-stderr-1"), out = h.replies.join("\n") + (r.error ?? "");
        expect([r.ok, /exited unexpectedly \(code 137\)/i.test(out), /last-diagnostic-line|secret-jwt-123|split-tok-999|mega-secret-999/.test(out)]).toEqual([false, true, false]);
        const logged = warnSpy.mock.calls.filter((w) => w[0] === "[antigravity] agy exited unexpectedly").at(-1)?.[1] as AnyRec | undefined;
        const text = logged?.stderr ?? "";
        expect([
          logged?.code,
          /fatal crash Bearer \[REDACTED\]/.test(text),
          /split Bearer \[REDACTED\]/.test(text),
          text.includes("[omitted long stderr line]"),
          /last-diagnostic-line/.test(text),
          /secret-jwt-123|split-tok-999|mega-secret-999|\x1b/.test(text),
          text.split("\n").length <= 10,
          text.length <= 2048,
        ]).toEqual([137, true, true, true, true, false, true, true]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: onPrompt((_f, ctx) => {
            ctx.emitStderr("Authorization: Custom scheme auth-scheme-tok\n");
            ctx.emitStderr("Set-Cookie: sid=set-cookie-secret; HttpOnly; Path=/\n");
            ctx.emitStderr("x-api-key: key-secret-999\n");
            ctx.emitStderr("tokens AIzaSyAbcdefghijklmnopqrstuvwxyz123456 ya29.a0AfH6SMBx1234567890 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig-tail\n");
            ctx.emitStderr("Cookie: sid=tail-cookie-secret; csrf=csrf-val-9");
            ctx.exit(2);
          }),
        },
      }, async (h) => {
        const r = await h.runTurn("crash-stderr-2");
        expect(r.ok).toBe(false);
        const logged = warnSpy.mock.calls.filter((w) => w[0] === "[antigravity] agy exited unexpectedly").at(-1)?.[1] as AnyRec | undefined;
        const text = logged?.stderr ?? "";
        expect([
          logged?.code,
          text.includes("Authorization: [REDACTED]"),
          text.includes("Set-Cookie: [REDACTED]"),
          text.includes("x-api-key: [REDACTED]"),
          text.includes("Cookie: [REDACTED]"),
          /auth-scheme-tok|set-cookie-secret|key-secret-999|AIzaSy|ya29\.|eyJhbGci|tail-cookie-secret|csrf-val-9/.test(text),
        ]).toEqual([2, true, true, true, true, false]);
      });
      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: onPrompt((_f, ctx) => {
            ctx.emitStderr('{"error":"Cookie: sid=cookie-canary"}\n');
            ctx.emitStderr('{"error":"Set-Cookie: sid=cookie-canary; HttpOnly"}\n');
            ctx.emitStderr('{"error":"HTTP 401\\nCookie: sid=cookie-canary"}\n');
            ctx.emitStderr('{"error":"{\\"Set-Cookie\\":\\"sid=cookie-canary\\"}"}\n');
            ctx.emitStderr(`${JSON.stringify({ error: JSON.stringify({ "Set-Cookie": 'sid="cookie-canary"; HttpOnly' }) })}\n`);
            ctx.exit(2);
          }),
        },
      }, async (h) => {
        const r = await h.runTurn("crash-stderr-quoted-cookies");
        expect(r.ok).toBe(false);
        const logged = warnSpy.mock.calls.filter((w) => w[0] === "[antigravity] agy exited unexpectedly").at(-1)?.[1] as AnyRec | undefined;
        const text = logged?.stderr ?? "";
        expect([logged?.code, text.includes("[REDACTED]"), text.includes("cookie-canary")]).toEqual([2, true, false]);
      });

      const runAcpStderr = async (chunks: readonly string[]) => {
        let exitReason: Error | undefined;
        let emitStderr: ((s: string) => void) | undefined;
        let finishExit!: (code: number) => void;
        const exited = new Promise<number>((resolve) => { finishExit = resolve; });
        const acp = createAcp(() => undefined, (err) => { exitReason = err; });
        await acp.start(async (_id, opts) => {
          emitStderr = opts?.onStderr;
          return {
            write: async (chunk: string) => {
              const msg = JSON.parse(chunk);
              if (msg.method === "initialize") opts?.onStdout?.(`${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 2 } })}\n`);
            },
            end: async () => undefined,
            kill: async () => undefined,
            exited,
          };
        }, "/tmp", { args: [], env: {} });
        for (const chunk of chunks) emitStderr!(chunk);
        finishExit(2);
        await flush(10);
        const logged = warnSpy.mock.calls.filter((w) => w[0] === "[antigravity] agy exited unexpectedly").at(-1)?.[1] as AnyRec | undefined;
        return { warnText: logged?.stderr ?? "", diagText: exitReason instanceof ProcessExited ? (exitReason.stderr ?? "") : "", isExit: exitReason instanceof ProcessExited };
      };
      const ml1 = await runAcpStderr([
        "Authorization: Bea",
        "rer\r\nml-bearer-canary\n",
        "Basic\nml-basic-canary\n",
        "SQLITE_FULL: database or disk is full\nSIGABRT: abort\ngoroutine 1\n",
      ]);
      expect([
        ml1.isExit,
        ml1.warnText.includes("Authorization: [REDACTED]\n[REDACTED]\nBasic\n[REDACTED]"),
        ml1.diagText.includes("Authorization: [REDACTED]\n[REDACTED]\nBasic\n[REDACTED]"),
        ml1.diagText.includes("SQLITE_FULL: database or disk is full\nSIGABRT: abort"),
        /ml-bearer-canary|ml-basic-canary/.test(ml1.warnText + "\n" + ml1.diagText),
      ]).toEqual([true, true, true, true, false]);
      const ml2 = await runAcpStderr([
        "Authorization:\nBearer\nml-chain-canary\n",
        `${"x".repeat(520)} Authorization: Bearer\nml-overflow-canary\n`,
        "Basic\nauthentication failed\n",
      ]);
      expect([
        ml2.isExit,
        ml2.warnText.includes("Authorization: [REDACTED]\nBearer\n[REDACTED]\n[omitted long stderr line]\n[REDACTED]\nBasic\nauthentication failed"),
        /ml-chain-canary|ml-overflow-canary/.test(ml2.warnText + "\n" + ml2.diagText),
      ]).toEqual([true, true, false]);
    } finally { warnSpy.mockRestore(); }
  });

  it("blocks steers during active child permission requests and recognizes Running ask_question?", async () => {
    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn();
      const childSid = "22222222-2222-4222-8222-000000000202";
      const holdPerm = gate<void>(), permSent = gate<void>();
      const hSteer = createBuzzHost(apply, {
        agyOptions: {
          hold: true,
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.id === 801) return true;
            if (f.method === "session/prompt" && hSteer.agy.promptFrames.length === 1) {
              const sid = f.params.sessionId;
              toolCall(ctx, sid, "sub1", "invoke_subagent", { status: "in_progress" });
              toolUpd(ctx, sid, "sub1", "in_progress", { rawOutput: { conversation_id: childSid } });
              ctx.emit({ id: 801, method: "session/request_permission", params: { sessionId: childSid, toolCall: { toolCallId: "child-perm" }, options: [{ optionId: "once", kind: "allow_once" }] } });
              permSent.resolve();
              return false;
            }
            if (f.method === "session/prompt" && JSON.stringify(f.params).includes("running-q")) {
              toolCall(ctx, f.params.sessionId, "q-run", "Running ask_question?", { status: "pending", rawInput: { questions: [{ question: "Proceed?", options: ["Go"] }] } });
              endTurn(ctx, f);
              return true;
            }
            return false;
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hSteer.agy.spawn(id, o);
          return { ...p, write: async (chunk: string) => { if (chunk.includes('"id":801')) await holdPerm.promise; return p.write(chunk); } };
        },
      });
      try {
        const d1 = hSteer.makeDelivery("child-perm-turn"), p1 = hSteer.type.run(d1.delivery);
        await permSent.promise; await flush(10);
        const d2 = hSteer.makeDelivery("no-steer-during-child-perm"), p2 = hSteer.type.run(d2.delivery);
        await flush(10);
        expect(hSteer.agy.promptFrames).toHaveLength(1);
        holdPerm.resolve(); await flush(10);
        toolUpd(hSteer.agy.spawns[0], hSteer.agy.promptFrames[0].params.sessionId, "sub1", "completed");
        await flush(10);
        hSteer.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(5_000);
        await p1;
        await hSteer.agy.waitForPrompt(2);
        expect(JSON.stringify(hSteer.agy.promptFrames[1].params)).not.toContain("new-message-arrived-while-you-were-working");
        hSteer.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(5_000);
        await p2;
        expect([(await d1.done()).ok, (await d2.done()).ok]).toEqual([true, true]);

        hSteer.agy.state.hold = false;
        expect((await hSteer.runTurn("running-q", { channelId: "c-qrun", root: "r-qrun" })).ok).toBe(true);
        expect(hSteer.replies.some((r) => /Proceed\?/.test(r))).toBe(true);
      } finally { hSteer.unload(); }
    } finally { clock.restore(); }
  });

  it("binds agentCredential + actAs before initialize on turns and cold /compact, fails closed on error, and keeps probes unbound", async () => {
    seedSignedIn();
    const order: string[] = [];
    await withHost(apply, {
      agyOptions: {
        onActAs: async () => { order.push("actAs"); },
        onFrame: (f: AnyRec) => { if (f.method === "initialize") order.push("initialize"); return false; },
      },
    }, async (h) => {
      expect((await h.runTurn("bound-turn")).ok).toBe(true);
      expect(order).toEqual(["actAs", "initialize"]);
      expect([h.agy.spawns[0].agentCredential, h.agy.spawns[0].boundAgents]).toEqual([
        true, [{ pubkey: "a".repeat(64), relay: "wss://buzz.example" }],
      ]);
      expect((await h.runTurn("/logout", { senderPubkey: "owner-pubkey" })).ok).toBe(true);
      const probe = h.agy.spawns.at(-1)!;
      expect([probe.agentCredential, probe.boundAgents]).toEqual([false, []]);
    });

    const sid = "11111111-1111-4111-8111-0000000000c1";
    const coldStore = createMemoryAgentStore({
      "com.squareup.antigravity.v1/auth": JSON.stringify({ method: "gemini-api-key", project: "", location: "" }),
      "com.squareup.antigravity.v1/signed-in": JSON.stringify({ method: "gemini-api-key", project: "", location: "" }),
      "com.squareup.antigravity.v1/models": JSON.stringify({ auth: { method: "gemini-api-key", project: "", location: "" }, defaultModel: "gemini-fast", models: [{ id: "gemini-fast", label: "Gemini Fast", efforts: [] }] }),
      "com.squareup.antigravity.v1/owner%2Fagent/session/chan-1/root-1": JSON.stringify({ id: sid, key: "chan-1/root-1", cwd: "/workspace", identity: JSON.stringify(["gemini-api-key", "", "", "~/.buzz"]), at: 100, defaults: {} }),
    });
    await withHost(apply, {
      agentStorage: coldStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/resume") return false;
          ctx.sessions.set(sid, { model: "gemini-fast" });
          ctx.emit({ id: f.id, result: { sessionId: sid, configOptions: [{ id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast" }] }] } });
          upd(ctx, sid, { sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }] });
          return true;
        },
      },
    }, async (h) => {
      const cfg = h.defaultConfig(), agent = { key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", name: "Clover", type: "com.squareup.antigravity/antigravity", config: cfg };
      h.emitDirectory({ status: "ready", running: [agent] });
      await h.type.sessionControls.run(agent, { channelId: "chan-1", root: "root-1" }, "compact");
      expect([h.agy.spawns.length, h.agy.spawns[0].agentCredential, h.agy.spawns[0].boundAgents]).toEqual([
        1, true, [{ pubkey: "a".repeat(64), relay: "wss://buzz.example" }],
      ]);
      expect((await h.runTurn("after-cold-compact")).ok).toBe(true);
      const afterCold = h.agy.spawns.at(-1)!;
      expect([afterCold.agentCredential, afterCold.boundAgents]).toEqual([true, [{ pubkey: "a".repeat(64), relay: "wss://buzz.example" }]]);
      const countBeforeWarmCompact = h.agy.spawns.length;
      await h.type.sessionControls.run(agent, { channelId: "chan-1", root: "root-1" }, "compact");
      expect((await h.runTurn("after-warm-compact")).ok).toBe(true);
      expect(h.agy.spawns).toHaveLength(countBeforeWarmCompact);
      await expect(h.type.sessionControls.run({ key: "owner/agent", config: cfg }, { channelId: "chan-1", root: "root-1" }, "compact")).rejects.toThrow(/bind the agent's Buzz credential/i);
      const resMissing = await h.runTurn("no-identity", { agent: { pubkey: "", relay: "" } });
      expect([resMissing.ok, /bind the agent's Buzz credential/i.test(resMissing.error ?? ""), h.agy.spawns.length]).toEqual([false, true, countBeforeWarmCompact]);
    });

    for (const agyOptions of [
      { onActAs: async () => { throw new Error("bind denied"); } },
      { omitActAs: true },
    ]) {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions }, async (h) => {
        const res = await h.runTurn("fail-closed");
        expect([res.ok, h.agy.frames.filter((f) => f.method === "initialize").length, h.agy.spawns[0].killed > 0]).toEqual([false, 0, true]);
      });
    }
  });

  it("rejects owner-relayed events with relayed-from tags for !folder, /skill & /logout", async () => {
    seedSignedIn();
    const tokens = JSON.stringify([
      { kind: "folder", id: "/repos/secret-app", label: "secret-app" },
      { kind: "skill", id: "/skills/deploy/SKILL.md", target: "a".repeat(64), label: "deploy" },
    ]);
    await withHost(apply, {
      repositoryFolders: async () => [{ path: "/repos/secret-app" }],
    }, async (h) => {
      await h.type.provider.check();
      expect((await h.runTurn("direct", { channelId: "c1", root: "r1", tags: [["buzz-tokens-v1", tokens]] })).ok).toBe(true);
      const directText = h.agy.promptFrames[0].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect([directText.includes("<referenced-folders>"), directText.includes("<referenced-skills>")]).toEqual([true, true]);

      expect((await h.runTurn("relayed", { channelId: "c2", root: "r2", tags: [["buzz-tokens-v1", tokens], ["relayed-from", "b".repeat(64)]] })).ok).toBe(true);
      const relayedText = h.agy.promptFrames[1].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect([relayedText.includes("<referenced-folders>"), relayedText.includes("<referenced-skills>")]).toEqual([false, false]);

      expect((await h.runTurn("relayed-malformed", { channelId: "c3", root: "r3", tags: [["buzz-tokens-v1", tokens], ["relayed-from"]] })).ok).toBe(true);
      const malformedText = h.agy.promptFrames[2].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect([malformedText.includes("<referenced-folders>"), malformedText.includes("<referenced-skills>")]).toEqual([false, false]);

      const r1 = await h.runTurn("/logout", { channelId: "c4", root: "r4", tags: [["relayed-from", "b".repeat(64)]] });
      const r2 = await h.runTurn("/logout", { channelId: "c4", root: "r5", tags: [["relayed-from"]] });
      expect([r1.ok, r2.ok, h.type.provider.snapshot().readiness]).toEqual([false, false, "ready"]);
      expect(h.replies.slice(-2).every((t) => /owner/i.test(t))).toBe(true);

      expect((await h.runTurn("/logout", { channelId: "c4", root: "r6" })).ok).toBe(true);
      expect(h.type.provider.snapshot().readiness).toBe("attention");
    });
  });

  it("honors delivery.route(), stops cleanly on undefined, falls back on route:<id> & inherits routed model on steer", async () => {
    seedSignedIn();
    await withHost(apply, {}, async (h) => {
      const routeCfg = { ...h.defaultConfig(), model: "route:auto" };
      expect(h.type.readModelSettings(routeCfg, { execution: "local", synced: { model: "route:auto" } }).model.resolved).toEqual({ value: "route:auto", source: "configured" });
      const listed = h.type.models({ config: routeCfg });
      expect(listed.models[0]).toMatchObject({ id: "agy:default", resolvedModel: "gemini-fast" });

      let routeCalls = 0;
      const r1 = await h.runTurn("routed-pick", { channelId: "c-rt1", root: "r1", config: routeCfg, route: async () => (++routeCalls, { model: "gemini-deep", effort: "max" }) });
      const sets = h.agy.frames.filter((f) => f.method === "session/set_config_option").map((f) => `${f.params.configId}=${f.params.value}`);
      expect([r1.ok, routeCalls, sets.includes("model=gemini-deep"), sets.includes("thought_level=max")]).toEqual([true, 1, true, true]);

      const spawnsBeforeStop = h.agy.spawns.length, repliesBeforeStop = h.replies.length;
      const rStop = await h.runTurn("route-stopped", { channelId: "c-rt2", root: "r1", config: routeCfg, route: async () => undefined });
      expect([rStop.ok, rStop.stopped, h.agy.spawns.length, h.replies.length]).toEqual([true, true, spawnsBeforeStop, repliesBeforeStop]);

      expect((await h.runTurn("route-disabled-fallback", { channelId: "c-rt3", root: "r1", config: routeCfg })).ok).toBe(true);
      expect((await h.runTurn("route-empty-fallback", { channelId: "c-rt4", root: "r1", config: routeCfg, route: async () => ({}) })).ok).toBe(true);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
      const routeCfg = { ...h.defaultConfig(), model: "route:auto" };
      let steerRouteCalls = 0;
      const d1 = h.makeDelivery("turn-routed", { config: routeCfg, route: async () => ({ model: "gemini-deep", effort: "max" }) });
      const p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      const d2 = h.makeDelivery("steer-routed", { config: routeCfg, route: async () => (++steerRouteCalls, { model: "gemini-fast" }) });
      const p2 = h.type.run(d2.delivery);
      await h.agy.waitForPrompt(2);
      expect([steerRouteCalls, JSON.stringify(h.agy.promptFrames[1].params).includes("new-message-arrived-while-you-were-working")]).toEqual([0, true]);

      const d3 = h.makeDelivery("override-no-steer", { config: routeCfg, model: "gemini-fast" });
      const p3 = h.type.run(d3.delivery);
      await flush(10);
      expect(h.agy.promptFrames).toHaveLength(2);
      h.agy.state.hold = false;
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await h.agy.waitForPrompt(3);
      await Promise.all([p1, p2, p3]);
      expect([(await d1.done()).ok, (await d2.done()).ok, (await d3.done()).ok]).toEqual([true, true, true]);
      expect(JSON.stringify(h.agy.promptFrames[2].params)).not.toContain("new-message-arrived-while-you-were-working");
    });
  });

  it("passes modelUnavailable through kit.reply for saved models only and suppresses overrides, routes & effort errors", async () => {
    const rootHex = "1".repeat(64), parentHex = "2".repeat(64), srcHex = "3".repeat(64), subHex = "4".repeat(64);
    seedSignedIn();
    await withHost(apply, {}, async (h) => {
      const rThread = await h.runTurn("saved-thread", {
        channelId: "chan-1", root: rootHex, eventId: parentHex,
        tags: [["e", rootHex, "", "root"], ["e", parentHex, "", "reply"]],
        config: { model: "gemini-retired" },
      });
      expect(rThread.ok).toBe(false);
      expect(h.replyOptions.at(-1)).toEqual({ notifyOwner: true, modelUnavailable: "gemini-retired" });

      const rTop = await h.runTurn("saved-top", { channelId: "chan-top", topLevel: true, config: { model: "gemini-retired" } });
      expect(rTop.ok).toBe(false);
      expect(h.replyOptions.at(-1)).toEqual({ notifyOwner: true, modelUnavailable: "gemini-retired" });

      const rOverride = await h.runTurn("override", { channelId: "chan-1", root: "r-ov", config: { model: "gemini-fast" }, model: "gemini-retired" });
      expect([rOverride.ok, h.replyOptions.at(-1)?.modelUnavailable]).toEqual([false, undefined]);
      const rRoute = await h.runTurn("routed", { channelId: "chan-1", root: "r-rt", config: { model: "route:auto" }, route: async () => ({ model: "gemini-retired" }) });
      expect([rRoute.ok, h.replyOptions.at(-1)?.modelUnavailable]).toEqual([false, undefined]);
      expect(h.published).toHaveLength(0);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      kitOverrides: { conversation: async () => ({ key: "chan-ch", channel: "chan-ch", where: "#ch", topLevel: false }) },
    }, async (h) => {
      const rChan = await h.runTurn("saved-channel", {
        channelId: "chan-ch", eventId: parentHex,
        tags: [["e", rootHex, "", "root"], ["e", parentHex, "", "reply"]],
        config: { model: "gemini-retired", scope: "channel" },
      });
      expect([rChan.ok, h.replyOptions.at(-1)]).toEqual([false, { notifyOwner: true, modelUnavailable: "gemini-retired" }]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      kitOverrides: { conversation: async () => ({ key: `chan-sub/${subHex}`, channel: "chan-sub", root: subHex, sourceRoot: srcHex, where: "#sub", topLevel: false }) },
    }, async (h) => {
      const rSub = await h.runTurn("saved-sub", { channelId: "chan-sub", root: subHex, config: { model: "gemini-retired" } });
      expect([rSub.ok, h.replyOptions.at(-1)]).toEqual([false, { notifyOwner: true, modelUnavailable: "gemini-retired" }]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, error: { code: -32603, message: "NOT_FOUND (code 404): models/gemini-fast was not found" } })),
      },
    }, async (h) => {
      const rDef = await h.runTurn("default-404", { channelId: "chan-def", root: rootHex, eventId: rootHex, config: { model: "" }, model: "agy:default" });
      expect([rDef.ok, h.replyOptions.at(-1)]).toEqual([false, { notifyOwner: true, modelUnavailable: "gemini-fast" }]);
    });

    localStorage.clear(); seedSignedIn();
    const nonRetiredErrors = [
      "UNAVAILABLE (code 503): The model gemini-fast is overloaded",
      "INVALID_ARGUMENT (code 400): Thinking budget is not supported for model gemini-fast",
      "NOT_FOUND (code 404): models/gemini-fast-v2 was not found",
      "NOT_FOUND (code 404): cachedContents/abc for model gemini-fast was not found",
      "NOT_FOUND (code 404): cached content was not found for model gemini-fast",
      "NOT_FOUND (code 404): cached content for model gemini-fast was not found",
    ];
    let errIdx = 0;
    await withHost(apply, {
      agyOptions: {
        onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, error: { code: -32603, message: nonRetiredErrors[errIdx++]! } })),
      },
    }, async (h) => {
      const results = [];
      for (let i = 0; i < nonRetiredErrors.length; i++) {
        results.push((await h.runTurn(`non-retired-${i}`, { channelId: `chan-nr-${i}`, root: rootHex, eventId: rootHex, config: { model: "gemini-fast" } })).ok);
      }
      expect([results, h.replies.length, h.replyOptions.some((o) => o?.modelUnavailable)]).toEqual([nonRetiredErrors.map(() => false), nonRetiredErrors.length, false]);
    });

    localStorage.clear(); seedSignedIn();
    const cached404 = (max: number) => outcomeRow("NOT_FOUND (code 404): cached content was not found for model gemini-fast", max, 17);
    const cachedLogs = ["431\nnosteps\n", cached404(3), cached404(3), cached404(5)];
    let cachedIdx = 0;
    await withHost(apply, { commandHandlers: { "session-log": async () => cachedLogs[Math.min(cachedIdx++, cachedLogs.length - 1)] } }, async (h) => {
      const rCached = await h.runTurn("cached-404-retry", { channelId: "chan-c404", root: rootHex, eventId: rootHex, config: { model: "gemini-fast" } });
      expect([rCached.ok, h.replyOptions.at(-1)?.modelUnavailable, h.replies.length, h.agy.promptFrames.length, h.agy.promptFrames[1]?.params.prompt[0].text]).toEqual([false, undefined, 1, 2, "continue"]);
    });

    localStorage.clear(); seedSignedIn();
    const steerHex = "6".repeat(64);
    let steerFailGate = gate<void>();
    await withHost(apply, {
      kitOverrides: {
        conversation: async (d: AnyRec) => ({ key: "chan-st", channel: "chan-st", root: d.place?.root, where: "#st", topLevel: false }),
      },
      agyOptions: {
        hold: true,
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/prompt" && JSON.stringify(f.params).includes("steer-404")) {
            void steerFailGate.promise.then(() => ctx.emit({ id: f.id, error: { code: -32603, message: "NOT_FOUND (code 404): models/gemini-fast was not found" } }));
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const d1 = h.makeDelivery("init-turn", { channelId: "chan-st", eventId: rootHex, config: { model: "gemini-fast", scope: "channel" } });
      const p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      const dSteer = h.makeDelivery("steer-404", {
        channelId: "chan-st", eventId: parentHex, place: { channel: "chan-st", root: steerHex },
        agent: { owner: "steer-owner" }, config: { model: "gemini-fast", scope: "channel" },
      });
      const pSteer = h.type.run(dSteer.delivery);
      await h.agy.waitForPrompt(2);
      steerFailGate.resolve();
      await Promise.all([p1, pSteer, d1.done(), dSteer.done()]);
      expect(h.replyOptions.at(-1)).toEqual({ notifyOwner: true, modelUnavailable: "gemini-fast" });

      steerFailGate = gate<void>();
      const d2 = h.makeDelivery("init-turn-2", { channelId: "chan-st", eventId: rootHex, config: { model: "gemini-fast", scope: "channel" } });
      const p2 = h.type.run(d2.delivery);
      await h.agy.waitForPrompt(3);
      const dRouteSteer = h.makeDelivery("steer-404", {
        channelId: "chan-st", eventId: parentHex, place: { channel: "chan-st", root: steerHex },
        config: { model: "route:auto", scope: "channel" },
      });
      const pRouteSteer = h.type.run(dRouteSteer.delivery);
      await h.agy.waitForPrompt(4);
      steerFailGate.resolve();
      await Promise.all([p2, pRouteSteer, d2.done(), dRouteSteer.done()]);
      expect(h.replyOptions.at(-1)?.modelUnavailable).toBeUndefined();
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/set_config_option" || f.params.configId !== "thought_level") return false;
          ctx.emit({ id: f.id, result: { configOptions: [
            { id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast" }] },
            { id: "thought_level", category: "thought_level", currentValue: "low", options: [{ value: "low", name: "Low" }, { value: "high", name: "High" }] },
          ] } });
          return true;
        },
      },
    }, async (h) => {
      const rEff = await h.runTurn("effort-rejected", { config: { model: "gemini-fast", effort: "high" } });
      expect([rEff.ok, h.replyOptions.at(-1)?.modelUnavailable, h.replies.length]).toEqual([false, undefined, 1]);
    });
  });

  it("aborts writeStream mid-frame and kills child process cleanly", async () => {
    seedSignedIn();
    const firstChunkHit = gate<void>(), releaseChunk = gate<void>();
    let paused = false;
    await withHost(apply, {
      agyOptions: {
        onWriteChunk: async (chunk: string) => {
          if (!paused && chunk.length > 200_000) {
            paused = true;
            firstChunkHit.resolve();
            await releaseChunk.promise;
          }
        },
      },
    }, async (h) => {
      const d = h.makeDelivery("x".repeat(300_000));
      const p = h.type.run(d.delivery);
      await firstChunkHit.promise;
      d.stop();
      releaseChunk.resolve();
      await p;
      const res = await d.done();
      expect([res.ok, res.stopped, h.agy.spawns[0].writeStreamCalls > 0, h.agy.spawns[0].killed > 0]).toEqual([true, true, true, true]);
    });
  });

  it("handles turnFolderFallback ephemeral isolation, steering disable & TurnFolderErrorCode propagation", async () => {
    seedSignedIn();
    const sessionKey = `com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-fb/root-fb`;
    let mode: "ordinary" | "ephemeral" | "no-folder" | "existing" | "assigned-err" | "workspace-err" | "target-err" | "startup-fail" = "ordinary";
    const mkErr = (code: string, message: string) => Object.assign(new Error(message), { code });
    await withHost(apply, {
      conversationFolder: (_m: string, place: AnyRec) => (place.channelId === "chan-fb" && mode !== "no-folder" ? "/repos/gone-wt" : undefined),
      resolveConversationFolder: async (_d: AnyRec, _c: AnyRec, opts: AnyRec) => {
        if (mode === "ordinary") return undefined;
        if (opts.assigned === undefined) return {};
        if (mode === "ephemeral" || mode === "startup-fail") return { folder: { cwd: "/workspace", fallback: true } };
        if (mode === "existing") return { folder: { cwd: "/repos/restored-wt", home: opts.workspace } };
        if (mode === "assigned-err") throw mkErr("assigned-folder-unavailable", "The assigned conversation folder could not be verified. Check it and retry.");
        if (mode === "workspace-err") throw mkErr("fallback-workspace-unavailable", "The agent workspace could not be verified. Check it and retry.");
        if (mode === "target-err") throw mkErr("folder-fallback-target-changed", "The message's agent conversation changed. Review it and send a new message.");
        return {};
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/prompt") {
            upd(ctx, f.params.sessionId, { sessionUpdate: "session_info_update", title: "Fallback Title" });
            endTurn(ctx, f);
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const orig = await h.runTurn("orig-turn", { channelId: "chan-fb", root: "root-fb", topLevel: true });
      expect(orig.ok).toBe(true);
      const savedBefore = h.store.get(sessionKey);
      const origSpawn = h.agy.spawns[0];
      expect(savedBefore).toBeTruthy();

      mode = "ephemeral";
      h.namedTitles.length = 0;
      const cmdsBefore = h.commands.length;
      const fb = await h.runTurn("recover-summary", { channelId: "chan-fb", root: "root-fb", topLevel: true });
      expect(fb.ok).toBe(true);
      await flush(10);
      const fbSpawn = h.agy.spawns[1];
      const fbCmds = h.commands.slice(cmdsBefore).filter((c: AnyRec) => c.id === "setup-folder");
      const ephId = fbCmds.find((c: AnyRec) => c.input?.startsWith("ephemeral\n"))?.input?.trim().split("\n")[1];
      const fbSid = h.agy.frames.filter((f) => f.method === "session/prompt").at(-1)?.params.sessionId;
      const boundFb = fbCmds.some((c: AnyRec) => c.input === `bind\n${fbSid}\n${ephId}\n`);
      const droppedFb = fbCmds.filter((c: AnyRec) => c.input === `drop\nsessions/${ephId}\n`);
      expect([
        h.store.get(sessionKey) === savedBefore,
        origSpawn.killed === 0 && origSpawn.ended === 0,
        fbSpawn.killed > 0 || fbSpawn.ended > 0,
        fbSpawn.cwd,
        h.namedTitles.length,
        h.agy.frames.filter((f) => f.method === "session/resume").length,
        Boolean(ephId && boundFb),
        droppedFb.length,
      ]).toEqual([true, true, true, "/workspace", 0, 0, true, 1]);

      mode = "existing";
      const ex = await h.runTurn("restored-wt", { channelId: "chan-fb", root: "root-fb" });
      expect(ex.ok).toBe(true);
      expect(h.agy.frames.filter((f) => f.method === "session/new").at(-1)?.params.cwd).toBe("/repos/restored-wt");

      mode = "no-folder";
      h.agy.state.hold = true;
      h.agy.state.onFrame = null;
      const d1 = h.makeDelivery("busy-turn", { channelId: "chan-fb", root: "root-nf" });
      const p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(4);
      const d2 = h.makeDelivery("fallback-no-steer", { channelId: "chan-fb", root: "root-nf" });
      const p2 = h.type.run(d2.delivery);
      await flush(10);
      expect(h.agy.promptFrames).toHaveLength(4);
      h.agy.state.hold = false;
      h.agy.spawns.at(-1)!.releaseNextPrompt({ stopReason: "end_turn" });
      await p1; await p2;
      expect([(await d1.done()).ok, (await d2.done()).ok, h.agy.promptFrames.length]).toEqual([true, true, 5]);

      for (const [m, expectedCode] of [
        ["assigned-err", "assigned-folder-unavailable"],
        ["workspace-err", "fallback-workspace-unavailable"],
        ["target-err", "folder-fallback-target-changed"],
      ] as const) {
        mode = m;
        const r = await h.runTurn(`err-${m}`, { channelId: "chan-fb", root: `r-${m}` });
        expect([r.ok, r.errorCode]).toEqual([false, expectedCode]);
      }

      mode = "startup-fail";
      h.agy.state.onFrame = (f: AnyRec, ctx: AnyRec) => {
        if (f.method === "session/new") {
          ctx.emit({ id: f.id, error: { code: -32603, message: "disk error at /Users/secret/path" } });
          return true;
        }
        return false;
      };
      const sf = await h.runTurn("startup-boom", { channelId: "chan-fb", root: "r-sf" });
      expect([sf.ok, sf.errorCode, sf.error?.includes("/Users/secret")]).toEqual([false, "fallback-session-unavailable", false]);
    });
  });

  it("resolves fallback provider errors via slot lookup and drops the exact ephemeral folder", async () => {
    seedSignedIn();
    const slots = new Map<string, string>(), ephFolders = new Set<string>(), dropped: string[] = [];
    let logCalls = 0;
    const hexInvalidGrant = encodeErrorStepPayload("invalid_grant: token expired");
    await withHost(apply, {
      conversationFolder: () => "/repos/gone-wt",
      resolveConversationFolder: async (_d: AnyRec, _c: AnyRec, opts: AnyRec) =>
        opts.assigned === undefined ? {} : { folder: { cwd: "/workspace", fallback: true } },
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          const lines = (i ?? "").trimEnd().split("\n");
          if (lines[0] === "ephemeral") { ephFolders.add(lines[1]!); return ""; }
          if (lines[0] === "bind") { slots.set(lines[1]!, lines[2]!); return ""; }
          if (lines[0] === "drop") {
            const target = lines[1]!;
            dropped.push(target);
            const id = target.replace(/^sessions\//, "");
            if (ephFolders.delete(id)) {
              for (const [k, v] of [...slots]) if (v === id) slots.delete(k);
            }
            return "";
          }
          return lines[0] === "children" ? "absent\n" : "";
        },
        "session-log": async (i?: string) => {
          const sid = (i ?? "").trim().split(" ")[0] ?? "";
          if (!slots.has(sid)) return "absent\n";
          return ++logCalls === 1
            ? "1:1\nnosteps\n"
            : `1:1\n${JSON.stringify([{ max: 1, type: 17, status: 4, payload: hexInvalidGrant, reached: 0 }])}\n`;
        },
      },
    }, async (h) => {
      const res = await h.runTurn("fallback-auth-err", { channelId: "chan-err", root: "root-err" });
      await flush(10);
      expect([res.ok, res.signedOut, h.replies.length, dropped.length, slots.size]).toEqual([false, true, 1, 1, 0]);
      expect(dropped[0]).toMatch(/^sessions\/[a-f0-9-]{36}$/);
    });
  });

  it("keeps fallback startup alive when a sibling turn finishes during initialize", async () => {
    seedSignedIn();
    const initBHit = gate<void>(), holdInit = gate<void>();
    let holdNextInit = false, spawnB!: AnyRec;
    await withHost(apply, {
      conversationFolder: (_m: string, place: AnyRec) => (place.channelId === "chan-b" ? "/repos/gone-wt" : undefined),
      resolveConversationFolder: async (_d: AnyRec, place: AnyRec, opts: AnyRec) =>
        place.channel !== "chan-b" ? undefined : (opts.assigned === undefined ? {} : { folder: { cwd: "/workspace", fallback: true } }),
      agyOptions: {
        hold: true,
        onFrame: async (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "initialize" && holdNextInit) {
            holdNextInit = false;
            spawnB = ctx.spawn;
            initBHit.resolve();
            await holdInit.promise;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      const a = h.makeDelivery("turn-a", { channelId: "chan-a", root: "root-a" });
      const pa = h.type.run(a.delivery);
      await h.agy.waitForPrompt(1);
      const spawnA = h.agy.spawns.at(-1)!;

      holdNextInit = true;
      const b = h.makeDelivery("turn-b-fallback", { channelId: "chan-b", root: "root-b" });
      const pb = h.type.run(b.delivery);
      await initBHit.promise;

      spawnA.releaseNextPrompt({ stopReason: "end_turn" });
      await pa;
      expect((await a.done()).ok).toBe(true);
      await flush(10);
      expect([spawnB.killed, spawnB.ended]).toEqual([0, 0]);

      holdInit.resolve();
      await h.agy.waitForPrompt(2);
      await flush(4);
      spawnB.releaseNextPrompt({ stopReason: "end_turn" });
      await pb;
      expect((await b.done()).ok).toBe(true);
      await flush(10);
      const dataDirB = spawnB.args[spawnB.args.indexOf("--app-data-dir") + 1];
      expect(dataDirB).toMatch(/^sessions\/[a-f0-9-]{36}$/);
      expect(h.commands.filter((c: AnyRec) => c.id === "setup-folder" && c.input === `drop\n${dataDirB}\n`)).toHaveLength(1);
    });
  });

  it("drops the unloading fallback turn's own ephemeral directory once on dispose", async () => {
    seedSignedIn();
    await withHost(apply, {
      conversationFolder: () => "/repos/gone-wt",
      resolveConversationFolder: async (_d: AnyRec, _c: AnyRec, opts: AnyRec) =>
        opts.assigned === undefined ? {} : { folder: { cwd: "/workspace", fallback: true } },
      agyOptions: { hold: true },
    }, async (h) => {
      await h.type.provider.check();
      const u = h.makeDelivery("turn-unload-fallback", { channelId: "chan-u", root: "root-u" });
      void h.type.run(u.delivery);
      await h.agy.waitForPrompt(1);
      const spawnU = h.agy.spawns.at(-1)!;
      const dataDirU = spawnU.args[spawnU.args.indexOf("--app-data-dir") + 1];
      expect(dataDirU).toMatch(/^sessions\/[a-f0-9-]{36}$/);
      const cmdsBeforeUnload = h.commands.length;
      h.unload();
      await flush(20);
      const newDrops = h.commands.slice(cmdsBeforeUnload).filter((c: AnyRec) => c.id === "setup-folder" && c.input === `drop\n${dataDirU}\n`);
      expect([spawnU.killed > 0 || spawnU.ended > 0, newDrops.length, h.store?.get("com.squareup.antigravity.v1/ephemeral-folders")]).toEqual([true, 1, null]);
    });
  });

  it("preserves live fallback folders across concurrent revisions and recovers failed drops on re-enable", async () => {
    seedSignedIn();
    const sharedStore = createMemoryAgentStore();
    const key = "com.squareup.antigravity.v1/ephemeral-folders";
    let disabled = false, dataDir = "";

    await withHost(apply, {
      agentStorage: sharedStore,
      conversationFolder: () => "/repos/gone-wt",
      resolveConversationFolder: async (_d: AnyRec, _c: AnyRec, opts: AnyRec) =>
        opts.assigned === undefined ? {} : { folder: { cwd: "/workspace", fallback: true } },
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (disabled) throw new Error("Plugin is disabled");
          return i?.startsWith("children\n") ? "absent\n" : "";
        },
      },
      agyOptions: { hold: true },
    }, async (h) => {
      await h.type.provider.check();
      const u = h.makeDelivery("turn-disable-fallback", { channelId: "chan-dis", root: "root-dis" });
      void h.type.run(u.delivery);
      await h.agy.waitForPrompt(1);
      const spawnU = h.agy.spawns.at(-1)!;
      dataDir = spawnU.args[spawnU.args.indexOf("--app-data-dir") + 1];
      expect(dataDir).toMatch(/^sessions\/[a-f0-9-]{36}$/);
      expect(sharedStore.get(key)).toBeNull();

      const nextRevCmds: string[] = [];
      await withHost(apply, {
        agentStorage: sharedStore,
        commandHandlers: { "setup-folder": async (i?: string) => (nextRevCmds.push(i ?? ""), "") },
      }, async () => {
        await flush(20);
        expect(nextRevCmds).toEqual(["sweep\n"]);
      });

      disabled = true;
      h.unload();
      await flush(20);
      expect([spawnU.killed > 0 || spawnU.ended > 0, JSON.parse(sharedStore.get(key) ?? "[]")]).toEqual([true, [dataDir]]);
    });

    await withHost(apply, {
      agentStorage: sharedStore,
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i === `drop\n${dataDir}\n`) throw new Error("transient drop failure");
          return "";
        },
      },
    }, async () => {
      await flush(20);
      expect(JSON.parse(sharedStore.get(key) ?? "[]")).toEqual([dataDir]);
    });

    const recovered: string[] = [];
    await withHost(apply, {
      agentStorage: sharedStore,
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          recovered.push(i ?? "");
          return "";
        },
      },
    }, async () => {
      await flush(20);
      expect(recovered).toEqual([`drop\n${dataDir}\n`, "sweep\n"]);
      expect(sharedStore.get(key)).toBeNull();
    });
  });

  it("cooperates with host onProcessLimit to evict oldest quiet idle process without touching working turns", async () => {
    seedSignedIn();
    await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
      expect(h.processLimitHandlers).toHaveLength(1);
      const askRoom = () => h.processLimitHandlers[0]!();
      expect(await askRoom()).toBe(false);

      const d1 = h.makeDelivery("busy-1", { channelId: "c1", root: "r1" });
      const p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      expect(await askRoom()).toBe(false);
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await p1; expect((await d1.done()).ok).toBe(true);

      const d2 = h.makeDelivery("busy-2", { channelId: "c2", root: "r2" });
      const p2 = h.type.run(d2.delivery);
      await h.agy.waitForPrompt(2);
      expect(await askRoom()).toBe(true);
      expect([h.agy.spawns[0].killed > 0 || h.agy.spawns[0].ended > 0, h.agy.spawns[1].killed, h.agy.spawns[1].ended]).toEqual([true, 0, 0]);
      expect(await askRoom()).toBe(false);

      h.agy.spawns[1].releaseNextPrompt({ stopReason: "end_turn" });
      await p2; expect((await d2.done()).ok).toBe(true);
      expect(await askRoom()).toBe(true);
      expect(await askRoom()).toBe(false);
      h.unload();
      expect(h.processLimitHandlers).toHaveLength(0);
    });
  });

  it("requires post-steer USER_INPUT before unsettled/silence retirement and excludes MCP calls from command holds", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    const stepRow = (max: number, input: number) =>
      `431\n${JSON.stringify([{ max, type: 15, status: 3, payload: null, reached: 1, input }])}\n`;
    const doneLine = (step: number, content: string) =>
      `${JSON.stringify({ step_index: step, type: "PLANNER_RESPONSE", status: "DONE", content })}\n`;
    try {
      for (const spec of [
        {
          labels: ["fast-steer-base", "fast-steer-first"],
          baselines: ["431\nnosteps\n", "431\nnosteps\n"],
          first: { step: 1, input: 1 },
          second: { step: 3, input: 2 },
        },
        {
          labels: ["steer-base", "steer-followup"],
          baselines: ["431\nnosteps\n", stepRow(2, 1)],
          first: { step: 5, input: 0 },
          second: { step: 5, input: 1 },
        },
        {
          labels: ["ov-base", "ov-steer-1", "ov-steer-2"],
          baselines: ["431\nnosteps\n", stepRow(2, 1), stepRow(2, 1)],
          first: { step: 4, input: 1 },
          second: { step: 6, input: 2 },
        },
        {
          labels: ["lock-empty-base", "lock-empty-steer"],
          baselines: [null, "431\nnosteps\n"],
          first: { step: 1, input: 1 },
          second: { step: 3, input: 2 },
        },
        {
          labels: ["lock-mid-base", "lock-mid-steer-1", "lock-mid-steer-2"],
          baselines: ["431\nnosteps\n", null, stepRow(2, 1)],
          first: { step: 4, input: 1 },
          second: { step: 6, input: 2 },
        },
      ]) {
        localStorage.clear(); seedSignedIn();
        let readIdx = 0, probeRow: { step: number; input: number } | undefined;
        let tr = "";
        await withHost(apply, {
          profilePath: prof,
          commandHandlers: {
            "session-log": async () => (
              probeRow === undefined
                ? spec.baselines[Math.min(readIdx++, spec.baselines.length - 1)]
                : stepRow(probeRow.step, probeRow.input)
            ),
            "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(tr).length}\n${tr}`),
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const runs: { d: ReturnType<typeof h.makeDelivery>; p: Promise<void> }[] = [];
          for (let i = 0; i < spec.labels.length; i++) {
            const d = h.makeDelivery(spec.labels[i]), p = h.type.run(d.delivery);
            await h.agy.waitForPrompt(i + 1); await flush();
            runs.push({ d, p });
          }
          const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
          let settled = false; const done0 = runs[0].d.done().then((r) => (settled = true, r));
          probeRow = spec.first;
          tr = doneLine(spec.first.step, "early reply");
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "early reply" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(10_000);
          expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);
          probeRow = spec.second;
          tr += doneLine(spec.second.step, "final reply");
          await clock.advance(10_000);
          await Promise.all(runs.map((r) => r.p));
          const outcomes = [await done0, ...(await Promise.all(runs.slice(1).map((r) => r.d.done())))];
          expect([outcomes.map((r) => r.ok), sp.ended + sp.killed > 0]).toEqual([spec.labels.map(() => true), true]);
        });
      }

      localStorage.clear(); seedSignedIn();
      let uncertRead = 0, uncertStep = 0;
      const uncertTr = doneLine(3, "uncertain reply");
      await withHost((ctx) => apply({ ...ctx, agents: { ...ctx.agents, supportsGuardedWake: true, wake: async () => ({ status: "delivered" }) } } as unknown as Parameters<typeof apply>[0]), {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (
            uncertStep > 0 ? stepRow(uncertStep, 1)
              : ++uncertRead === 1 ? null : stepRow(1, 1)
          ),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(uncertTr).length}\n${uncertTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("lock-nonempty-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("lock-nonempty-steer"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        let settled = false; const done1 = d1.done().then((r) => (settled = true, r));
        uncertStep = 3;
        toolCall(sp, sid, "cmd-uncert", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "uncertain reply" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        expect([settled, sp.ended + sp.killed]).toEqual([false, 0]);
        toolUpd(sp, sid, "cmd-uncert", "completed");
        await clock.advance(16 * 60_000);
        await Promise.all([p1, p2]);
        const r1 = await done1, r2 = await d2.done();
        expect([r1.ok, r2.ok, /quiet for 15 minutes/i.test(h.replies.join("\n") + (r1.error ?? ""))]).toEqual([false, false, true]);
      });

      localStorage.clear(); seedSignedIn();
      let ovSilStep = 0, ovSilInputs = 0;
      const ovSilTr = doneLine(4, "steer 1");
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (ovSilStep === 0 ? "431\nnosteps\n" : stepRow(ovSilStep, ovSilInputs)),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(ovSilTr).length}\n${ovSilTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("ov-sil-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        ovSilStep = 2; ovSilInputs = 1;
        const d2 = h.makeDelivery("ov-sil-1"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const d3 = h.makeDelivery("ov-sil-2"), p3 = h.type.run(d3.delivery);
        await h.agy.waitForPrompt(3); await flush();
        ovSilStep = 4; ovSilInputs = 1;
        await clock.advance(16 * 60_000);
        await Promise.all([p1, p2, p3]);
        const r1 = await d1.done(), r2 = await d2.done(), r3 = await d3.done();
        expect([r1.ok, r2.ok, r3.ok, /quiet for 15 minutes/i.test(h.replies.join("\n") + (r1.error ?? ""))]).toEqual([false, false, false, true]);
      });

      localStorage.clear(); seedSignedIn();
      let silenceStep = 0;
      const steerTr = doneLine(5, "steered reply");
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (silenceStep === 0 ? "431\nnosteps\n" : stepRow(silenceStep, 0)),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(steerTr).length}\n${steerTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("steer-silence-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("steer-silence-next"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        silenceStep = 5;
        await clock.advance(16 * 60_000);
        await Promise.all([p1, p2]);
        const r1 = await d1.done(), r2 = await d2.done();
        expect([r1.ok, r2.ok, /quiet for 15 minutes/i.test(h.replies.join("\n") + (r1.error ?? ""))]).toEqual([false, false, true]);
      });

      localStorage.clear(); seedSignedIn();
      let rollbackStep = 0;
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (rollbackStep === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: rollbackStep, type: 15, status: 3, payload: null, reached: 1, input: 0 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(steerTr).length}\n${steerTr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        const d1 = h.makeDelivery("rollback-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("rollback-blocked-steer"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const blocked = sp.heldPrompts.splice(1, 1)[0];
        sp.emit({ id: blocked.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } });
        await flush();
        rollbackStep = 5;
        upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "base done" } });
        upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        await clock.advance(10_000);
        await p1;
        expect((await d1.done()).ok).toBe(true);
        await h.agy.waitForPrompt(3);
        const sp2 = h.agy.spawns.at(-1)!;
        sp2.releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1 } });
        await clock.advance(5_000);
        await p2;
        expect((await d2.done()).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: onPrompt((f, ctx) => {
            const sid = f.params.sessionId;
            toolCall(ctx, sid, "mcp-meta", "run_remote", { kind: "execute", status: "in_progress", _meta: { is_mcp_tool_call: true } });
            toolCall(ctx, sid, "mcp-raw", "linear_create", { kind: "execute", status: "in_progress", rawInput: { ServerName: "linear", ToolName: "create_issue" } });
            endTurn(ctx, f);
          }),
        },
      }, async (h) => {
        const d = h.makeDelivery("mcp-no-hold"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1);
        await clock.advance(5_000);
        await p;
        expect((await d.done()).ok).toBe(true);
      });
    } finally { clock.restore(); }
  });

  it("strips undeclared toolSummary in tool_call, merges learned models, distinguishes paths from slash commands, and gates inline audio to gemini models", async () => {
    seedSignedIn();
    const forwarded: Record<string, AnyRec> = {};
    const ready = gate<void>();
    await withHost(apply, {
      mcpTools: defaultUpstreamTools([
        { name: "custom_with_summary", description: "Has toolSummary", inputSchema: { type: "object", properties: { q: { type: "string" }, toolSummary: { type: "string" } } } },
      ]),
      failTools: new Map([
        ["canvas_get", (p: AnyRec) => { forwarded.canvas_get = p.arguments; return { result: { content: [{ type: "text", text: "ok" }] } }; }],
        ["custom_with_summary", (p: AnyRec) => { forwarded.custom_with_summary = p.arguments; return { result: { content: [{ type: "text", text: "ok" }] } }; }],
      ]),
      agyOptions: { hold: true, onFrame: (f: AnyRec) => (f.method === "session/prompt" && ready.resolve(), false) },
    }, async (h) => {
      const d = h.makeDelivery("tool-summary"), p = h.type.run(d.delivery);
      await ready.promise;
      const url = h.mcp.latestUrl();
      await h.mcp.rpc(url, "tools/call", { name: "tool_call", arguments: { name: "canvas_get", arguments: { channel: "c1", toolSummary: "Read canvas" } } });
      await h.mcp.rpc(url, "tools/call", { name: "tool_call", arguments: { name: "custom_with_summary", arguments: { q: "x", toolSummary: "Keep summary" } } });
      expect(forwarded.canvas_get).toEqual({ channel: "c1" });
      expect(forwarded.custom_with_summary).toEqual({ q: "x", toolSummary: "Keep summary" });
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await p; await d.done();
    });

    localStorage.clear(); seedSignedIn();
    const partialModels = [
      { id: "gemini-fast", label: "Gemini Fast v2", efforts: [{ id: "low", label: "Low" }, { id: "high", label: "High" }, { id: "max", label: "Max" }] },
      { id: "gemini-ultra", label: "Gemini Ultra", efforts: [{ id: "high", label: "High" }] },
    ];
    await withHost(apply, { agyOptions: { models: partialModels } }, async (h) => {
      expect((await h.runTurn("merge-models")).ok).toBe(true);
      const learned = JSON.parse(h.store!.get(MODELS_KEY) ?? "{}").models as AnyRec[];
      expect(learned.map((m) => [m.id, m.label]).sort((a, b) => a[0].localeCompare(b[0]))).toEqual([
        ["gemini-fast", "Gemini Fast v2"],
        ["gemini-ultra", "Gemini Ultra"],
      ]);
      expect(learned.find((m) => m.id === "gemini-fast")?.efforts?.map((e: AnyRec) => e.id)).toEqual(["low", "high", "max"]);

      const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
      upd(sp, sid, { sessionUpdate: "config_option_update", configOptions: [{ id: "model", category: "model", currentValue: "", options: [] }] });
      await flush(10);
      expect(JSON.parse(h.store!.get(MODELS_KEY) ?? "{}").models.map((m: AnyRec) => m.id).sort()).toEqual(["gemini-fast", "gemini-ultra"]);

      upd(sp, sid, {
        sessionUpdate: "config_option_update",
        configOptions: [{ id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast v3" }, { value: "gemini-ultra", name: "Gemini Ultra" }] }],
      });
      await flush(10);
      const degraded = JSON.parse(h.store!.get(MODELS_KEY) ?? "{}").models as AnyRec[];
      expect([
        degraded.find((m) => m.id === "gemini-fast")?.label,
        degraded.find((m) => m.id === "gemini-fast")?.efforts?.map((e: AnyRec) => e.id),
      ]).toEqual(["Gemini Fast v3", ["low", "high", "max"]]);

      h.agy.state.models = [{ id: "gemini-fast", label: "Gemini Fast Only", efforts: [{ id: "low", label: "Low" }] }];
      const acc = new Account({
        spawn: h.agy.spawn,
        profile: async () => "/home/tester/.local/state/buzz-antigravity\n",
        shellKey: async () => "fake-key",
        setupFolder: async (i?: string) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-refresh\n" : ""),
      }, createStore(h.store!, localStorage), false);
      const refreshed = new Promise<ReturnType<Account["snapshot"]>>((res) => {
        let sawBusy = false;
        const unsub = acc.subscribe(() => {
          const s = acc.snapshot();
          if (s.phase === "verifying") { sawBusy = true; return; }
          if (sawBusy) { unsub(); res(s); }
        });
      });
      acc.refresh();
      const snap = await refreshed;
      acc.dispose();
      expect([snap.phase, snap.offered.models.map((m) => m.id)]).toEqual(["signed-in", ["gemini-fast"]]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, { agyOptions: { supportsSystemPromptAppend: false } }, async (h) => {
      expect((await h.runTurn("/Users/alex/project/app.ts")).ok).toBe(true);
      const promptText = h.agy.promptFrames[0].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect(promptText).toContain("Buzz base instructions");
    });

    for (const [text, expectedOk] of [["/Users/alex/project/app.ts", false], ["/help", true]] as const) {
      localStorage.clear(); seedSignedIn();
      let lc = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++lc === 1 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: 0, type: 14, status: null, payload: null, reached: 0 }])}\n`),
        },
        agyOptions: { thought: "", answer: "", usage: {} },
      }, async (h) => {
        expect((await h.runTurn(text)).ok).toBe(expectedOk);
      });
    }

    localStorage.clear(); seedSignedIn();
    const wav = enc("RIFF\x24\x00\x00\x00WAVEfmt ");
    const cdn = "https://cdn.example/";
    const im = (n: string) => ["imeta", `url ${cdn}${n}`, "m audio/wav", `size ${wav.length}`, `filename ${n}`];
    const media = new Map<string, AnyRec>([
      [`${cdn}clip1.wav`, { path: "/tmp/clip1.wav", size: wav.length, type: "audio/wav" }],
      [`${cdn}clip2.wav`, { path: "/tmp/clip2.wav", size: wav.length, type: "audio/wav" }],
    ]);
    await withHost(apply, {
      files: { "/tmp/clip1.wav": wav, "/tmp/clip2.wav": wav },
      agyOptions: {
        hold: true,
        models: [
          { id: "gemini-fast", label: "Gemini Fast", efforts: [] },
          { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", efforts: [] },
        ],
      },
    }, async (h) => {
      const d1 = h.makeDelivery("non-gemini-audio", { channelId: "c-claude", root: "r1", config: { model: "claude-sonnet-4-5" }, media, tags: [im("clip1.wav")] });
      const p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1); await flush();
      const dSteer = h.makeDelivery("non-gemini-steer-audio", { channelId: "c-claude", root: "r1", config: { model: "claude-sonnet-4-5" }, media, tags: [im("clip2.wav")] });
      const pSteer = h.type.run(dSteer.delivery);
      await h.agy.waitForPrompt(2); await flush();
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([p1, pSteer]);
      const pClaude1: AnyRec[] = h.agy.promptFrames[0].params.prompt;
      const pClaude2: AnyRec[] = h.agy.promptFrames[1].params.prompt;
      expect([
        pClaude1.filter((b) => b.type === "audio").length,
        pClaude1.filter((b) => b.type === "text").map((b) => b.text).join("\n").includes("/tmp/clip1.wav"),
        pClaude2.filter((b) => b.type === "audio").length,
        pClaude2.filter((b) => b.type === "text").map((b) => b.text).join("\n").includes("/tmp/clip2.wav"),
      ]).toEqual([0, true, 0, true]);

      h.agy.state.hold = false;
      const rGem = await h.runTurn("gemini-audio", { channelId: "c-gem", root: "r2", config: { model: "gemini-fast" }, media, tags: [im("clip1.wav")] });
      const pGem: AnyRec[] = h.agy.promptFrames[2].params.prompt;
      expect([rGem.ok, pGem.filter((b) => b.type === "audio").map((b) => b.mimeType)]).toEqual([true, ["audio/wav"]]);
    });

    const audioStore = createMemoryAgentStore();
    localStorage.clear(); seedSignedIn();
    await withHost(apply, { agentStorage: audioStore }, async (h) => {
      expect((await h.runTurn("seed-default-audio", { channelId: "c-def", root: "r1" })).ok).toBe(true);
    });
    seedSignedIn();
    await withHost(apply, {
      agentStorage: audioStore,
      files: { "/tmp/clip1.wav": wav },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") { ctx.emit({ id: f.id, result: { sessionId: f.params.sessionId, configOptions: [] } }); return true; }
          return false;
        },
      },
    }, async (h) => {
      const rDef = await h.runTurn("resumed-default-audio", { channelId: "c-def", root: "r1", config: { model: "" }, media, tags: [im("clip1.wav")] });
      const pDef: AnyRec[] = h.agy.promptFrames[0].params.prompt;
      expect([rDef.ok, pDef.filter((b) => b.type === "audio").map((b) => b.mimeType)]).toEqual([true, ["audio/wav"]]);
    });
  });

  it("classifies disk-full exit-2 stderr and ACP -32603 MCP init failure without wiping saved sessions", async () => {
    const sharedStore = createMemoryAgentStore();
    const sessionKey = `com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`;
    seedSignedIn();
    await withHost(apply, { agentStorage: sharedStore }, async (h) => {
      expect((await h.runTurn("seed-session")).ok).toBe(true);
    });
    const savedId = JSON.parse(sharedStore.get(sessionKey) ?? "{}").id;
    expect(typeof savedId).toBe("string");

    seedSignedIn();
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") {
            ctx.emitStderr(`fatal error: sqlite write failed: no space left on device\nSIGABRT: abort\n${"goroutine 1 [running]:\n".repeat(15)}`);
            ctx.exit(2);
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("disk-full-resume"), out = h.replies.join("\n") + (r.error ?? "");
      expect([
        r.ok,
        /disk or database is full/i.test(out),
        h.agy.frames.filter((f) => f.method === "session/new").length,
        JSON.parse(sharedStore.get(sessionKey) ?? "{}").id,
      ]).toEqual([false, true, 0, savedId]);
    });

    seedSignedIn();
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") {
            ctx.emitStderr("file watcher started\nSQLITE_FULL: database or disk is full\nSIGABRT: abort\n");
            ctx.exit(2);
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("disk-full-multiline-resume"), out = h.replies.join("\n") + (r.error ?? "");
      expect([
        r.ok,
        /disk or database is full/i.test(out),
        h.agy.frames.filter((f) => f.method === "session/new").length,
        JSON.parse(sharedStore.get(sessionKey) ?? "{}").id,
      ]).toEqual([false, true, 0, savedId]);
    });

    for (const [label, detail, re] of [
      ["compact-disk-full", "Failed to read session: SQLITE_FULL: database or disk is full", /disk or database is full/i],
      ["compact-mcp-init", "Failed to read session: MCP buzz initialize failed: exec /secret/bin: ENOENT", /mcp_config\.json/i],
    ] as const) {
      seedSignedIn();
      await withHost(apply, {
        agentStorage: sharedStore,
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/resume") {
              ctx.emit({ id: f.id, error: { code: -32603, message: detail } });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        h.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: h.defaultConfig() }] });
        const err = await h.type.sessionControls.run(
          { key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: h.defaultConfig() },
          { channelId: "chan-1", root: "root-1" },
          "compact",
        ).then(() => "", (e: unknown) => e instanceof Error ? e.message : String(e));
        expect([label, re.test(err), JSON.parse(sharedStore.get(sessionKey) ?? "{}").id]).toEqual([label, true, savedId]);
      });
    }

    seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: onPrompt((_f, ctx) => {
          ctx.emitStderr("ENOSPC: System limit for number of file watchers reached (inotify)\n");
          ctx.exit(2);
        }),
      },
    }, async (h) => {
      const r = await h.runTurn("inotify-exit-2"), out = h.replies.join("\n") + (r.error ?? "");
      expect([r.ok, /exited unexpectedly \(code 2\)/i.test(out), /disk or database is full/i.test(out)]).toEqual([false, true, false]);
    });

    seedSignedIn();
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") {
            ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { details: "MCP linear initialize failed: exec /secret/bin/linear --token=leak: ENOENT" } } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("mcp-init-resume"), out = h.replies.join("\n") + (r.error ?? "");
      expect([
        r.ok,
        /mcp_config\.json/i.test(out),
        /\/secret\/bin\/linear|leak/.test(out),
        h.agy.frames.filter((f) => f.method === "session/new").length,
        JSON.parse(sharedStore.get(sessionKey) ?? "{}").id,
      ]).toEqual([false, true, false, 0, savedId]);
    });

    seedSignedIn();
    let promptErrOnce = true;
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/prompt" && promptErrOnce) {
            promptErrOnce = false;
            ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { details: "MCP linear initialize failed: exec /secret/bin/linear" } } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r1 = await h.runTurn("mcp-init-prompt"), out = h.replies.join("\n") + (r1.error ?? "");
      expect([r1.ok, /mcp_config\.json/i.test(out), /\/secret\/bin\/linear/.test(out)]).toEqual([false, true, false]);
      expect([(await h.runTurn("mcp-init-recovered")).ok, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([true, 1]);

      h.agy.state.onFrame = (f: AnyRec, ctx: AnyRec) => {
        if (f.method === "session/new") {
          ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { details: "MCP linear initialize failed: exec /secret/bin/linear" } } });
          return true;
        }
        return false;
      };
      const acc = new Account({
        spawn: h.agy.spawn,
        profile: async () => "/home/tester/.local/state/buzz-antigravity\n",
        shellKey: async () => "fake-key",
        setupFolder: async (i?: string) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-mcp\n" : ""),
      }, createStore(h.store!, localStorage), false);
      const failedSnap = new Promise<ReturnType<Account["snapshot"]>>((res) => {
        let sawBusy = false;
        const unsub = acc.subscribe(() => {
          const s = acc.snapshot();
          if (s.phase === "verifying") { sawBusy = true; return; }
          if (sawBusy) { unsub(); res(s); }
        });
      });
      acc.refresh();
      const snap = await failedSnap;
      acc.dispose();
      expect([snap.phase, /mcp_config\.json/i.test(snap.error ?? ""), /\/secret\/bin\/linear/.test(snap.error ?? "")]).toEqual(["failed", true, false]);
    });
  });

  it("evicts truly quiet slots before hold-expired command slots and keeps retiring hold-expired slots until PIN_MAX_MS", async () => {
    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, { supportsGuardedWake: true, agyOptions: { hold: true } }, async (h) => {
        const dCmd = h.makeDelivery("older-cmd", { channelId: "c-cmd", root: "r1" }), pCmd = h.type.run(dCmd.delivery);
        await h.agy.waitForPrompt(1);
        const sidCmd = h.agy.promptFrames[0].params.sessionId, spCmd = h.agy.spawns[0];
        toolCall(spCmd, sidCmd, "cmd-1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        spCmd.releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(31 * 60_000);
        await pCmd;
        expect((await dCmd.done()).ok).toBe(true);

        const dQuiet = h.makeDelivery("newer-quiet", { channelId: "c-quiet", root: "r2" }), pQuiet = h.type.run(dQuiet.delivery);
        await h.agy.waitForPrompt(2);
        const spQuiet = h.agy.spawns[1];
        spQuiet.releaseNextPrompt({ stopReason: "end_turn" });
        await clock.advance(5_000);
        await pQuiet;
        expect((await dQuiet.done()).ok).toBe(true);

        expect(await h.processLimitHandlers[0]!()).toBe(true);
        expect([spQuiet.killed + spQuiet.ended > 0, spCmd.killed + spCmd.ended]).toEqual([true, 0]);
        expect(await h.processLimitHandlers[0]!()).toBe(true);
        expect(spCmd.killed + spCmd.ended).toBeGreaterThan(0);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { supportsGuardedWake: true, agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("retiring-cmd", { channelId: "c-ret", root: "r1" }), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const sid = h.agy.promptFrames[0].params.sessionId, sp = h.agy.spawns[0];
        const dSteer = h.makeDelivery("blocked-steer", { channelId: "c-ret", root: "r1" }), pSteer = h.type.run(dSteer.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const blocked = sp.heldPrompts.splice(1, 1)[0];
        sp.emit({ id: blocked.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } });
        await flush();
        dSteer.delivery.current = () => false;
        toolCall(sp, sid, "ret-cmd", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "cat" } });
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await flush(20);
        await clock.advance(31 * 60_000);
        await Promise.all([p1, pSteer]);
        expect([(await d1.done()).ok, (await dSteer.done()).stopped, sp.killed + sp.ended]).toEqual([true, true, 0]);
        await clock.advance(31 * 60_000);
        expect(sp.killed + sp.ended).toBe(0);
        h.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: h.defaultConfig() }] });
        await expect(h.type.sessionControls.run(
          { key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: h.defaultConfig() },
          { channelId: "c-ret", root: "r1" },
          "compact",
        )).rejects.toThrow(/active turn to finish/i);
        const dFollow = h.makeDelivery("same-thread-followup", { channelId: "c-ret", root: "r1" }), pFollow = h.type.run(dFollow.delivery);
        await h.agy.waitForPrompt(3);
        expect([h.agy.spawns.length, sp.killed + sp.ended]).toEqual([1, 0]);
        sp.releaseNextPrompt({ stopReason: "end_turn" });
        await clock.advance(5_000);
        await pFollow;
        expect([(await dFollow.done()).ok, h.agy.spawns.length, sp.killed + sp.ended]).toEqual([true, 1, 0]);
        expect(await h.processLimitHandlers[0]!()).toBe(true);
        expect(sp.killed + sp.ended).toBeGreaterThan(0);
      });
    } finally { clock.restore(); }
  });

  it("sanitizes ACP -32602 details with boilerplate fallback", async () => {
    seedSignedIn();
    let call = 0;
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/prompt") return false;
          call++;
          if (call === 1) {
            ctx.emit({ id: f.id, error: { code: -32602, message: "Invalid params", data: { detail: "unsupported block `Bearer tok-bt-123` Basic\ndXNlcjpwYXNz Authorization=Bearer\nopaque999" } } });
            return true;
          }
          if (call === 2) {
            ctx.emit({ id: f.id, error: { code: -32602, message: "Invalid params" } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r1 = await h.runTurn("detail-32602"), out1 = h.replies.join("\n") + (r1.error ?? "") + "\n" + h.activityText();
      expect([
        r1.ok,
        /unsupported block `Bearer \[REDACTED\]`/.test(out1),
        /tok-bt-123|dXNlcjpwYXNz|opaque999/.test(out1),
        /^Invalid params$/.test(r1.error ?? ""),
      ]).toEqual([false, true, false, false]);
      const r2 = await h.runTurn("boilerplate-32602"), out2 = (h.replies.at(-1) ?? "") + (r2.error ?? "");
      expect([r2.ok, /rejected session\/prompt \(ACP -32602\)/i.test(out2)]).toEqual([false, true]);
      expect([(await h.runTurn("after-32602")).ok, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([true, 1]);
    });
  });

  it("retires poisoned process on cold session/resume empty configOptions with explicit model and preserves SignInRequired after -32000 reauthenticate failure", async () => {
    const sharedStore = createMemoryAgentStore();
    const sessionKey = `com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`;
    seedSignedIn();
    await withHost(apply, { agentStorage: sharedStore }, async (h) => {
      expect((await h.runTurn("seed-cold-resume")).ok).toBe(true);
    });
    const savedId = JSON.parse(sharedStore.get(sessionKey) ?? "{}").id;

    seedSignedIn();
    let resumeCount = 0;
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume" && ++resumeCount === 1) {
            ctx.emit({ id: f.id, result: { sessionId: savedId, configOptions: [] } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r1 = await h.runTurn("cold-empty-explicit", { config: { model: "gemini-fast" } }), out1 = h.replies.join("\n") + (r1.error ?? "");
      expect([
        r1.ok,
        /could not load its model list/i.test(out1),
        /doesn't offer that model/i.test(out1),
        JSON.parse(sharedStore.get(sessionKey) ?? "{}").id,
      ]).toEqual([false, true, false, savedId]);
      const r2 = await h.runTurn("cold-empty-recovered", { config: { model: "gemini-fast" } });
      expect([r2.ok, h.agy.spawns.length]).toEqual([true, 2]);
    });

    seedSignedIn();
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") {
            ctx.emit({ id: f.id, result: { sessionId: savedId, configOptions: [] } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("cold-empty-default", { config: { model: "" } });
      expect([r.ok, h.agy.spawns.length]).toEqual([true, 1]);
    });

    const isHelper = (ctx: AnyRec) => ctx.spawn.args.some((a: string) => a.endsWith("-helper"));
    const keyringOutageLog = "LOG\nI0415 12:00:00.000000 12345 server.go:90] ACP Request received: authenticate\nI0415 12:00:00.100000 12345 keyring.go:100] keyringAuth: loaded token\nW0415 12:00:01.000000 12345 keyring.go:142] keyringAuth: token validation failed due to network error: dial tcp: i/o timeout\n";
    for (const [label, helperErr, helperOffline, expected] of [
      ["reauth-helper-signed-in", undefined, false, [false, false, false, "ready", "Antigravity couldn't sign in."]],
      ["reauth-helper-inconclusive", { code: -32603, message: "Helper busy" }, false, [false, false, false, "ready", "Antigravity couldn't sign in."]],
      ["reauth-helper-signed-out", { code: -32000, message: "Unauth" }, false, [false, true, false, "attention", "Sign in to Antigravity"]],
      ["reauth-helper-offline", { code: -32000, message: "Unauth" }, true, [false, false, true, "ready", copy.error.authOffline]],
    ] as const) {
      seedSignedIn();
      let primaryAuth = 0;
      await withHost(apply, {
        agentStorage: sharedStore,
        ...(helperOffline && {
          commandHandlers: {
            "setup-folder": async (i?: string) => (i?.startsWith("crash-log\nhelper/") ? keyringOutageLog : i?.startsWith("children\n") ? "absent\n" : i === "new\n" ? "/tmp/buzz-antigravity-setup-Hlp12345\n" : ""),
          },
        }),
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (isHelper(ctx) && f.method === "authenticate" && helperErr) {
              ctx.emit({ id: f.id, error: helperErr });
              return true;
            }
            if (!isHelper(ctx) && f.method === "session/resume") {
              ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } });
              return true;
            }
            if (!isHelper(ctx) && f.method === "authenticate" && ++primaryAuth === 2) {
              ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { detail: "auth backend rejected" } } });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.waitForProvider((s) => s.readiness === "ready");
        const r = await h.runTurn(label);
        const out = h.replies.join("\n") + (r.error ?? "");
        expect([r.ok, !!r.signedOut, !!r.connectionLost, h.type.provider.snapshot().readiness, out.includes(expected[4]), out.includes("auth backend rejected")]).toEqual([
          expected[0], expected[1], expected[2], expected[3], true, false,
        ]);
      });
    }

    seedSignedIn();
    let reauthOfflineCalls = 0;
    await withHost(apply, {
      agentStorage: sharedStore,
      commandHandlers: {
        "setup-folder": async (i?: string) => (i?.startsWith("crash-log\n") ? keyringOutageLog : i?.startsWith("children\n") ? "absent\n" : i === "new\n" ? "/tmp/buzz-antigravity-setup-Reo12345\n" : ""),
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
          if (f.method === "authenticate" && ++reauthOfflineCalls === 2) { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
          return false;
        },
      },
    }, async (h) => {
      await h.waitForProvider((s) => s.readiness === "ready");
      const r = await h.runTurn("reauth-primary-offline");
      const out = h.replies.join("\n") + (r.error ?? "");
      expect([r.ok, !!r.signedOut, !!r.connectionLost, h.type.provider.snapshot().readiness, out.includes(copy.error.authOffline)]).toEqual([false, false, true, "ready", true]);
    });

    seedSignedIn();
    let reauthVerCalls = 0;
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
          if (f.method === "authenticate" && ++reauthVerCalls === 2) {
            ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { error: { code: 403, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", domain: "cloudcode-pa.googleapis.com", reason: "VALIDATION_REQUIRED", metadata: { validation_url: "https://accounts.google.com/signin/continue?sarp=1" } }] } } } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.waitForProvider((s) => s.readiness === "ready");
      const r = await h.runTurn("reauth-verification");
      const out = h.replies.join("\n") + (r.error ?? "");
      expect([r.ok, !!r.signedOut, /Verify your Google account in \[Antigravity settings\]\(buzz:\/\/settings/.test(out), h.type.provider.snapshot().readiness]).toEqual([false, false, true, "ready"]);
    });

    for (const [confirmSignOut, expectedSignedOut, expectedReadiness] of [[false, false, "ready"], [true, true, "attention"]] as const) {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (isHelper(ctx) && f.method === "authenticate" && confirmSignOut) { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
            if (f.method === "session/prompt") { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
            return false;
          },
        },
      }, async (h) => {
        await h.waitForProvider((s) => s.readiness === "ready");
        const r = await h.runTurn(`prompt-unauth-${confirmSignOut}`);
        expect([r.ok, !!r.signedOut, h.type.provider.snapshot().readiness, h.agy.spawns.some((s) => s.args.some((a: string) => a.endsWith("-helper")))]).toEqual([false, expectedSignedOut, expectedReadiness, true]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          hold: true,
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (isHelper(ctx) && f.method === "authenticate" && confirmSignOut) { ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } }); return true; }
            return false;
          },
        },
      }, async (h) => {
        await h.waitForProvider((s) => s.readiness === "ready");
        const d1 = h.makeDelivery("steer-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("steer-unauth"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const sp = h.agy.spawns[0];
        const f1 = sp.heldPrompts.shift(), f2 = sp.heldPrompts.shift();
        sp.emit({ id: f2.id, error: { code: -32000, message: "Unauth" } });
        sp.emit({ id: f1.id, result: { stopReason: "end_turn" } });
        await Promise.all([p1, p2]);
        const r2 = await d2.done();
        expect([r2.ok, !!r2.signedOut, h.type.provider.snapshot().readiness, h.agy.spawns.some((s) => s.args.some((a: string) => a.endsWith("-helper")))]).toEqual([false, expectedSignedOut, expectedReadiness, true]);
      });
    }

    seedSignedIn();
    let authCalls2 = 0;
    await withHost(apply, {
      agentStorage: sharedStore,
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/resume") {
            ctx.emit({ id: f.id, error: { code: -32000, message: "Unauth" } });
            return true;
          }
          if (f.method === "authenticate" && ++authCalls2 === 2) {
            ctx.exit(1);
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.waitForProvider((s) => s.readiness === "ready");
      const r = await h.runTurn("reauth-exit-fail");
      expect([r.ok, !!r.signedOut, h.type.provider.snapshot().readiness]).toEqual([false, false, "ready"]);
    });
  });

  it("upgrades crash-log disk-full on session/resume without wiping saved session, on session/prompt -32603, and on folder-fallback before drop", async () => {
    const sharedStore = createMemoryAgentStore();
    const sessionKey = `com.squareup.antigravity.v1/${encodeURIComponent("owner/agent")}/session/chan-1/root-1`;
    seedSignedIn();
    await withHost(apply, { agentStorage: sharedStore }, async (h) => {
      expect((await h.runTurn("seed-disk-full")).ok).toBe(true);
    });
    const savedId = JSON.parse(sharedStore.get(sessionKey) ?? "{}").id;

    seedSignedIn();
    await withHost(apply, {
      agentStorage: sharedStore,
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i?.startsWith("crash-log\n")) return "LOG\nsecret-resume-leak ENOSPC: no space left on device\n";
          if (i?.startsWith("children\n")) return "absent\n";
          return "";
        },
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/resume") return false;
          ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { detail: "language server exited unexpectedly" } } });
          return true;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("resume-disk-full");
      const out = h.replies.join("\n") + "\n" + (r.error ?? "") + "\n" + h.activityText();
      expect([
        r.ok,
        /disk or database is full/i.test(out),
        out.includes("secret-resume-leak"),
        h.agy.frames.filter((f) => f.method === "session/new").length,
        JSON.parse(sharedStore.get(sessionKey) ?? "{}").id,
      ]).toEqual([false, true, false, 0, savedId]);
    });

    seedSignedIn();
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i?.startsWith("crash-log\n")) return "DF 512\nLOG\nsecret-prompt-leak generic crash\n";
          if (i?.startsWith("children\n")) return "absent\n";
          return "";
        },
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/prompt") return false;
          ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { detail: "language server exited unexpectedly" } } });
          return true;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("prompt-disk-full");
      const out = h.replies.join("\n") + "\n" + (r.error ?? "") + "\n" + h.activityText();
      expect([r.ok, /disk or database is full/i.test(out), out.includes("secret-prompt-leak")]).toEqual([false, true, false]);
    });

    seedSignedIn();
    const ops: string[] = [];
    await withHost(apply, {
      conversationFolder: () => "/repos/gone-wt",
      resolveConversationFolder: async (_d: AnyRec, _c: AnyRec, opts: AnyRec) =>
        opts.assigned === undefined ? {} : { folder: { cwd: "/workspace", fallback: true } },
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          const op = (i ?? "").split("\n")[0] ?? "";
          ops.push(op);
          if (op === "crash-log") return "LOG\nsecret-fb-leak SQLITE_FULL: database or disk is full\n";
          return op === "children" ? "absent\n" : "";
        },
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "initialize") return false;
          ctx.exit(1);
          return true;
        },
      },
    }, async (h) => {
      const r = await h.runTurn("fallback-disk-full", { channelId: "chan-fb", root: "root-fb" });
      await flush(10);
      const out = h.replies.join("\n") + "\n" + (r.error ?? "");
      const crashIdx = ops.indexOf("crash-log"), dropIdx = ops.indexOf("drop");
      expect([
        r.ok,
        r.errorCode,
        /disk or database is full/i.test(out),
        out.includes("secret-fb-leak"),
        crashIdx >= 0 && dropIdx > crashIdx,
      ]).toEqual([false, undefined, true, false, true]);
    });
  });

  it("reports late definitive rejections after 15m verifiedDetached cutoff and stays quiet on clean close", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    try {
      const runCutoff = async (body: (ctx: { h: AnyRec; sp: AnyRec; steerFrame: AnyRec }) => Promise<void>) => {
        localStorage.clear(); seedSignedIn();
        let step = 0, tr = "";
        await withHost(apply, {
          supportsGuardedWake: true,
          profilePath: prof,
          commandHandlers: {
            "session-log": async () => (step === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: step, type: 15, status: 3, payload: null, reached: 1, input: 2 }])}\n`),
            "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(tr).length}\n${tr}`),
          },
          agyOptions: { hold: true, answer: "", thought: "" },
        }, async (h) => {
          const d1 = h.makeDelivery("base-cutoff"), p1 = h.type.run(d1.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sp = h.agy.spawns[0], sid = h.agy.promptFrames[0].params.sessionId;
          const dSteer = h.makeDelivery("steer-cutoff"), pSteer = h.type.run(dSteer.delivery);
          await h.agy.waitForPrompt(2); await flush();
          const steerFrame = sp.heldPrompts[1];
          step = 5;
          tr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "detached" })}\n`;
          toolCall(sp, sid, "cmd1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "detached" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(10_001);
          await p1;
          expect((await d1.done()).ok).toBe(true);
          await clock.advance(15 * 60_000 + 1_000);
          await pSteer;
          expect((await dSteer.done()).ok).toBe(true);
          await body({ h, sp, steerFrame });
        });
      };

      await runCutoff(async ({ h, sp, steerFrame }) => {
        sp.emit({ id: steerFrame.id, error: { code: -32603, message: "Internal", data: { detail: "late steer failure" } } });
        await flush(15);
        expect(h.replies).toHaveLength(1);
      });

      await runCutoff(async ({ h, sp }) => {
        sp.exit(0);
        await flush(15);
        expect(h.replies).toHaveLength(0);
      });

      await runCutoff(async ({ h, sp, steerFrame }) => {
        sp.emit({ id: steerFrame.id, error: { code: -32603, message: "Internal", data: { detail: "Session is waiting for a permission or question answer" } } });
        await flush(15);
        expect(h.replies).toHaveLength(1);
      });
    } finally { clock.restore(); }
  });

  it("propagates connectionLost only on transport failures and preserves warm slot + detachable commands on reusable quota/ACP errors", async () => {
    seedSignedIn();
    let lc = 0;
    await withHost(apply, {
      commandHandlers: {
        "session-log": async () => (++lc === 1 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: 3, type: 17, status: null, payload: encodeErrorStepPayload("request failed: stream idle timeout"), reached: 0 }])}`),
      },
    }, async (h) => {
      const rNet = await h.runTurn("stream-idle-conn-lost");
      expect([rNet.ok, rNet.connectionLost, Boolean(rNet.signedOut)]).toEqual([false, true, false]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: { hold: true },
    }, async (h) => {
      const d = h.makeDelivery("mcp-drop"), p = h.type.run(d.delivery);
      await h.agy.waitForPrompt(1);
      h.mcp.close(h.mcp.latestUrl());
      await p;
      const rDrop = await d.done();
      expect([rDrop.ok, rDrop.connectionLost, Boolean(rDrop.signedOut)]).toEqual([false, true, false]);
    });

    localStorage.clear(); seedSignedIn();
    let quotaCalls = 0;
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
    await withHost(apply, {
      supportsGuardedWake: true,
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          quotaCalls++;
          if (quotaCalls === 1) {
            toolCall(ctx, f.params.sessionId, "cmd-quota", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "long-job" } });
            ctx.emit({ id: f.id, error: { code: -32003, message: "QuotaExceeded", data: { resetsAt } } });
            return;
          }
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      const r1 = await h.runTurn("acp-quota-cmd");
      const out1 = h.replies.join("\n") + (r1.error ?? "");
      const sp = h.agy.spawns[0];
      const failedCmd = h.activityRows().flatMap((row: AnyRec) => row[2] ?? []).flatMap((t: AnyRec) => t.steps ?? []).some((s: AnyRec) => s.id === "cmd-quota" && s.status === "failed");
      expect([
        r1.ok,
        Boolean(r1.connectionLost),
        Boolean(r1.signedOut),
        /usage limit\. Try again after /i.test(out1),
        sp.killed + sp.ended,
        failedCmd,
      ]).toEqual([false, false, false, true, 0, false]);

      const r2 = await h.runTurn("after-acp-quota");
      expect([r2.ok, h.agy.spawns.length, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([true, 1, 1]);
    });

    localStorage.clear(); seedSignedIn();
    let reuseQuotaCalls = 0;
    await withHost(apply, {
      supportsGuardedWake: true,
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          reuseQuotaCalls++;
          if (reuseQuotaCalls === 1) {
            toolCall(ctx, f.params.sessionId, "shared-id", "mcp_buzz_read", { kind: "other", status: "in_progress", _meta: { is_mcp_tool_call: true } });
            toolUpd(ctx, f.params.sessionId, "shared-id", "completed", { _meta: { is_mcp_tool_call: true } });
            toolCall(ctx, f.params.sessionId, "shared-id", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "long-job" } });
            ctx.emit({ id: f.id, error: { code: -32003, message: "QuotaExceeded", data: { resetsAt } } });
            return;
          }
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      const r1 = await h.runTurn("reused-id-quota");
      const steps = h.activityRows().flatMap((row: AnyRec) => row[2] ?? []).flatMap((t: AnyRec) => t.steps ?? []).filter((s: AnyRec) => s.id === "shared-id");
      expect([
        r1.ok,
        h.agy.spawns[0].killed + h.agy.spawns[0].ended,
        steps.map((s: AnyRec) => [s.status, Boolean(s.mcp), s.occ]),
      ]).toEqual([false, 0, [["completed", true, undefined], ["in_progress", false, 1]]]);
      const r2 = await h.runTurn("after-reused-id-quota");
      expect([r2.ok, h.agy.spawns.length]).toEqual([true, 1]);
    });

    localStorage.clear(); seedSignedIn();
    let stepQuota = 0;
    await withHost(apply, {
      supportsGuardedWake: true,
      commandHandlers: {
        "session-log": async () => (++stepQuota === 1 ? "431\nnosteps\n" : outcomeRow("RESOURCE_EXHAUSTED: quota exceeded, retryDelay: 42s")),
      },
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          if (stepQuota <= 1) toolCall(ctx, f.params.sessionId, "cmd-step-q", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "build" } });
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      const r1 = await h.runTurn("step-quota-cmd");
      const failedCmd = h.activityRows().flatMap((row: AnyRec) => row[2] ?? []).flatMap((t: AnyRec) => t.steps ?? []).some((s: AnyRec) => s.id === "cmd-step-q" && s.status === "failed");
      expect([r1.ok, Boolean(r1.connectionLost), h.agy.spawns[0].killed + h.agy.spawns[0].ended, failedCmd]).toEqual([false, false, 0, false]);
      const r2 = await h.runTurn("after-step-quota");
      expect([r2.ok, h.agy.spawns.length, h.agy.frames.filter((f) => f.method === "session/new").length]).toEqual([true, 1, 1]);
    });
  });

  it("handles mid-turn 401 awaiting_resume sleep-aware retry, transcript fallback, Stop/steer cancellation & immediate INCOMPLETE_TOOL_CALL retry", async () => {
    const clock = useFakeClock();
    const row401 = (max: number, completed: 0 | 1 | null = null) => `431\n${JSON.stringify([{
      max, type: 17, status: null, payload: encodeErrorStepPayload("Error 401, Message: UNAUTHENTICATED: token expired, Status: UNAUTHENTICATED"), reached: 1,
      completed,
    }])}`;
    try {
      seedSignedIn();
      let c1 = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c1 === 1 ? "431\nnosteps\n" : c1 === 2 ? row401(3, 1) : `431\n${JSON.stringify([{ max: 5, type: 15, status: 3, payload: null, reached: 1, completed: 1 }])}`),
        },
      }, async (h) => {
        const d = h.makeDelivery("auth-401-retry"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush(20);
        expect(h.activityText()).toContain(copy.activity.retryingAuth);
        clock.shift(10 * 60_000);
        await clock.advance(30_000);
        expect(h.agy.promptFrames).toHaveLength(1);
        await clock.advance(35_000);
        await p;
        expect([
          (await d.done()).ok,
          h.agy.promptFrames.length,
          h.agy.promptFrames[1]?.params.prompt[0]?.text,
        ]).toEqual([true, 2, "continue"]);
      });

      localStorage.clear(); seedSignedIn();
      const prof = "/home/tester/.local/state/buzz-antigravity";
      const trDone = `${JSON.stringify({ step_index: 2, type: "PLANNER_RESPONSE", status: "DONE", content: "partial" })}\n`;
      let c2 = 0;
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (++c2 === 1 ? "431\nnosteps\n" : c2 === 2 ? row401(3, null) : `431\n${JSON.stringify([{ max: 5, type: 15, status: 3, payload: null, reached: 1, completed: null }])}`),
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(trDone).length}\n${trDone}`,
        },
      }, async (h) => {
        const d = h.makeDelivery("auth-401-transcript-fallback"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush(20);
        await clock.advance(65_000);
        await p;
        expect([(await d.done()).ok, h.agy.promptFrames.length, h.agy.promptFrames[1]?.params.prompt[0]?.text]).toEqual([true, 2, "continue"]);
      });

      localStorage.clear(); seedSignedIn();
      const trPriorOnly = `${JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", content: "prior" })}\n`;
      let c2b = 0;
      await withHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (++c2b === 1 ? `431\n${JSON.stringify([{ max: 1, type: 15, status: null, payload: null, reached: 1, completed: null }])}` : row401(3, null)),
          "session-files": async () => `R ${prof}/antigravity-acp\nT ${enc(trPriorOnly).length}\n${trPriorOnly}`,
        },
      }, async (h) => {
        const r = await h.runTurn("auth-401-legacy-prior-only");
        expect([r.ok, h.agy.promptFrames.length]).toEqual([false, 1]);
      });

      localStorage.clear(); seedSignedIn();
      let c3 = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c3 === 1 ? "431\nnosteps\n" : row401(3, 0)),
        },
      }, async (h) => {
        const r = await h.runTurn("auth-401-incomplete");
        expect([r.ok, h.agy.promptFrames.length]).toEqual([false, 1]);
      });

      localStorage.clear(); seedSignedIn();
      let c4 = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c4 === 1 ? "431\nnosteps\n" : row401(3, 1)),
        },
      }, async (h) => {
        const d = h.makeDelivery("auth-401-stop"), p = h.type.run(d.delivery);
        await h.agy.waitForPrompt(1); await flush(20);
        d.stop();
        await p;
        await clock.advance(65_000);
        expect([(await d.done()).stopped, h.agy.promptFrames.length]).toEqual([true, 1]);
      });

      localStorage.clear(); seedSignedIn();
      let c5 = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c5 === 1 ? "431\nnosteps\n" : c5 === 2 ? row401(3, 1) : `431\n${JSON.stringify([{ max: 6, type: 15, status: 3, payload: null, reached: 1, completed: 1 }])}`),
        },
      }, async (h) => {
        const d1 = h.makeDelivery("auth-401-steer-base"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush(20);
        const d2 = h.makeDelivery("fresh-human-steer"), p2 = h.type.run(d2.delivery);
        await Promise.all([p1, p2]);
        await clock.advance(65_000);
        expect([
          (await d1.done()).ok,
          (await d2.done()).ok,
          h.agy.promptFrames.length,
          h.agy.promptFrames.some((f) => f.params.prompt[0]?.text === "continue"),
        ]).toEqual([true, true, 2, false]);
      });

      localStorage.clear(); seedSignedIn();
      let c6 = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c6 === 1 ? "431\nnosteps\n" : c6 === 2 ? outcomeRow("expected tool step at index 4, got CORTEX_STEP_TYPE_UNSPECIFIED") : `431\n${JSON.stringify([{ max: 5, type: 15, status: 3, payload: null, reached: 1, completed: 1 }])}`),
        },
      }, async (h) => {
        const r = await h.runTurn("incomplete-tool-call");
        expect([r.ok, h.agy.promptFrames.length, h.agy.promptFrames[1]?.params.prompt[0]?.text]).toEqual([true, 2, "continue"]);
      });
    } finally { clock.restore(); }
  });

  it("binds model once per session while allowing permissions, filters stale inbox by turnPromptSentAt & skips ADC age recycle on agy >=1.6.2", async () => {
    seedSignedIn();
    const permReplies = new Map<number, AnyRec>();
    let setCalls = 0;
    const holdSet = gate<void>(), setSeen = gate<void>();
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.id === 801) { permReplies.set(801, f); return true; }
          if (f.method === "session/set_config_option" && f.params.configId === "model" && ++setCalls === 1) {
            setSeen.resolve();
            ctx.emit({ id: 801, method: "session/request_permission", params: { sessionId: f.params.sessionId, toolCall: { toolCallId: "perm-apply" }, options: [{ optionId: "once", kind: "allow_once" }] } });
            void holdSet.promise.then(() => {
              ctx.emit({ id: f.id, result: { configOptions: [
                { id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast" }, { value: "gemini-deep", name: "Gemini Deep" }] },
              ] } });
            });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      const p1 = h.runTurn("bind-1", { config: { model: "gemini-fast" } });
      await setSeen.promise; await flush(10);
      expect(permReplies.get(801)?.result?.outcome?.optionId).toBe("once");
      holdSet.resolve();
      expect((await p1).ok).toBe(true);
      expect((await h.runTurn("bind-2-warm", { config: { model: "gemini-fast" } })).ok).toBe(true);
      expect(h.agy.frames.filter((f) => f.method === "session/set_config_option" && f.params.configId === "model")).toHaveLength(1);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/new") return false;
          ctx.emit({ id: f.id, result: {
            sessionId: "11111111-1111-4111-8111-000000000512",
            configOptions: [{ id: "model", category: "model", currentValue: "gemini-hidden", options: [{ value: "gemini-fast", name: "Gemini Fast" }] }],
          } });
          return true;
        },
      },
    }, async (h) => {
      expect((await h.runTurn("picker-omits-current", { config: { model: "" } })).ok).toBe(true);
      expect(h.agy.frames.filter((f) => f.method === "session/set_config_option" && f.params.configId === "model")).toHaveLength(0);
    });

    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn();
      const prof = "/home/tester/.local/state/buzz-antigravity";
      const staleSec = Math.floor((clock.now() - 60_000) / 1000);
      const staleMsg = JSON.stringify({ priority: "MESSAGE_PRIORITY_HIGH", sender: "sub", content: "old", timestamp: new Date(clock.now() - 60_000).toISOString() });
      await withHost(apply, {
        supportsGuardedWake: true,
        profilePath: prof,
        files: {
          [`${prof}/antigravity-acp/brain/11111111-1111-4111-8111-000000000001/.system_generated/messages/001.json`]: enc(staleMsg),
        },
        commandHandlers: {
          "session-files": async () => `R ${prof}/antigravity-acp\nFM ${enc(staleMsg).length} ${staleSec} 001.json\n`,
        },
      }, async (h) => {
        let settled = false;
        const d = h.makeDelivery("stale-inbox");
        const p = h.type.run(d.delivery).then(() => d.done()).then((r: AnyRec) => { settled = true; return r; });
        await h.agy.waitForPrompt(1);
        await clock.advance(4_000);
        expect(settled).toBe(true);
        expect((await p).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      const freshSec = Math.ceil((clock.now() + 5_000) / 1000);
      const freshMsg = JSON.stringify({ priority: "MESSAGE_PRIORITY_HIGH", sender: "sub", content: "fresh", timestamp: new Date(clock.now() + 5_000).toISOString() });
      await withHost(apply, {
        supportsGuardedWake: true,
        profilePath: prof,
        files: {
          [`${prof}/antigravity-acp/brain/11111111-1111-4111-8111-000000000001/.system_generated/messages/002.json`]: enc(freshMsg),
        },
        commandHandlers: {
          "session-files": async () => `R ${prof}/antigravity-acp\nFM ${enc(freshMsg).length} ${freshSec} 002.json\n`,
        },
      }, async (h) => {
        let settled = false;
        const d = h.makeDelivery("fresh-inbox");
        const p = h.type.run(d.delivery).then(() => d.done()).then((r: AnyRec) => { settled = true; return r; });
        await h.agy.waitForPrompt(1);
        await clock.advance(4_000);
        expect(settled).toBe(false);
        d.stop();
        expect((await p).stopped).toBe(true);
      });

      localStorage.clear(); seedSignedIn(localStorage, { method: "agent-platform", project: "p", location: "us-central1" });
      await withHost(apply, { agyOptions: { serverVersion: "1.6.2" } }, async (h) => {
        expect((await h.runTurn("adc-162-a", { channelId: "c-162", root: "r1" })).ok).toBe(true);
        await clock.advance(25 * 60_000);
        expect((await h.runTurn("adc-162-mid", { channelId: "c-162", root: "r1" })).ok).toBe(true);
        await clock.advance(25 * 60_000);
        expect((await h.runTurn("adc-162-b", { channelId: "c-162", root: "r1" })).ok).toBe(true);
        expect(h.agy.spawns).toHaveLength(1);
      });
    } finally { clock.restore(); }
  });

  it("extends scheduleSleepAware across host sleep, resets session/resume 90s inactivity on updates with 10m ceiling, and retries transient Stop baseline reads", async () => {
    const clock = useFakeClock();
    try {
      let fired = 0;
      const cancel = scheduleSleepAware(() => { fired++; }, 90_000, clock.now);
      await clock.advance(30_000);
      expect(fired).toBe(0);
      clock.shift(20 * 60_000);
      await clock.advance(30_000);
      expect(fired).toBe(0);
      await clock.advance(60_000);
      expect(fired).toBe(1);
      cancel();

      let cancelledFire = 0;
      const stop = scheduleSleepAware(() => { cancelledFire++; }, 90_000, clock.now);
      stop();
      await clock.advance(120_000);
      expect(cancelledFire).toBe(0);

      const sharedStore = createMemoryAgentStore();
      seedSignedIn();
      await withHost(apply, { agentStorage: sharedStore }, async (h) => {
        expect((await h.runTurn("seed-resume-timeout")).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      const resumeSeen = gate<{ id: number; sid: string; ctx: AnyRec }>();
      await withHost(apply, {
        agentStorage: sharedStore,
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/resume") {
              resumeSeen.resolve({ id: f.id, sid: f.params.sessionId, ctx });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        const p = h.runTurn("slow-resume-updates");
        const { id, sid, ctx } = await resumeSeen.promise;
        await clock.advance(60_000);
        upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "replaying" } });
        await clock.advance(60_000);
        ctx.emit({ id, result: { sessionId: sid, configOptions: [{ id: "model", category: "model", currentValue: "gemini-fast", options: [{ value: "gemini-fast", name: "Gemini Fast" }] }] } });
        expect((await p).ok).toBe(true);
      });

      localStorage.clear(); seedSignedIn();
      const capSeen = gate<{ sid: string; ctx: AnyRec }>();
      await withHost(apply, {
        agentStorage: sharedStore,
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/resume") {
              capSeen.resolve({ sid: f.params.sessionId, ctx });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        const p = h.runTurn("slow-resume-ceiling");
        const { sid, ctx } = await capSeen.promise;
        for (let i = 0; i < 10; i++) {
          await clock.advance(60_000);
          upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `r${i}` } });
        }
        await clock.advance(5_000);
        expect((await p).ok).toBe(true);
        expect(h.agy.frames.some((f) => f.method === "session/new")).toBe(true);
      });
    } finally { clock.restore(); }

    const probeSeqs: number[] = [];
    const unsettledProbes: number[] = [];
    const mkMachine = (onProbe: (seq: number) => void, onUnsettled: (since: number) => void) => createTurnMachine({ now: 1_000, postPromptStream: true }, {
      setTimer: () => {}, clearTimer: () => {},
      hasOpenAgentRequests: () => false, hasSiblingSession: () => false,
      probeSilenceLog: () => {},
      probeUnsettledReply: (_seq, since) => { onUnsettled(since); },
      probeHookContinueBaseline: (seq) => { onProbe(seq); },
      probeHoldLog: () => {}, seedSwarm: () => {}, probeSwarm: () => {},
      probePendingReply: () => {}, captureBaseline: () => {}, probeChildren: () => {},
      sendContinue: () => {}, sendFollowUp: () => {}, requireRestart: () => {},
      terminalizeTools: () => {}, reportChildFrame: () => {}, sendCancel: () => {},
      abortPrompt: () => {}, cancelOrCloseRpc: () => {}, retirePrompt: () => {},
      releaseRetired: () => {}, disableSteer: () => {}, drainTools: () => {},
      forgetSession: () => {}, postQuestion: () => {}, finish: () => {},
    });
    const m = mkMachine((seq) => { probeSeqs.push(seq); }, (since) => { unsettledProbes.push(since); });
    m.onPromptStarted(1_000, 1, { max: 2, inode: "in-1", reached: false }, true);
    m.onHookContinued(1_100, undefined);
    for (let i = 0; i < 3; i++) {
      m.onFrame(1_200 + i * 200, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `chunk-${i}` } });
      expect(probeSeqs).toHaveLength(i + 1);
      m.onHookContinueBaseline(probeSeqs.at(-1)!, 1_300 + i * 200, { status: "failed" });
    }
    m.onFrame(1_900, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "after-budget" } });
    m.onFrame(2_000, { sessionUpdate: "usage_update", used: 100, size: 1000 });
    m.onTick(12_100, 12_100);
    expect([probeSeqs.length, unsettledProbes]).toEqual([3, []]);

    const recSeqs: number[] = [], recUnsettled: number[] = [];
    const m2 = mkMachine((seq) => { recSeqs.push(seq); }, (since) => { recUnsettled.push(since); });
    m2.onPromptStarted(1_000, 1, { max: 2, inode: "in-1", reached: false }, true);
    m2.onHookContinued(1_100, undefined);
    m2.onFrame(1_200, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "c1" } });
    m2.onHookContinueBaseline(recSeqs.at(-1)!, 1_300, { status: "failed" });
    m2.onFrame(1_400, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "c2" } });
    m2.onHookContinueBaseline(recSeqs.at(-1)!, 1_500, { status: "resolved", log: { max: 5, inode: "in-1", reached: false } });
    m2.onFrame(1_600, { sessionUpdate: "usage_update", used: 100, size: 1000 });
    m2.onTick(11_700, 11_700);
    expect([recSeqs.length, recUnsettled]).toEqual([2, [5]]);
  });

  it("nudges once on blank whitespace reply, orders fallback prompt before instructions, defuses non-owner/steer slash commands, short-circuits compact Stop hooks & strips leaked SYSTEM_MESSAGE", async () => {
    seedSignedIn();
    let blankTurn = 0;
    await withHost(apply, {
      agyOptions: {
        thought: "", answer: "",
        onFrame: onPrompt((f, ctx) => {
          blankTurn++;
          upd(ctx, f.params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: blankTurn === 1 ? "   \n\t " : "real reply" } });
          endTurn(ctx, f, { usage: { inputTokens: 10, outputTokens: 2 } });
        }),
      },
    }, async (h) => {
      const r = await h.runTurn("blank-mention");
      expect([
        r.ok,
        h.agy.promptFrames.length,
        h.agy.promptFrames[1]?.params.prompt[0]?.text,
      ]).toEqual([true, 2, copy.followUpPrompt]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: {
        thought: "", answer: "",
        onFrame: onPrompt((f, ctx) => {
          upd(ctx, f.params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "   \n" } });
          endTurn(ctx, f, { usage: { inputTokens: 10, outputTokens: 2 } });
        }),
      },
    }, async (h) => {
      const st = h.makeStandaloneTurn("interest-blank");
      const r = await h.type.runOnce(st.turn);
      expect([r.ok, h.agy.promptFrames.length]).toEqual([true, 1]);
    });

    localStorage.clear(); seedSignedIn();
    const hookPromptInputs: string[] = [];
    const buildEnvelope = (content: string) => [
      "<context>\nChannel: #ops /help\n</context>",
      "<thread-context>\nEarlier note: /help\n</thread-context>",
      "<mention>\nMentioned for /help\n</mention>",
      `<buzz-event>\n${JSON.stringify({ content })}\nRequest: ${JSON.stringify(content)}\n</buzz-event>`,
    ].join("\n\n");
    const attUrl = "https://files.example/notes";
    const attTags = [["imeta", `url ${attUrl}`, "m text/plain", "size 40000", "filename notes /help today.txt"]];
    const attMedia = new Map([[attUrl, { path: "/tmp/notes-help.txt", size: 40_000, type: "text/plain", data: "" }]]);
    await withHost(apply, {
      kitOverrides: {
        turnPrompt: async (d: AnyRec, _p: AnyRec, op: AnyRec) => ({
          text: buildEnvelope(d.trigger?.type === "mention" ? d.trigger.event?.content ?? "" : ""),
          cursor: `cur:${op?.cursor ?? "0"}`,
          restore: () => {},
        }),
      },
      dispatchHook: async (_harness: string, event: string, input: AnyRec, _ctx: AnyRec, opts: AnyRec) => {
        if (event === "UserPromptSubmit") {
          hookPromptInputs.push(input.prompt);
          const raw = { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "Hook note: /help" } };
          return opts.accepts(raw) ? raw : undefined;
        }
        return undefined;
      },
      agyOptions: { supportsSystemPromptAppend: false, hold: true },
    }, async (h) => {
      const d1 = h.makeDelivery("/help", { senderPubkey: "peer-pubkey", tags: attTags, media: attMedia }), p1 = h.type.run(d1.delivery);
      await h.agy.waitForPrompt(1);
      const firstBlocks = h.agy.promptFrames[0].params.prompt.map((b: AnyRec) => b.text ?? "");
      const firstAll = firstBlocks.join("\n");
      expect([
        firstBlocks.findIndex((t: string) => t.includes("<buzz-event>")) < firstBlocks.findIndex((t: string) => t.includes("Buzz base instructions")),
        firstAll.includes("/\u2060help"),
        /\/help\b/.test(firstAll),
        /\/help\b/.test(hookPromptInputs[0] ?? ""),
        firstAll.includes("Buzz base instructions"),
      ]).toEqual([true, true, false, true, true]);

      const dSteer = h.makeDelivery("/help", { senderPubkey: "owner-pubkey", tags: attTags, media: attMedia }), pSteer = h.type.run(dSteer.delivery);
      await h.agy.waitForPrompt(2);
      const steerAll = h.agy.promptFrames[1].params.prompt.map((b: AnyRec) => b.text ?? "").join("\n");
      expect([steerAll.includes("/\u2060help"), /\/help\b/.test(steerAll), /\/help\b/.test(hookPromptInputs[1] ?? "")]).toEqual([true, false, true]);

      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([p1, pSteer]);

      const dOwner = h.makeDelivery("/help", { channelId: "c-slash", root: "r1", senderPubkey: "owner-pubkey", tags: attTags, media: attMedia }), pOwner = h.type.run(dOwner.delivery);
      await h.agy.waitForPrompt(3);
      const ownerBlocks = h.agy.promptFrames[2].params.prompt.map((b: AnyRec) => b.text ?? "");
      const ownerMain = ownerBlocks[0] ?? "";
      const eventStart = ownerMain.indexOf("<buzz-event>"), eventEnd = ownerMain.indexOf("</buzz-event>") + "</buzz-event>".length;
      const outsideEvent = ownerMain.slice(0, eventStart) + ownerMain.slice(eventEnd) + "\n" + ownerBlocks.slice(1).join("\n");
      expect([
        ownerMain.slice(eventStart, eventEnd).includes('Request: "/help"'),
        outsideEvent.includes('[Attached file "notes /\u2060help today.txt"'),
        outsideEvent.includes("Hook note: /\u2060help"),
        /\/help\b/.test(outsideEvent),
      ]).toEqual([true, true, true, false]);
      h.agy.spawns[1].releaseNextPrompt({ stopReason: "end_turn" });
      await pOwner;
    });

    localStorage.clear(); seedSignedIn();
    const stopInputs: AnyRec[] = [];
    const hookTurn = gate<{ sid: string; url: string; secret: string; ctx: AnyRec; frame: AnyRec }>();
    const compactTurnHit = gate<{ sid: string; url: string; secret: string; ctx: AnyRec; frame: AnyRec }>();
    let promptNum = 0;
    await withHost(apply, {
      dispatchHook: async (_harness: string, event: string, input: AnyRec, _ctx: AnyRec, opts: AnyRec) => {
        if (event === "Stop") {
          stopInputs.push(input);
          const raw = { decision: "block", reason: "keep going" };
          return opts.accepts(raw) ? raw : undefined;
        }
        return undefined;
      },
      agyOptions: {
        hold: true,
        onFrame: onPrompt((f, ctx) => {
          promptNum++;
          const info = { sid: f.params.sessionId, url: ctx.spawn.env.BUZZ_AGY_HOOK_URL, secret: ctx.spawn.env.BUZZ_AGY_HOOK_SECRET, ctx, frame: f };
          if (promptNum === 1) hookTurn.resolve(info);
          else compactTurnHit.resolve(info);
        }),
      },
    }, async (h) => {
      const d = h.makeDelivery("hook-check"), p = h.type.run(d.delivery);
      const t1 = await hookTurn.promise;
      upd(t1.ctx, t1.sid, { sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }] });
      upd(t1.ctx, t1.sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Visible\nuser\nThe following is a <SYSTEM_" } });
      upd(t1.ctx, t1.sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
      upd(t1.ctx, t1.sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "MESSAGE>internal " } });
      upd(t1.ctx, t1.sid, { sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }] });
      upd(t1.ctx, t1.sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "leak</SYS" } });
      upd(t1.ctx, t1.sid, { sessionUpdate: "usage_update", used: 120, size: 1000 });
      upd(t1.ctx, t1.sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "TEM_MESSAGE>\nreply." } });
      await flush(10);
      const termResp = await h.mcp.rpc(t1.url, "ping", {
        secret: t1.secret, event: "stop",
        input: { conversationId: t1.sid, terminationReason: "TERMINAL_CUSTOM_HOOK" },
      });
      expect([termResp, stopInputs[0]?.last_assistant_message]).toEqual([{}, "Visible\nreply."]);
      t1.ctx.emit({ id: t1.frame.id, result: { stopReason: "end_turn" } });
      await p; await d.done();

      h.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: h.defaultConfig() }] });
      const compactP = h.type.sessionControls.run(
        { key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: h.defaultConfig() },
        { channelId: "chan-1", root: "root-1" },
        "compact",
      );
      const t2 = await compactTurnHit.promise;
      const stopBefore = stopInputs.length;
      const compactStop = await h.mcp.rpc(t2.url, "ping", {
        secret: t2.secret, event: "stop",
        input: { conversationId: t2.sid },
      });
      expect([compactStop, stopInputs.length]).toEqual([{}, stopBefore]);
      t2.ctx.emit({ id: t2.frame.id, result: { stopReason: "end_turn" } });
      await compactP;
    });
  });

  it("cancels parked permissions without stale wakes or session loss and separates HTTP 503 messages from connectionLost", async () => {
    localStorage.clear(); seedSignedIn();
    const wakes: { wake: AnyRec; current: () => boolean; gate: ReturnType<typeof gate<{ status: "delivered" | "dropped" }>> }[] = [];
    const withWake = (ctx: Parameters<typeof apply>[0]) => apply({
      ...ctx,
      agents: {
        ...ctx.agents,
        supportsGuardedWake: true,
        wake: (_member: string, wake: AnyRec, opts: { current: () => boolean }) => {
          const g = gate<{ status: "delivered" | "dropped" }>();
          wakes.push({ wake, current: opts.current, gate: g });
          return g.promise;
        },
      },
    } as unknown as Parameters<typeof apply>[0]);

    const clock = useFakeClock();
    try {
      await withHost(withWake, {}, async (h) => {
        expect((await h.runTurn("park-perm")).ok).toBe(true);
        const sp = h.agy.spawns[0], sid = h.agy.promptFrames[0].params.sessionId;
        sp.emit({ id: 901, method: "session/request_permission", params: { sessionId: sid, toolCall: { toolCallId: "p-901" }, options: [{ optionId: "once", kind: "allow_once" }] } });
        await flush(10);
        expect([wakes.length, wakes[0].current()]).toEqual([1, true]);

        sp.emit({ method: "$/cancel_request", params: { requestId: 901 } });
        await flush(10);
        const replies901 = h.agy.frames.filter((f) => f.id === 901);
        expect([replies901.length, replies901[0]?.error?.code, wakes[0].current()]).toEqual([1, -32800, false]);

        wakes[0].gate.resolve({ status: "dropped" });
        await flush(10);
        expect(sp.killed + sp.ended).toBe(0);

        sp.emit({ id: 902, method: "session/request_permission", params: { sessionId: sid, toolCall: { toolCallId: "p-902" }, options: [{ optionId: "once", kind: "allow_once" }] } });
        sp.emit({ id: 903, method: "session/request_permission", params: { sessionId: sid, toolCall: { toolCallId: "p-903" }, options: [{ optionId: "once", kind: "allow_once" }] } });
        await flush(10);
        expect([wakes.length, wakes[1].current()]).toEqual([2, true]);

        sp.emit({ method: "$/cancel_request", params: { requestId: 902 } });
        await flush(10);
        expect([h.agy.frames.filter((f) => f.id === 902).map((f) => f.error?.code), wakes[1].current()]).toEqual([[-32800], true]);

        const dw = h.makeDelivery(wakes[1].wake.text, {
          trigger: { type: "plugin", plugin: "com.squareup.antigravity", text: wakes[1].wake.text },
        });
        const wp = h.type.run(dw.delivery);
        wakes[1].gate.resolve({ status: "delivered" });
        const reply903 = await h.agy.waitForFrame((f) => f.id === 903);
        await clock.advance(5_000);
        await wp;
        expect([reply903?.result?.outcome?.optionId, h.agy.frames.filter((f) => f.id === 901).length, h.activityText().includes(copy.activity.backgroundWakeCount(1, 8))]).toEqual(["once", 1, true]);
        expect([(await dw.done()).ok, h.agy.spawns.length]).toEqual([true, 1]);
      });
    } finally { clock.restore(); }

    for (const [errObj, expectLost] of [
      [{ message: "UNAVAILABLE (code 503): upstream connection refused" }, false],
      [{ code: 503, status: "UNAVAILABLE", message: "upstream connection refused" }, false],
      [{ code: 503, message: "upstream connection refused" }, false],
      [{ statusCode: "409", message: "connection reset by peer" }, false],
      [{ message: "ECONNRESET: socket hang up" }, true],
    ] as const) {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: { onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, result: { stopReason: "error", error: errObj } })) },
      }, async (h) => {
        const r = await h.runTurn("stop-reason-err");
        expect([r.ok, "connectionLost" in r, r.connectionLost]).toEqual([false, expectLost, expectLost ? true : undefined]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("steer-503-1"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("steer-503-2"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const d3 = h.makeDelivery("steer-503-3"), p3 = h.type.run(d3.delivery);
        await h.agy.waitForPrompt(3); await flush();
        const sp = h.agy.spawns[0], [f1, f2, f3] = sp.heldPrompts.splice(0, 3);
        sp.emit({ id: f2.id, result: { stopReason: "error", error: errObj } });
        const r2 = await d2.done();
        sp.emit({ id: f3.id, result: { stopReason: "end_turn" } });
        sp.emit({ id: f1.id, result: { stopReason: "end_turn" } });
        await Promise.all([p1, p2, p3]);
        expect([r2.ok, "connectionLost" in r2, r2.connectionLost]).toEqual([false, expectLost, expectLost ? true : undefined]);
      });
    }

    for (const [msg, expectLost] of [
      ["UNAVAILABLE (code 503): upstream connection refused", false],
      ["transport error: dial tcp: connection refused", true],
    ] as const) {
      localStorage.clear(); seedSignedIn();
      let c = 0;
      await withHost(apply, {
        commandHandlers: {
          "session-log": async () => (++c === 1 ? "431\nnosteps\n" : outcomeRow(msg, 3, 17)),
        },
        agyOptions: { onFrame: onPrompt((f, ctx) => endTurn(ctx, f)) },
      }, async (h) => {
        const r = await h.runTurn("step17-503-vs-transport");
        expect([r.ok, "connectionLost" in r, r.connectionLost]).toEqual([false, expectLost, expectLost ? true : undefined]);
      });
    }

    for (const [rpcErr, expectLost] of [
      [{ code: -32603, message: "Internal error", data: { error: { code: 503, status: "UNAVAILABLE", message: "upstream connection refused" } } }, false],
      [{ code: -32603, message: "Internal error", data: { error: { code: 503, message: "upstream connection refused" } } }, false],
      [{ code: -32603, message: "ECONNRESET: socket hang up" }, true],
    ] as const) {
      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/new") { ctx.emit({ id: f.id, error: rpcErr }); return true; }
            return false;
          },
        },
      }, async (h) => {
        const r = await h.runTurn("session-new-rpc-503");
        expect([r.ok, "connectionLost" in r, r.connectionLost]).toEqual([false, expectLost, expectLost ? true : undefined]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, { agyOptions: { hold: true } }, async (h) => {
        const d1 = h.makeDelivery("rpc-steer-1"), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1); await flush();
        const d2 = h.makeDelivery("rpc-steer-2"), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2); await flush();
        const d3 = h.makeDelivery("rpc-steer-3"), p3 = h.type.run(d3.delivery);
        await h.agy.waitForPrompt(3); await flush();
        const sp = h.agy.spawns[0], [f1, f2, f3] = sp.heldPrompts.splice(0, 3);
        sp.emit({ id: f2.id, error: rpcErr });
        const r2 = await d2.done();
        sp.emit({ id: f3.id, result: { stopReason: "end_turn" } });
        sp.emit({ id: f1.id, result: { stopReason: "end_turn" } });
        await Promise.all([p1, p2, p3]);
        expect([r2.ok, "connectionLost" in r2, r2.connectionLost]).toEqual([false, expectLost, expectLost ? true : undefined]);
      });
    }
  });

  it("handles oversized >128 MiB ACP stdout lines by dropping notifications, rejecting prefix-ID calls, and closing on uncorrelatable responses", async () => {
    const meg = "x".repeat(1024 * 1024);
    const emitOversized = (emitStdout: (s: string) => void, prefix: string, suffix: string) => {
      emitStdout(prefix);
      for (let i = 0; i < 129; i++) emitStdout(meg);
      emitStdout(suffix + "\n");
    };
    const startRawAcp = async () => {
      let emitStdout!: (s: string) => void;
      let finishExit!: (code: number) => void;
      let killed = 0;
      let disconnectedReason: Error | undefined;
      const sentIds: number[] = [];
      const exited = new Promise<number>((resolve) => { finishExit = resolve; });
      const acp = createAcp(() => undefined, (err) => { disconnectedReason = err; });
      await acp.start(async (_id, opts) => {
        emitStdout = opts!.onStdout!;
        return {
          write: async (chunk: string) => {
            const msg = JSON.parse(chunk);
            if (msg.method === "initialize") {
              opts?.onStdout?.(`${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 2 } })}\n`);
            } else if (typeof msg.id === "number") {
              sentIds.push(msg.id);
            }
          },
          end: async () => undefined,
          kill: async () => { killed++; finishExit(0); },
          exited,
        };
      }, "/tmp", { args: [], env: {} });
      return { acp, emitStdout, sentIds, getKilled: () => killed, getDisconnected: () => disconnectedReason };
    };

    const s1 = await startRawAcp();
    const keepAlive = s1.acp.call("session/prompt", { sessionId: "s-1" });
    await flush(5);
    emitOversized(s1.emitStdout, '{"jsonrpc":"2.0","method":"session/update","params":"', '"}');
    s1.emitStdout(`${JSON.stringify({ jsonrpc: "2.0", id: s1.sentIds[0], result: { stopReason: "end_turn" } })}\n`);
    expect(await keepAlive).toEqual({ stopReason: "end_turn" });

    const bigCall = s1.acp.call("session/prompt", { sessionId: "s-1" });
    const siblingCall = s1.acp.call("session/prompt", { sessionId: "s-2" });
    await flush(5);
    const [, bigId, siblingId] = s1.sentIds;
    emitOversized(s1.emitStdout, `{"jsonrpc":"2.0","id":${bigId},"result":"`, '"}');
    await expect(bigCall).rejects.toThrow(copy.error.responseTooLarge);
    s1.emitStdout(`${JSON.stringify({ jsonrpc: "2.0", id: siblingId, result: { stopReason: "end_turn" } })}\n`);
    expect(await siblingCall).toEqual({ stopReason: "end_turn" });
    await s1.acp.close();

    const s2 = await startRawAcp();
    const uncorrelatable = s2.acp.call("session/prompt", { sessionId: "s-3" });
    await flush(5);
    emitOversized(s2.emitStdout, '{"jsonrpc":"2.0","result":"', `","id":${s2.sentIds[0]}}`);
    await expect(uncorrelatable).rejects.toThrow(copy.error.responseTooLarge);
    await flush(10);
    expect([s2.acp.connected, s2.getKilled() > 0, s2.getDisconnected()?.message]).toEqual([false, true, copy.error.responseTooLarge]);
  });
});
