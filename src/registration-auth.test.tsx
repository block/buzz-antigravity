import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Account } from "./account";
import { copy } from "./copy";
import manifestJson from "../manifest.json";
import { apply, inject } from "./index";
import { attachmentText, imageMimeType, isSlashCommand, notSavedLine, promptAttachments, resourceMimeType, savedLine } from "./prompt";
import { classifyErrorText, classifyProcessExit, isCrashLogDiskFull, isCrashLogKeyringNetworkError, isDiskFullText, isFinishedReply, parseSessionLog, providerFailureMessage, safeAuthReason, stripAnsi } from "./provider-error";
import { launchFailureMessage } from "./readiness";
import { Runtime } from "./runtime";
import { createStore } from "./config";
import {
  ACTIVITY_KEY, type AnyRec, AUTH_KEY, createBuzzHost, createMemoryAgentStore, DEFAULT_AUTH, DEFAULT_OFFERED,
  enc, endTurn, flush, gate, INSTALL_KEY, MODELS_KEY, onPrompt, resetDomEnv, seedSignedIn, SIGNED_IN_KEY, toolCall, toolUpd, upd, useFakeClock, waitForDom, withHost, withNavigator,
} from "../test/harness.test-utils";

const VALID_URL = "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.26-1/darwin-arm/cli_mac_arm64.tar.gz";
const VALID_SHA = "a".repeat(128);
const AMBIENT_NULL = "GOOGLE_API_KEY GOOGLE_CLOUD_PROJECT GOOGLE_CLOUD_LOCATION GOOGLE_CLOUD_QUOTA_PROJECT GOOGLE_GENAI_USE_VERTEXAI GCLOUD_PROJECT CLOUDSDK_CORE_PROJECT AGY_ACP_CCPA_PROJECT AGY_ACP_ENABLE_OAUTH BROWSER ELECTRON_RUN_AS_NODE CHROME_CRASHPAD_PIPE_NAME".split(" ");
const cKey = (a: string, c: string) => `${ACTIVITY_KEY}/${encodeURIComponent(a)}/${encodeURIComponent(c)}`;
const sKey = (a: string, c: string) => `com.squareup.antigravity.v1/${encodeURIComponent(a)}/session/${c}`;
const uKey = (a: string, id: string) => `com.squareup.antigravity.v1/${encodeURIComponent(a)}/usage/${id}`;
const savedRow = (id: string, key = "chan-1/root-1", extra: AnyRec = {}) => JSON.stringify({ id, key, cwd: "/workspace", identity: JSON.stringify(["gemini-api-key", "", "", "~/.buzz"]), at: 100, defaults: {}, ...extra });
const actRow = (a: string, k: string, at: number, q: string) => JSON.stringify([[a, { key: k, where: "#w", conversation: true, at }, [{ id: `t-${q}`, at, asked: q, outcome: "done", steps: [] }]]]);
const usageRow = (id: string, obs: AnyRec[], usd?: number) => JSON.stringify({ id, revision: "r", startedAt: 1, lastAt: obs.at(-1)?.at ?? 1, ...(usd !== undefined && { usd }), gaps: [], observations: obs });
const usageOf = (h: AnyRec) => h.type.usage({ key: "owner/agent", config: h.defaultConfig() }, { since: 0, signal: new AbortController().signal });
const signedStore = (extra: Record<string, string> = {}) => createMemoryAgentStore({ [AUTH_KEY]: JSON.stringify(DEFAULT_AUTH), [SIGNED_IN_KEY]: JSON.stringify(DEFAULT_AUTH), [MODELS_KEY]: JSON.stringify({ auth: DEFAULT_AUTH, ...DEFAULT_OFFERED }), ...extra });
const mkView = (store: ReturnType<typeof createMemoryAgentStore>, o: { failRead?: () => boolean; onSet?: (k: string, v: string | null) => Promise<void> } = {}) => {
  const local = new Map(store.map);
  return {
    keys: () => [...local.keys()], get: (k: string) => local.get(k) ?? null, scan: async (p: string) => store.scan(p),
    read: async (k: string) => { if (o.failRead?.()) throw new Error("read failed"); return store.map.get(k) ?? null; },
    set: async (k: string, v: string | null) => { if (o.onSet) await o.onSet(k, v); if (v === null) local.delete(k); else local.set(k, v); await store.set(k, v); },
    add: async (k: string, v: string) => { const out = await store.add(k, v); local.set(k, out); return out; },
  };
};

afterEach(() => { cleanup(); resetDomEnv(); });

describe("registration, capabilities, config, auth & readiness", () => {
  it("gates registration on prerequisites, validates manifest contract, and skips Windows only", () => {
    const manifest = manifestJson as { minBuzzVersion?: string; host?: { processes?: { id: string; program: string; agentEnv?: boolean }[] } };
    expect(manifest.minBuzzVersion).toBe("1.0.22");
    expect(manifest.host?.processes?.find((p) => p.id === "agy")?.agentEnv).toBe(true);
    expect(manifest.host?.processes?.find((p) => p.id === "install")?.agentEnv).toBeUndefined();
    expect(inject).toEqual(["react", "agents", "host", "navigation"]);
    for (const o of [{ omitKit: true }, { omitSpawn: true }, { omitServeMcp: true }, { omitResolveDirectory: true }, { readFile: false }, { omitDispatchHook: true }, { omitAgentStorage: true }, { omitUi: true }, { omitAgentsUi: true }]) {
      expect(createBuzzHost(apply, o).registered).toHaveLength(0);
    }
    for (const nav of [{ platform: "Win32" }, { platform: "Windows" }, { userAgentData: { platform: "Windows" }, platform: "MacIntel" }, { platform: "", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }]) withNavigator(nav, () => expect(createBuzzHost(apply).registered).toHaveLength(0));
    for (const nav of [{ platform: "MacIntel" }, { platform: "Linux x86_64" }, undefined]) withNavigator(nav, () => { const h = createBuzzHost(apply); expect(h.registered).toHaveLength(1); h.unload(); });
  });

  it("exposes metadata, harness capability flags, optional host gates & stops processes on unload", async () => {
    await withHost(apply, { omitProbeDirectory: true }, (h) => {
      expect([h.type.id, h.type.timeoutMs, h.type.conversationAddsAttention]).toEqual(["antigravity", 120_000, true]);
      expect(h.type.skillFolders).toEqual(["~/.gemini/config/skills", "~/.gemini/antigravity-cli/skills", "~/.agents/skills"]);
      expect([h.type.conversationFolders, h.type.turnFolderFallback, h.type.supportsGuardedWake, typeof h.type.readFile]).toEqual([true, undefined, undefined, "function"]);
      expect(render(React.createElement(h.type.icon, { size: 20 })).container.querySelector("svg")).not.toBeNull();
    });
    await withHost(apply, { omitResolveConversationFolder: true }, (h) => {
      expect(h.type.turnFolderFallback).toBeUndefined();
    });

    seedSignedIn();
    const spawned = gate<void>();
    const h = createBuzzHost(apply, { conversationFolder: () => "/repo", supportsGuardedWake: true, agyOptions: { hold: true }, onSpawn: async () => (spawned.resolve(), null) });
    expect([h.type.conversationFolders, h.type.turnFolderFallback, h.type.supportsGuardedWake, typeof h.type.readFile]).toEqual([true, true, true, "function"]);
    expect(document.head.querySelector('style[data-plugin="com.squareup.antigravity"]')).not.toBeNull();
    const d = h.makeDelivery("hold"), p = h.type.run(d.delivery);
    await spawned.promise; await flush();
    h.unload();
    expect(document.head.querySelector('style[data-plugin="com.squareup.antigravity"]')).toBeNull();
    await flush();
    expect(h.agy.spawns.some((s) => s.killed > 0 || s.ended > 0)).toBe(true);
    await p.then(() => undefined, () => undefined);
  });

  it("prunes Activity only on ready + 0 memberships and restarts on workspace change", async () => {
    seedSignedIn();
    await withHost(apply, { snapshot: { status: "loading", running: [] }, memberships: { "owner/gone": [{ relay: "home", connected: true }] } }, async (h) => {
      await h.runTurn("hi", { agent: { key: "owner/gone", pubkey: "owner/gone" } });
      await flush();
      h.memberships.delete("owner/gone");
      h.emitDirectory({ status: "error", running: [] }); await flush(); expect(h.activityText()).toContain("owner/gone");
      h.emitDirectory({ status: "ready", running: [] }); await flush(); expect(h.activityText()).not.toContain("owner/gone");
      await h.runTurn("w", { agent: { key: "owner/mover", pubkey: "owner/mover" }, config: { workspace: "/repo-a" } });
      const before = h.agy.spawns.length;
      h.emitDirectory({ status: "ready", running: [{ key: "owner/mover", name: "Clover", type: "com.squareup.antigravity/antigravity", config: { workspace: "/repo-b", model: "gemini-fast", effort: "", instructions: "", scope: "thread" } }] });
      await flush(); await h.runTurn("w2", { agent: { key: "owner/mover", pubkey: "owner/mover" }, config: { workspace: "/repo-b" } });
      expect(h.agy.spawns.length).toBeGreaterThan(before);
    });
  });

  it("covers config, readModelSettings, models/sessions/controls, retire, readFile & runOnce wake usage", async () => {
    seedSignedIn();
    await withHost(apply, { files: { "/workspace/a.txt": enc("ok") } }, async (h) => {
      const defs = h.defaultConfig();
      expect(defs).toEqual({ model: "", effort: "", workspace: "~/.buzz", instructions: "", scope: "thread" });
      expect(Object.keys(h.type.syncedSettings.schema).sort()).toEqual(["effort", "model", "scope"]);
      expect(h.type.syncedSettings.withSynced({ ...defs, workspace: "/keep" }, { model: "gemini-fast", workspace: "/evil" }).workspace).toBe("/keep");
      expect(h.type.exportShared({ ...defs, model: "gemini-deep", workspace: "/secret" })).toEqual({ runtime: "antigravity", model: "gemini-deep" });
      expect([h.type.importShared({ runtime: "antigravity", model: "gemini-fast" })?.workspace, h.type.importShared({ runtime: "other", model: "x" })]).toEqual(["~/.buzz", undefined]);
      const adopted = h.type.adopt({ instructions: "Be crisp", workspace: "/repo", sessionScope: "channel" }, defs);
      expect([h.type.carry(adopted), h.type.carry(defs), h.type.summary({ config: defs }), h.type.models({ config: defs }).current]).toEqual([{ instructions: "Be crisp", workspace: "/repo", sessionScope: "channel" }, {}, "Antigravity default", "agy:default"]);
      expect(h.type.readModelSettings({ ...defs, model: "gemini-fast", effort: "high" }, { execution: "local" }).model.resolved).toEqual({ value: "gemini-fast", source: "configured" });
      expect(h.type.readModelSettings(defs, { execution: "remote" }).model.resolved).toEqual({ unavailable: "remote" });

      const agent = { key: "owner/agent", config: defs };
      expect((await h.type.runOnce(h.makeStandaloneTurn("cron", { key: "cron-health" }).turn)).ok).toBe(true);
      const rows = await h.type.usage(agent, { since: 0, signal: new AbortController().signal });
      expect(rows.some((r: { wake?: string }) => r.wake === "cron-health")).toBe(true);

      await h.runTurn("hi"); expect(h.type.sessions.list("owner/agent").length).toBeGreaterThan(0);
      await h.type.sessionControls.run(agent, { channelId: "chan-1", root: "root-1" }, "new");
      await flush();
      expect(h.activityText()).toContain("hi");
      expect(new TextDecoder().decode(await h.type.readFile(agent, "a.txt", new AbortController().signal))).toBe("ok");
      await expect(h.type.readFile({ key: "owner/agent", config: { ...defs, workspace: "rel/bad" } }, "a.txt", new AbortController().signal)).rejects.toThrow(/Workspace/);
      await h.type.retire("owner/agent"); expect(h.agy.spawns.some((s) => s.killed > 0 || s.ended > 0)).toBe(true);
    });
  });

  it("migrates localStorage into per-conversation ctx.agents.storage, merges turns & enforces limits", async () => {
    seedSignedIn(localStorage, DEFAULT_AUTH, DEFAULT_OFFERED);
    const migSid = "11111111-1111-4111-8111-000000000042", natSid = "11111111-1111-4111-8111-000000000099", staleSid = "11111111-1111-4111-8111-000000000011";
    const legacyBlob = actRow("owner/legacy", "c0/r0", 10, "old"), sk0 = sKey("owner/agent", "chan-1/root-1"), uk0 = uKey("owner/agent", migSid);
    localStorage.setItem(ACTIVITY_KEY, legacyBlob); localStorage.setItem(INSTALL_KEY, JSON.stringify({ version: "1.5.20", installedAt: 1700000000000 }));
    localStorage.setItem(sk0, savedRow(migSid)); localStorage.setItem(uk0, usageRow(migSid, [{ at: 100, model: "gemini-fast", tokens: { input: 9 } }], 0.1));
    const failStore = createMemoryAgentStore(), fail = async () => { throw new Error("disk full"); };
    const liveMembers = { "owner/agent": [{ relay: "home", connected: true }], "owner/legacy": [{ relay: "home", connected: true }] };
    await withHost(apply, { agentStorage: { ...failStore, set: fail, add: fail }, memberships: liveMembers }, async (h) => {
      await h.type.provider.check(); h.type.sessions.list("owner/agent");
      const [turnRes, failU] = [await h.runTurn("fallback-legacy"), await usageOf(h)]; await flush(20);
      expect([turnRes.ok, h.agy.frames.some((f) => f.method === "session/resume" && f.params.sessionId === migSid), failU.some((r: AnyRec) => r.id === migSid && r.observations[0]?.tokens?.input === 9)]).toEqual([true, true, true]);
    });
    expect([ACTIVITY_KEY, AUTH_KEY, SIGNED_IN_KEY, INSTALL_KEY, sk0, uk0].map((k) => localStorage.getItem(k) !== null)).toEqual([true, true, true, true, true, true]);
    expect(localStorage.getItem(ACTIVITY_KEY)).toBe(legacyBlob);
    const bb1Key = sKey("owner/agent", "c-bb1/r1"), scanSid = "11111111-1111-4111-8111-000000000033", ukScan = uKey("owner/agent", scanSid);
    localStorage.setItem(bb1Key, savedRow(staleSid, "c-bb1/r1", { at: 50 }));
    localStorage.setItem(ukScan, usageRow(scanSid, [{ at: 100, model: "gemini-fast", tokens: { input: 4 } }]));
    const store = createMemoryAgentStore({ [bb1Key]: savedRow(natSid, "c-bb1/r1", { at: 200 }) });
    const slowAdd = async (k: string, v: string) => { for (let i = 0; i < 3; i++) await Promise.resolve(); return store.add(k, v); };
    await withHost(apply, { agentStorage: { ...store, add: slowAdd, get: (k: string) => (k === bb1Key ? null : store.get(k)) }, memberships: liveMembers }, async (h) => {
      await h.type.provider.check(); await flush(20);
      expect([h.type.provider.snapshot().readiness, store.map.has(AUTH_KEY), store.map.has(SIGNED_IN_KEY), store.map.has(INSTALL_KEY)]).toEqual(["ready", true, true, true]);
      expect([AUTH_KEY, SIGNED_IN_KEY, MODELS_KEY, INSTALL_KEY].map((k) => localStorage.getItem(k))).toEqual([null, null, null, null]);
      await h.runTurn("stored"); await h.runTurn("bb1", { channelId: "c-bb1", root: "r1" });
      const uRows = await usageOf(h); await flush(20);
      expect(h.agy.frames.filter((f) => f.method === "session/resume").map((f) => f.params.sessionId)).toEqual([migSid, natSid]);
      expect([uRows.find((r: AnyRec) => r.id === migSid)?.observations?.map((o: AnyRec) => o.tokens.input), uRows.find((r: AnyRec) => r.id === scanSid)?.observations?.[0]?.tokens?.input, store.map.has(uk0), localStorage.getItem(uk0), localStorage.getItem(ukScan)]).toEqual([[9, 12], 4, true, null, null]);
      expect([store.map.has(cKey("owner/agent", "chan-1/root-1")), store.map.has(cKey("owner/legacy", "c0/r0")), store.map.has(ACTIVITY_KEY), localStorage.getItem(ACTIVITY_KEY), localStorage.getItem(sk0), localStorage.getItem(bb1Key), JSON.parse(store.map.get(bb1Key)!).id]).toEqual([true, true, false, null, null, null, natSid]);
    });

    let dropRead = false;
    const sharedMembers = { "owner/alpha": [{ relay: "home", connected: true }], "owner/beta": [{ relay: "home", connected: true }] };
    const hA = createBuzzHost(apply, { agentStorage: mkView(store, { failRead: () => dropRead }), memberships: { ...sharedMembers, "owner/legacy": [{ relay: "home", connected: true }] } });
    const hB = createBuzzHost(apply, { agentStorage: mkView(store), memberships: sharedMembers });
    try {
      await hA.runTurn("from-a", { agent: { key: "owner/alpha", pubkey: "owner/alpha" }, channelId: "ca", root: "r1" });
      await hB.runTurn("from-b", { agent: { key: "owner/beta", pubkey: "owner/beta" }, channelId: "cb", root: "r1" });
      await hB.runTurn("same-convo-b", { agent: { key: "owner/alpha", pubkey: "owner/alpha" }, channelId: "ca", root: "r1" });
      hB.emitDirectory({ status: "ready", running: [] }); dropRead = true;
      await hA.runTurn("while-read-fails", { agent: { key: "owner/alpha", pubkey: "owner/alpha" }, channelId: "ca", root: "r1" });
      await flush(20); expect(store.map.get(cKey("owner/alpha", "ca/r1")) ?? "").toContain("same-convo-b");
      dropRead = false; hA.unload(); await flush(30);
      const merged = store.map.get(cKey("owner/alpha", "ca/r1")) ?? "";
      expect([merged.includes("from-a"), merged.includes("same-convo-b"), merged.includes("while-read-fails"), (store.map.get(cKey("owner/beta", "cb/r1")) ?? "").includes("from-b"), store.map.has(cKey("owner/legacy", "c0/r0"))]).toEqual([true, true, true, true, false]);
    } finally { hA.unload(); hB.unload(); }
  });

  it("enforces shared-store invariants across usage, activity & sessions", async () => {
    let t = 0; const st2 = signedStore();
    await withHost(apply, { agentStorage: mkView(st2), agyOptions: { onFrame: onPrompt((f, ctx) => { upd(ctx, f.params.sessionId, { sessionUpdate: "usage_update", cost: { currency: "USD", amount: ++t === 1 ? 0.1 : 0.55 } }); endTurn(ctx, f, { usage: { inputTokens: t === 1 ? 10 : 7 } }); }) } }, async (h) => {
      await h.runTurn("u1"); await usageOf(h);
      const sid = [...h.agy.sessions.keys()][0];
      st2.map.set(uKey("owner/agent", sid), usageRow(sid, [{ at: 100, model: "gemini-fast", tokens: { input: 50 } }], 0.4));
      await h.runTurn("u2"); const rows = await usageOf(h);
      expect(rows[0].observations.map((o: AnyRec) => o.tokens.input)).toEqual([50, 7]);
      expect(rows[0].observations[1].cost.usd).toBeCloseTo(0.15);
    });
    const sa = "11111111-1111-4111-8111-0000000000a1", sb = "11111111-1111-4111-8111-0000000000b1", sBeta = "11111111-1111-4111-8111-0000000000b2";
    const st3 = signedStore({
      [sKey("owner/agent", "ca/r1")]: savedRow(sa, "ca/r1"), [sKey("owner/agent", "cb/r1")]: savedRow(sb, "cb/r1"),
      [uKey("owner/agent", sa)]: usageRow(sa, Array.from({ length: 1023 }, (_, i) => ({ at: i + 1, model: "gemini-fast", tokens: { input: 1 } }))),
      [uKey("owner/agent", sb)]: usageRow(sb, [{ at: 500, model: "gemini-fast", tokens: { input: 2 } }]),
      [uKey("owner/beta", sBeta)]: usageRow(sBeta, Array.from({ length: 500 }, (_, i) => ({ at: i + 10, model: "gemini-fast", tokens: { input: 3 } }))),
    });
    let keyScans = 0;
    const countedSt3 = { ...st3, keys: () => (++keyScans, st3.keys()) };
    await withHost(apply, { agentStorage: countedSt3, agyOptions: { hold: true } }, async (h) => {
      const da = h.makeDelivery("a", { channelId: "ca", root: "r1" }), db = h.makeDelivery("b", { channelId: "cb", root: "r1" });
      const pa = h.type.run(da.delivery), pb = h.type.run(db.delivery); await h.agy.waitForPrompt(2);
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 777 } });
      h.agy.spawns[1].releaseNextPrompt({ stopReason: "end_turn", usage: { inputTokens: 888 } });
      await Promise.all([pa, pb, da.done(), db.done()]);
      const rows = await usageOf(h);
      const betaRows = await h.type.usage({ key: "owner/beta", config: h.defaultConfig() }, { since: 0, signal: new AbortController().signal });
      expect([
        rows.reduce((n: number, r: AnyRec) => n + r.observations.length, 0),
        rows.map((r: AnyRec) => r.observations.at(-1).tokens.input).sort((a: number, b: number) => a - b),
        betaRows.reduce((n: number, r: AnyRec) => n + r.observations.length, 0),
      ]).toEqual([1024, [777, 888], 500]);

      const scansBefore = keyScans;
      const firstList = h.type.sessions.list("owner/agent");
      const secondList = h.type.sessions.list("owner/agent");
      expect([keyScans - scansBefore, firstList.length, secondList.length]).toEqual([1, 2, 2]);
      await st3.set(sKey("owner/agent", "cc/r1"), savedRow("11111111-1111-4111-8111-0000000000c1", "cc/r1", { at: 999 }));
      expect([h.type.sessions.list("owner/agent").length, keyScans - scansBefore]).toEqual([3, 2]);
    });
    await withHost(apply, { agentStorage: st3 }, async (h) => {
      const [alphaRows, betaRows] = await Promise.all([
        usageOf(h),
        h.type.usage({ key: "owner/beta", config: h.defaultConfig() }, { since: 0, signal: new AbortController().signal }),
      ]);
      expect([alphaRows.reduce((n: number, r: AnyRec) => n + r.observations.length, 0), betaRows.reduce((n: number, r: AnyRec) => n + r.observations.length, 0)]).toEqual([1024, 500]);
    });
    const st4 = signedStore(), hit4 = gate<void>(), rel4 = gate<void>(); let g4 = false;
    const h4 = createBuzzHost(apply, { agentStorage: mkView(st4, { onSet: async (k) => { if (!g4 && k === cKey("owner/agent", "chan-1/root-1")) { g4 = true; hit4.resolve(); await rel4.promise; } } }), agyOptions: { hold: true } });
    const d4 = h4.makeDelivery("hi"), p4 = h4.type.run(d4.delivery); await Promise.all([hit4.promise, h4.agy.waitForPrompt(1)]);
    upd(h4.agy.spawns[0], h4.agy.promptFrames[0].params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "streamed-bb4" } });
    rel4.resolve(); await flush(20); h4.unload(); await flush(20);
    expect(st4.map.get(cKey("owner/agent", "chan-1/root-1")) ?? "").toContain("streamed-bb4");
    await Promise.all([p4, d4.done()]).then(() => undefined, () => undefined);
    const oldK = cKey("owner/agent", "c-0/r"), st5 = signedStore(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [cKey("owner/agent", `c-${i}/r`), actRow("owner/agent", `c-${i}/r`, 1000 + i, `q-${i}`)])));
    const rmHit = gate<void>(), rmRel = gate<void>(); let g5 = false;
    await withHost(apply, { agentStorage: mkView(st5, { onSet: async (k, v) => { if (!g5 && k === oldK && v === null) { g5 = true; rmHit.resolve(); await rmRel.promise; } } }) }, async (h) => {
      const t31 = h.runTurn("c30", { channelId: "c-30", root: "r" }); await rmHit.promise;
      const dOld = h.makeDelivery("revived-bb5", { channelId: "c-0", root: "r" }), pOld = h.type.run(dOld.delivery);
      await flush(10); rmRel.resolve(); await Promise.all([t31, pOld, dOld.done()]); await flush(30);
      expect(st5.map.get(oldK) ?? "").toContain("revived-bb5");
      render(React.createElement(h.type.tabs.find((x: AnyRec) => x.id === "activity").component, { agent: { key: "owner/agent", pubkey: "a".repeat(64), name: "Clover", config: h.defaultConfig() }, conversation: { channelId: "c-0", rootId: "r" } }));
      expect([/No Antigravity session here yet/i.test(document.body.textContent ?? ""), screen.getByRole("button", { name: /^View transcript: work$/i }) !== null]).toEqual([false, true]); cleanup();
    });
    const st6 = signedStore(), v6 = mkView(st6), remK = cKey("owner/remote-gone", "c/r");
    st6.map.set(remK, actRow("owner/remote-gone", "c/r", 10, "x"));
    await withHost(apply, { agentStorage: v6, snapshot: { status: "loading", running: [] }, memberships: { "owner/agent": [{ relay: "home", connected: true }] } }, async (h) => {
      h.emitDirectory({ status: "ready", running: [] }); await flush(20); expect(st6.map.has(remK)).toBe(false);
    });
    const st7 = signedStore();
    await withHost(apply, { agentStorage: mkView(st7, { onSet: async (k, v) => { if (v === null && k.includes("/session/")) throw new Error("locked"); } }) }, async (h) => {
      await h.runTurn("t1");
      await expect(h.type.sessionControls.run({ key: "owner/agent", config: h.defaultConfig() }, { channelId: "chan-1", root: "root-1" }, "new")).rejects.toThrow(/clear the saved Antigravity session/i);
      await h.runTurn("t2"); await flush(20);
      expect([JSON.parse(st7.map.get(cKey("owner/agent", "chan-1/root-1")) ?? "[]")[0][2][1].newSession, h.agy.frames.some((f) => f.method === "session/resume")]).toEqual([undefined, true]);
    });
    const st8 = signedStore(), cursors: (string | undefined)[] = [];
    await withHost(apply, { agentStorage: mkView(st8), kitOverrides: { turnPrompt: async (d: AnyRec, _p: AnyRec, op: AnyRec) => (cursors.push(op?.cursor), { text: d.trigger?.event?.content ?? "", cursor: `cur:${cursors.length}`, restore: () => {} }) } }, async (h) => {
      await h.runTurn("s1"); const sk = sKey("owner/agent", "chan-1/root-1"), remSid = "11111111-1111-4111-8111-000000000099";
      st8.map.delete(sk); await h.runTurn("s2");
      st8.map.set(sk, savedRow(remSid, "chan-1/root-1", { cursor: "cur:remote", at: Date.now() })); await h.runTurn("s3");
      expect([h.agy.frames.filter((f) => f.method === "session/close").length, h.agy.frames.filter((f) => f.method === "session/new").length, h.agy.frames.find((f) => f.method === "session/resume")?.params.sessionId, cursors.at(-1)]).toEqual([2, 2, remSid, "cur:remote"]);
    });
  });

  it.each([
    { auth: { method: "oauth-personal", project: "", location: "" }, gac: null, key: null, prof: "/home/tester/.local/state/buzz-antigravity\n/etc/ssl/ca.crt\nen_US.UTF-8", lc: "en_US.UTF-8" },
    { auth: { method: "gemini-api-key", project: "", location: "" }, gac: null, key: "AIza-SECRET-NO-PERSIST", prof: "/home/tester/.local/state/buzz-antigravity\n/etc/ssl/ca.crt\nen_US.UTF-8", lc: "en_US.UTF-8" },
    { auth: { method: "agent-platform", project: "my-proj", location: "us-central1" }, gac: undefined, key: null, prof: "/home/tester/.local/state/buzz-antigravity\n/etc/ssl/ca.crt", lc: undefined },
    { auth: { method: "oauth-business", project: "ent-proj", location: "global" }, gac: null, key: null, prof: "/home/tester/.local/state/buzz-antigravity\n/etc/ssl/ca.crt\nen_US.UTF-8", lc: "en_US.UTF-8" },
  ])("scrubs ambient env for $auth.method without persisting secrets", async ({ auth, gac, key, prof, lc }) => {
    const secret = "AIza-SECRET-NO-PERSIST";
    seedSignedIn(localStorage, auth);
    await withHost(apply, { shellKey: secret, commandHandlers: { profile: async () => prof } }, async (h) => {
      await h.runTurn("env");
      const env = h.agy.spawns[0].env;
      expect([env.GEMINI_API_KEY, env.GOOGLE_APPLICATION_CREDENTIALS, env.SSL_CERT_FILE, env.LC_CTYPE, env.AGY_ACP_FORCE_FILE_STORAGE, env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE]).toEqual([key, gac, "/etc/ssl/ca.crt", lc, "1", "1"]);
      expect([h.agy.spawns[0].secrets, h.agy.spawns[0].envAgent, !!h.agy.spawns[0].makeRoom?.signal]).toEqual([["agent-env"], "a".repeat(64), true]);
      for (const name of AMBIENT_NULL) expect(env[name]).toBeNull();
      await flush();
      expect((h.store.get(AUTH_KEY) ?? "") + h.activityText() + JSON.stringify(h.agy.frames)).not.toContain(secret);
    });
  });

  it("discovers efforts via helper profile, handles corrupt storage, /logout & -32000", async () => {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ method: "unknown-method", project: "", location: "" }));
    localStorage.setItem(MODELS_KEY, "{bad");
    const removed: string[] = [];
    await withHost(apply, { commandHandlers: { "setup-folder": async (i) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-PrObE123\n" : i?.startsWith("remove\n") ? (removed.push(i), "") : "") } }, async (h) => {
      await h.type.provider.check();
      expect([h.type.provider.snapshot().readiness, typeof h.type.provider.attentionAction, h.commands.some((c) => c.id === "setup-folder" && c.input === "sweep\n")]).toEqual(["attention", "function", true]);

      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      await h.waitForProvider((s) => s.readiness === "ready"); await flush();

      const args = h.agy.spawns[0].args;
      expect([args.some((a: string) => a.endsWith("-helper")), removed.some((r) => r.includes("PrObE123"))]).toEqual([true, true]);
      expect([h.agy.spawns[0].secrets, h.agy.spawns[0].envAgent, h.agy.spawns[0].makeRoom]).toEqual([undefined, undefined, undefined]);
      expect(args[args.indexOf("--app-data-dir") + 1]).toMatch(/^disposable\/[0-9a-f-]{36}$/);

      await h.runTurn("/logout", { senderPubkey: "stranger" });
      expect(h.replies.join("\n")).toMatch(/owner/i);
      await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
      expect(h.type.provider.snapshot().readiness).toBe("attention");

      seedSignedIn();
      await withHost(apply, { agyOptions: { authError: { code: -32000, message: "Auth required" } } }, async (ha) => {
        const d1 = ha.makeDelivery("m1", { root: "r1" }), d2 = ha.makeDelivery("m2", { root: "r2" });
        await Promise.all([ha.type.run(d1.delivery), ha.type.run(d2.delivery)]);
        await Promise.all([d1.done(), d2.done()]);
        expect(ha.replyOptions.filter((o) => o?.notifyOwner)).toHaveLength(1);
      });
    });
  });

  it("prefers ProcessExited(137) over corrupt stdout within EXIT_GRACE_MS", async () => {
    const clock = useFakeClock();
    try {
      await withHost(apply, {
        agyOptions: { onFrame: (f: { method?: string }, ctx: { emitRaw: (s: string) => void; exit: (c: number) => void }) => (f.method === "initialize" ? (ctx.emitRaw("{corrupt\n"), setTimeout(() => ctx.exit(137), 50), true) : false) },
      }, async (h) => {
        await h.type.provider.check();
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
        fireEvent.click(screen.getByRole("button", { name: /connect/i }));
        await h.agy.waitForFrame((f) => f.method === "initialize");
        await act(async () => { await clock.advance(300); });
        await waitForDom(() => /with code 137|couldn't sign in|could not/i.test(document.body.textContent ?? ""));
        expect(document.body.textContent).toMatch(/with code 137/);
      });
    } finally { clock.restore(); }
  });

  it("enforces MINIMUM_VERSION 1.5.1, 4-step install, IPv6 stderr & hourly update poll", async () => {
    seedSignedIn();
    localStorage.setItem(INSTALL_KEY, JSON.stringify({ version: "1.5.15", installedAt: 1700000000000 }));
    await withHost(apply, { agyOptions: { serverVersion: "v1.5.0" } }, async (h) => {
      await h.type.provider.check(); expect(h.agy.spawns).toHaveLength(0);
      await h.runTurn("v");
      expect(h.type.provider.snapshot().phase).toBe("outdated");
      expect(h.type.provider.snapshot().attentionDescription).toMatch(/1\.5\.0.*too old/i);
      expect(JSON.parse(h.store.get(INSTALL_KEY) ?? "{}").installedAt).toBe(1700000000000);
    });

    const steps: string[] = [];
    let installed = false;
    const proc = (code = 0) => ({ write: async () => {}, end: async () => {}, kill: async () => {}, exited: Promise.resolve(code) });
    const hInst = createBuzzHost(apply, {
      commandHandlers: { "agy-check": async () => (installed ? "/home/tester/.local/bin/agy\n" : null) },
      onSpawn: async (id: string, o: { args?: string[]; onStdout?: (s: string) => void }) => {
        if (id !== "install") return null;
        const m = o.args?.[0] ?? ""; steps.push(m);
        if (m === "stage") { o.onStdout?.("/home/tester/.local/bin/.agy-install.Ab12Cd\n"); return proc(); }
        if (m === "verify") return hInst.agy.spawn("agy", { ...o, args: o.args?.slice(2) });
        if (m === "activate") installed = true;
        return proc();
      },
    });
    try {
      await hInst.type.provider.check(); expect(hInst.type.provider.snapshot().phase).toBe("missing");
      render(React.createElement(hInst.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /Install Antigravity/i })); await flush(60);
      expect([steps, hInst.type.provider.snapshot().phase]).toEqual([["stage", "verify", "activate"], "ready"]);
    } finally { hInst.unload(); cleanup(); }

    for (const [errLine, match] of [
      ["\u001b[31mAF_INET6 enforce_kernel_ipv6_support failed\u001b[0m\n", /IPv6/i],
      ["\u001b[31merror while loading shared libraries: libstdc++.so.6: cannot open shared object file\u001b[0m\n", /required system library \(libstdc\+\+\.so\.6\)/],
    ] as const) {
      await withHost(apply, {
        present: false,
        onSpawn: async (id: string, o: AnyRec) => (id !== "install" ? null : o.args?.[0] === "stage" ? (o.onStdout?.("/home/tester/.local/bin/.agy-install.Ab12Cd\n"), proc()) : o.args?.[0] === "verify" ? (o.onStderr?.(errLine), proc(1)) : proc()),
      }, async (h) => {
        await h.type.provider.check(); render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /Install Antigravity/i })); await flush(60);
        expect(document.body.textContent).toMatch(match); expect(document.body.textContent).not.toContain("\u001b[");
      });
      cleanup();
    }

    const clock = useFakeClock();
    try {
      let rel = 0;
      localStorage.setItem(INSTALL_KEY, JSON.stringify({ version: "1.5.20", installedAt: clock.now() - 86_400_000 }));
      seedSignedIn();
      await withHost(apply, { commandHandlers: { release: async () => (++rel, `darwin_arm64\n${JSON.stringify({ version: "1.5.26", url: VALID_URL, sha512: VALID_SHA })}\n`) } }, async (h) => {
        await h.type.provider.check(); await flush(20);
        const before = rel;
        await clock.advance(3_601_000);
        await h.type.provider.check(); await flush(20);
        expect(rel).toBeGreaterThan(before);
        expect(h.type.provider.snapshot().readiness).toBe("ready");
      });
    } finally { clock.restore(); }
  });

  it("closes quiet warm slots on in-app update() only & redacts authenticate error detail", async () => {
    seedSignedIn(); localStorage.setItem(INSTALL_KEY, JSON.stringify({ version: "1.5.20", installedAt: Date.now() - 86_400_000 }));
    const proc = (code = 0) => ({ write: async () => {}, end: async () => {}, kill: async () => {}, exited: Promise.resolve(code) });
    const askHit = gate<void>(), askRelease = gate<void>();
    const hUpd = createBuzzHost(apply, {
      supportsGuardedWake: true,
      agyOptions: {
        serverVersion: "1.5.25",
        onFrame: onPrompt((f, ctx) => {
          const p = JSON.stringify(f.params);
          if (p.includes("live-bg")) toolCall(ctx, f.params.sessionId, "sc1", "schedule", { name: "schedule", status: "in_progress", rawInput: { DurationSeconds: 600, Prompt: "bg" } });
          if (p.includes("ask-bg")) toolCall(ctx, f.params.sessionId, "q1", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Keep?", options: ["Yes"] }] } });
          if (p.includes("ask-inflight")) {
            askHit.resolve();
            void askRelease.promise.then(() => { toolCall(ctx, f.params.sessionId, "q2", "Run ask_question", { name: "ask_question", status: "pending", rawInput: { questions: [{ question: "Finish?", options: ["Yes"] }] } }); endTurn(ctx, f); });
            return;
          }
          if (p.includes("answer-yes")) toolUpd(ctx, f.params.sessionId, "q2", "completed", { name: "ask_question", title: "Run ask_question" });
          endTurn(ctx, f);
        }),
      },
      onSpawn: async (id: string, o: AnyRec) => (id !== "install" ? null : o.args?.[0] === "stage" ? (o.onStdout?.("/home/tester/.local/bin/.agy-install.Ab12Cd\n"), proc()) : o.args?.[0] === "verify" ? (hUpd.agy.state.serverVersion = "1.5.28", hUpd.agy.spawn("agy", { ...o, args: o.args?.slice(2) })) : proc()),
    });
    try {
      await hUpd.type.provider.check(); await hUpd.waitForProvider((s) => s.update?.status === "available");
      await hUpd.runTurn("quiet-bg", { channelId: "c-q", root: "r1" }); await hUpd.runTurn("live-bg", { channelId: "c-l", root: "r2" }); await hUpd.runTurn("ask-bg", { channelId: "c-a", root: "r3" });
      const inflight = hUpd.runTurn("ask-inflight", { channelId: "c-f", root: "r4" }); await askHit.promise;
      const askSpawn = hUpd.agy.spawns.at(-1)!;
      expect([hUpd.type.provider.snapshot().version, hUpd.agy.spawns[0].killed + hUpd.agy.spawns[0].ended]).toEqual(["1.5.25", 0]);
      render(React.createElement(hUpd.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /Update to 1\.5\.28/i }));
      await hUpd.waitForProvider((s) => s.update?.status === "up-to-date");
      askRelease.resolve(); expect((await inflight).ok).toBe(true); await flush(20);
      expect([hUpd.agy.spawns[0].killed + hUpd.agy.spawns[0].ended > 0, hUpd.agy.spawns[1].killed + hUpd.agy.spawns[1].ended, hUpd.agy.spawns[2].killed + hUpd.agy.spawns[2].ended, askSpawn.killed + askSpawn.ended]).toEqual([true, 0, 0, 0]);
      hUpd.emitDirectory({ status: "ready", running: [{ key: "owner/agent", name: "Clover", type: "com.squareup.antigravity/antigravity", config: hUpd.defaultConfig() }] });
      const beforeLive = hUpd.agy.spawns.length;
      const compactAgent = { key: "owner/agent", pubkey: "a".repeat(64), relay: "wss://buzz.example", config: hUpd.defaultConfig() };
      await expect(hUpd.type.sessionControls.run(compactAgent, { channelId: "c-l", root: "r2" }, "compact")).rejects.toThrow(/active turn to finish/i);
      expect([hUpd.agy.spawns.length, hUpd.agy.spawns[1].killed + hUpd.agy.spawns[1].ended]).toEqual([beforeLive, 0]);
      await expect(hUpd.type.sessionControls.run(compactAgent, { channelId: "c-a", root: "r3" }, "compact")).rejects.toThrow(/active turn to finish/i);
      expect([hUpd.agy.spawns.length, hUpd.agy.spawns[2].killed + hUpd.agy.spawns[2].ended]).toEqual([beforeLive, 0]);
      expect((await hUpd.runTurn("followup-live-retiring", { channelId: "c-l", root: "r2" })).ok).toBe(true);
      expect([hUpd.agy.spawns.length, hUpd.agy.spawns[1].killed + hUpd.agy.spawns[1].ended]).toEqual([beforeLive, 0]);
      expect((await hUpd.runTurn("Yes", { channelId: "c-a", root: "r3" })).ok).toBe(true);
      expect(hUpd.agy.spawns.length).toBe(beforeLive);
      const beforeAns = hUpd.agy.spawns.length;
      expect((await hUpd.runTurn("answer-yes", { channelId: "c-f", root: "r4" })).ok).toBe(true); await flush(20);
      expect([hUpd.agy.spawns.length, askSpawn.killed + askSpawn.ended > 0]).toEqual([beforeAns, true]);
      const before = hUpd.agy.spawns.length; await hUpd.runTurn("quiet-after", { channelId: "c-q", root: "r1" });
      expect(hUpd.agy.spawns.length).toBeGreaterThan(before);
    } finally { hUpd.unload(); cleanup(); }

    const authErr = { code: -32603, message: "Authentication failed", data: { detail: "upstream Bearer secret-jwt access_token=tok123 Cookie: SID=s1; HSID=s2\nrefresh_token%253D1%252F%252F0gRefTok" } };
    await withHost(apply, { agyOptions: { authError: authErr } }, async (h) => {
      const res = await h.runTurn("auth-detail"), out = h.replies.join("\n") + (res.error ?? "");
      expect([res.ok, /buzz:\/\/settings/.test(out), /upstream|secret-jwt|tok123|SID=|HSID=|0gRefTok|Cookie/.test(out)]).toEqual([false, true, false]);
    });
    localStorage.clear();
    await withHost(apply, { agyOptions: { authError: authErr } }, async (h) => {
      await h.type.provider.check(); render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      await waitForDom(() => /upstream Bearer \[REDACTED\]/i.test(document.body.textContent ?? ""));
      const text = document.body.textContent ?? "";
      expect([/access_token=\[REDACTED\]/.test(text), /Cookie: \[REDACTED\]/.test(text), /secret-jwt|tok123|SID=s1|HSID=s2|0gRefTok/.test(text)]).toEqual([true, true, false]);
    });
  });

  it("serializes disposable and unbound session drop cleanup with sign-out logout", async () => {
    seedSignedIn(localStorage, { method: "oauth-business", project: "my-proj", location: "us-central1" });
    const order: string[] = [];
    const unboundHit = gate<void>(), refreshHit = gate<void>(), dropStart = gate<void>(), dropDone = gate<void>();
    const logoutStart = gate<void>(), logoutDone = gate<void>(), sessionDropHit = gate<void>();
    let refreshSpawned = false;
    const h = createBuzzHost(apply, {
      commandHandlers: {
        "setup-folder": async (i) => {
          if (i === "new\n") return "/tmp/buzz-antigravity-setup-SrLz1234\n";
          if (i?.startsWith("drop\ndisposable/")) { order.push("refresh-drop-start"); dropStart.resolve(); await dropDone.promise; order.push("refresh-drop-end"); return ""; }
          if (i?.startsWith("drop\nsessions/")) { order.push("session-drop"); sessionDropHit.resolve(); return ""; }
          return "";
        },
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "session/new") { unboundHit.resolve(); return true; }
          if (f.method === "authenticate" && refreshSpawned) { refreshHit.resolve(); return true; }
          if (f.method === "logout") {
            order.push("logout-start"); logoutStart.resolve();
            void logoutDone.promise.then(() => { order.push("logout-end"); ctx.emit({ id: f.id, result: {} }); });
            return true;
          }
          return false;
        },
      },
      onSpawn: async (id: string, o: AnyRec) => {
        if (id !== "agy") return null;
        const p = await h.agy.spawn(id, o), dir = String(o.args?.[o.args.indexOf("--app-data-dir") + 1] ?? "");
        if (dir.startsWith("disposable/")) refreshSpawned = true;
        if (dir.startsWith("sessions/")) return { ...p, end: async () => { await logoutStart.promise; return p.end(); }, kill: async () => { await logoutStart.promise; return p.kill(); } };
        return p;
      },
    });
    try {
      await h.type.provider.check();
      const unboundTurn = h.runTurn("hold-unbound", { channelId: "c-u", root: "r-u" }); await unboundHit.promise;
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /Refresh models/i })); await refreshHit.promise;
      const outTurn = h.runTurn("/logout", { senderPubkey: "owner-pubkey", channelId: "c-out", root: "r-out" });
      await dropStart.promise; await flush(10);
      expect(order).toEqual(["refresh-drop-start"]);
      dropDone.resolve(); await logoutStart.promise; await flush(10);
      expect(order).toEqual(["refresh-drop-start", "refresh-drop-end", "logout-start"]);
      logoutDone.resolve();
      await Promise.all([outTurn, unboundTurn, sessionDropHit.promise]);
      expect(order).toEqual(["refresh-drop-start", "refresh-drop-end", "logout-start", "logout-end", "session-drop"]);
      expect(h.type.provider.snapshot().readiness).toBe("attention");
    } finally { h.unload(); cleanup(); }
  });

  it("negotiates oauth-business to oauth-personal when initialize.authMethods omits oauth-business", async () => {
    let newCalls = 0;
    await withHost(apply, {
      agyOptions: {
        authMethods: [{ id: "oauth-personal" }, { id: "gemini-api-key" }, { id: "agent-platform" }],
        onFrame: (f: AnyRec, ctx: AnyRec) => (f.method === "session/new" && ++newCalls === 2 ? (ctx.emit({ id: f.id, error: { code: -32000, message: "Expired" } }), true) : false),
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-business" } });
      fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "ent-proj" } });
      fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "us-central1" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await h.waitForProvider((s) => s.readiness === "ready"); await flush();
      expect(h.agy.frames.filter((f) => f.method === "authenticate").map((f) => f.params.methodId)).toEqual(["oauth-personal"]);
      expect(JSON.parse(h.store.get(AUTH_KEY) ?? "{}").method).toBe("oauth-business");

      expect((await h.runTurn("reauth-ent")).ok).toBe(true);
      expect(h.agy.frames.filter((f) => f.method === "authenticate").map((f) => f.params.methodId)).toEqual(["oauth-personal", "oauth-personal", "oauth-personal"]);
    });
    cleanup(); localStorage.clear();

    for (const [auth, advertised, expected] of [
      [{ method: "oauth-business", project: "p", location: "global" }, [{ id: "oauth-business" }, { id: "oauth-personal" }], "oauth-business"],
      [{ method: "agent-platform", project: "p", location: "us-central1" }, [{ id: "oauth-personal" }], "agent-platform"],
      [{ method: "gemini-api-key", project: "", location: "" }, [{ id: "oauth-personal" }], "gemini-api-key"],
    ] as const) {
      localStorage.clear(); seedSignedIn(localStorage, auth);
      await withHost(apply, { agyOptions: { authMethods: advertised } }, async (h) => {
        expect((await h.runTurn(auth.method)).ok).toBe(true);
        expect(h.agy.frames.filter((f) => f.method === "authenticate").map((f) => f.params.methodId)).toEqual([expected]);
      });
    }

    for (const serverVersion of ["1.5.27", undefined] as const) {
      localStorage.clear();
      const personalOnly = { serverVersion, authMethods: [{ id: "oauth-personal" }, { id: "gemini-api-key" }] };
      await withHost(apply, { agyOptions: personalOnly }, async (h) => {
        await h.type.provider.check();
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-business" } });
        fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "ent-proj" } });
        fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "us-central1" } });
        fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
        await waitForDom(() => /compatible Gemini Enterprise sign-in method/i.test(document.body.textContent ?? ""));
        expect(h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate")).toHaveLength(0);
      });
      cleanup(); localStorage.clear();

      seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "us-central1" });
      await withHost(apply, { agyOptions: personalOnly }, async (h) => {
        await h.type.provider.check();
        const res = await h.runTurn("ent-old-fallback");
        expect([res.ok, h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate").length]).toEqual([false, 0]);

        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        await h.waitForProvider((s) => s.readiness === "attention");
        expect([
          h.agy.frames.filter((f) => f.method === "logout").length,
          h.agy.frames.filter((f) => f.method === "authenticate").length,
          h.store.get(SIGNED_IN_KEY),
        ]).toEqual([1, 0, null]);
      });
      cleanup(); localStorage.clear();

      seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "us-central1" });
      await withHost(apply, { agyOptions: personalOnly }, async (h) => {
        await h.type.provider.check();
        const outRes = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
        expect([
          outRes.ok,
          h.replies.at(-1),
          h.agy.frames.filter((f) => f.method === "logout").length,
          h.agy.frames.filter((f) => f.method === "authenticate").length,
          h.store.get(SIGNED_IN_KEY),
        ]).toEqual([true, copy.signIn.signedOutFromChat, 1, 0, null]);
      });
      cleanup(); localStorage.clear();

      seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "us-central1" });
      await withHost(apply, { agyOptions: { ...personalOnly, supportsLogout: false } }, async (h) => {
        await h.type.provider.check();
        const outRes = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
        expect([
          outRes.ok,
          (h.replies.at(-1) ?? "").includes(copy.signIn.logoutUnsupported),
          h.agy.frames.filter((f) => f.method === "logout").length,
          h.store.get(SIGNED_IN_KEY) !== null,
        ]).toEqual([false, true, 0, true]);
      });
      cleanup();
    }
  });

  it("deduplicates concurrent login-shell-key reads, overlaps profile, retries once on null only & isolates aborts", async () => {
    seedSignedIn();
    const key1 = gate<string | null>(), key2 = gate<string | null>(), profileHit = gate<void>();
    let keyCalls = 0, profileCalls = 0;
    await withHost(apply, {
      commandHandlers: {
        profile: async () => {
          profileCalls++;
          profileHit.resolve();
          return "/home/tester/.local/state/buzz-antigravity\n";
        },
        "login-shell-key": async () => {
          keyCalls++;
          if (keyCalls === 1) return key1.promise;
          if (keyCalls === 2) return key2.promise;
          return "AIza-fresh";
        },
      },
    }, async (h) => {
      const d1 = h.makeDelivery("wake-alpha", { agent: { key: "owner/alpha", pubkey: "1".repeat(64) }, channelId: "c1", root: "r1" });
      const d2 = h.makeDelivery("wake-beta", { agent: { key: "owner/beta", pubkey: "2".repeat(64) }, channelId: "c1", root: "r1" });
      const p1 = h.type.run(d1.delivery), p2 = h.type.run(d2.delivery);
      await profileHit.promise; await flush(10);
      expect([keyCalls, profileCalls >= 1]).toEqual([1, true]);

      const retiring = h.type.retire("owner/alpha"); await flush(10);
      key1.resolve(null); await flush(10);
      expect(keyCalls).toBe(2);
      key2.resolve("AIza-recovered-2");
      await Promise.all([p1, p2, d1.done(), d2.done(), retiring]);
      expect(h.agy.spawns.map((s) => s.env.GEMINI_API_KEY)).toEqual(["AIza-recovered-2"]);
    });

    localStorage.clear();
    const soleKey = gate<string | null>();
    let soleCalls = 0;
    await withHost(apply, { commandHandlers: { "login-shell-key": async () => (++soleCalls, soleKey.promise) } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      await flush(10); expect(soleCalls).toBe(1);
      fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
      await flush(10);
      soleKey.resolve(null); await flush(10);
      expect(soleCalls).toBe(1);
    });
    cleanup();

    localStorage.clear(); seedSignedIn();
    let emptyCalls = 0;
    await withHost(apply, { commandHandlers: { "login-shell-key": async () => (++emptyCalls, "") } }, async (h) => {
      const res = await h.runTurn("missing-key");
      expect([res.ok, emptyCalls, h.replies.at(-1)]).toEqual([false, 1, expect.stringMatching(/GEMINI_API_KEY isn't set/)]);
    });

    localStorage.clear(); seedSignedIn();
    let failCalls = 0;
    await withHost(apply, { commandHandlers: { "login-shell-key": async () => (++failCalls <= 2 ? null : "AIza-after-failure") } }, async (h) => {
      const res = await h.runTurn("double-null");
      expect([res.ok, failCalls, h.replies.at(-1)]).toEqual([false, 2, expect.stringMatching(/couldn't read GEMINI_API_KEY from your shell/)]);
      const next = await h.runTurn("recover-after-failure", { channelId: "c-rec", root: "r-rec" });
      expect([next.ok, failCalls, h.agy.spawns.at(-1)?.env.GEMINI_API_KEY]).toEqual([true, 3, "AIza-after-failure"]);
    });
  });

  it("surfaces Agent Platform quota-project guidance on omitted model row & upgrade hint when both OAuth methods are absent", async () => {
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/new") return false;
          ctx.emit({ id: f.id, result: { sessionId: "11111111-1111-4111-8111-000000000303", configOptions: [{ id: "mode", category: "mode", currentValue: "default", options: [{ value: "default", name: "Default" }] }] } });
          return true;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "agent-platform" } });
      fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "adc-proj" } });
      fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "us-central1" } });
      fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
      await waitForDom(() => /businessaicode\.googleapis\.com/i.test(document.body.textContent ?? ""));
      expect(document.body.textContent).toMatch(/USER_PROJECT_DENIED.*set-quota-project/i);
    });
    cleanup(); localStorage.clear();

    const noOauth = [{ id: "gemini-api-key" }, { id: "agent-platform" }];
    await withHost(apply, { agyOptions: { authMethods: noOauth } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-business" } });
      fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "ent-proj" } });
      fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "global" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await waitForDom(() => /compatible Gemini Enterprise sign-in method/i.test(document.body.textContent ?? ""));
      expect(h.agy.frames.filter((f) => f.method === "authenticate")).toHaveLength(0);
    });
    cleanup(); localStorage.clear();

    seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "global" });
    await withHost(apply, { agyOptions: { authMethods: noOauth } }, async (h) => {
      const res = await h.runTurn("ent-dropped-oauth"), out = h.replies.join("\n") + (res.error ?? "");
      expect([res.ok, /compatible Gemini Enterprise sign-in method.*compatible agy version/i.test(out), /buzz:\/\/settings/.test(out), h.agy.frames.filter((f) => f.method === "authenticate").length]).toEqual([false, true, true, 0]);
    });
  });

  it("reserves shared/disposable folders and defers probe cleanup through confirmed exit on wedged sign-in and refresh", async () => {
    const clock = useFakeClock();
    const prof = "/home/tester/.local/state/buzz-antigravity";
    try {
      localStorage.clear();
      const sharedClears: string[] = [], removes: string[] = [];
      let signInSpawns = 0;
      const lateSignInExit = gate<number | null>();
      const hSignIn = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          profile: async (i) => {
            if (i?.includes("clear antigravity-acp conversation_summaries.db")) sharedClears.push(i);
            return `${prof}\n`;
          },
          "setup-folder": async (i) => {
            if (i === "new\n") return "/tmp/buzz-antigravity-setup-Wdg12345\n";
            if (i?.startsWith("remove\n")) { removes.push(i); return ""; }
            return "";
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hSignIn.agy.spawn(id, o), dir = String(o.args?.[o.args.indexOf("--app-data-dir") + 1] ?? "");
          if (dir === "antigravity-acp" && ++signInSpawns === 1) return { ...p, kill: async () => {}, exited: lateSignInExit.promise };
          return p;
        },
      });
      try {
        await hSignIn.type.provider.check();
        render(React.createElement(hSignIn.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-business" } });
        fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "ent-proj" } });
        fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "us-central1" } });
        fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
        await hSignIn.agy.waitForFrame((f) => f.method === "session/close");
        await flush(20);
        await act(async () => { await clock.advance(5_000); });
        await hSignIn.waitForProvider((s) => s.readiness === "ready");
        expect([sharedClears.length, hSignIn.agy.spawns.length, removes.length]).toEqual([1, 1, 0]);

        const blockedLogout = await hSignIn.runTurn("/logout", { senderPubkey: "owner-pubkey" });
        expect([blockedLogout.ok, sharedClears.length, hSignIn.agy.spawns.length, removes.length]).toEqual([false, 1, 1, 0]);

        lateSignInExit.resolve(null);
        await flush(20);
        expect(removes).toHaveLength(1);

        const okLogout = await hSignIn.runTurn("/logout", { senderPubkey: "owner-pubkey" });
        expect([okLogout.ok, hSignIn.agy.spawns.length, hSignIn.type.provider.snapshot().readiness]).toEqual([true, 2, "attention"]);
      } finally { hSignIn.unload(); cleanup(); }

      localStorage.clear();
      seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "us-central1" });
      const drops: string[] = [], refRemoves: string[] = [];
      const lateRefreshExit = gate<number | null>();
      const hRefresh = createBuzzHost(apply, {
        profilePath: prof,
        commandHandlers: {
          "setup-folder": async (i) => {
            if (i === "new\n") return "/tmp/buzz-antigravity-setup-Ref12345\n";
            if (i?.startsWith("drop\n")) { drops.push(i.slice(5).trim()); return ""; }
            if (i?.startsWith("remove\n")) { refRemoves.push(i); return ""; }
            return "";
          },
        },
        onSpawn: async (id: string, o: AnyRec) => {
          if (id !== "agy") return null;
          const p = await hRefresh.agy.spawn(id, o), dir = String(o.args?.[o.args.indexOf("--app-data-dir") + 1] ?? "");
          if (dir.startsWith("disposable/")) return { ...p, kill: async () => {}, exited: lateRefreshExit.promise };
          return p;
        },
      });
      try {
        await hRefresh.type.provider.check();
        render(React.createElement(hRefresh.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /Refresh models/i }));
        await hRefresh.agy.waitForFrame((f) => f.method === "session/close");
        await flush(20);
        await act(async () => { await clock.advance(5_000); });
        expect([drops.length, refRemoves.length]).toEqual([0, 0]);

        lateRefreshExit.resolve(null);
        await flush(20);
        expect([drops.length, /^disposable\//.test(drops[0] ?? ""), refRemoves.length, refRemoves[0]?.includes("/tmp/buzz-antigravity-setup-Ref12345")]).toEqual([1, true, 1, true]);
      } finally { hRefresh.unload(); cleanup(); }
    } finally { clock.restore(); }
  });

  it("keeps live and parked turns alive on cancelled/failed signIn and refresh, retiring procs only on confirmed re-auth", async () => {
    seedSignedIn();
    const h = createBuzzHost(apply, { agyOptions: { hold: true } });
    try {
      await h.type.provider.check();
      const dParked = h.makeDelivery("park", { channelId: "c-p", root: "r1" }), pParked = h.type.run(dParked.delivery);
      await h.agy.waitForPrompt(1);
      h.agy.spawns[0].releaseNextPrompt({ stopReason: "end_turn" });
      await Promise.all([pParked, dParked.done()]);
      const dLive = h.makeDelivery("live", { channelId: "c-l", root: "r1" }), pLive = h.type.run(dLive.delivery);
      await h.agy.waitForPrompt(2);

      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /Refresh models/i }));
      await flush(30);
      expect([h.agy.spawns[0].killed, h.agy.spawns[1].killed, h.agy.spawns[2].agentCredential]).toEqual([0, 0, false]);

      h.agy.spawns[1].releaseNextPrompt({ stopReason: "end_turn" });
      await pLive;
      expect((await dLive.done()).ok).toBe(true);
    } finally { h.unload(); cleanup(); }

    const authHit = gate<void>(), authRel = gate<void>();
    let failAuth = false, probeCount = 0;
    const hAcct = createBuzzHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "authenticate" && !ctx.spawn.agentCredential) {
            probeCount++;
            if (probeCount === 1) { authHit.resolve(); void authRel.promise.then(() => ctx.emit({ id: f.id, result: {} })); return true; }
            if (failAuth) { ctx.emit({ id: f.id, error: { code: -32603, message: "transient error" } }); return true; }
          }
          return false;
        },
      },
    });
    const st = signedStore(), store = createStore(st);
    const acc = new Account({
      spawn: hAcct.agy.spawn,
      profile: async () => "/home/tester/.local/state/buzz-antigravity\n",
      shellKey: async () => "fake-key",
      setupFolder: async (i) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-Reauth1\n" : ""),
    }, store, true);
    const rt = new Runtime({
      spawn: hAcct.agy.spawn,
      serve: (fn, opts) => hAcct.mcp.serveMcp(fn as (r: AnyRec) => Promise<AnyRec>, opts),
      resolveDirectory: async () => "/workspace",
      dispatchHook: async () => undefined,
    }, acc, {
      conversation: async (d: AnyRec) => ({ key: `${d.channelId}/${d.root}`, channel: d.channelId, root: d.root, where: "#w", topLevel: false }),
      systemPrompt: async () => "sys",
      turnPrompt: async (d: AnyRec) => ({ text: d.trigger.event.content, cursor: "c1", restore: () => {} }),
      tools: () => async (m: unknown) => hAcct.mcp.upstream()(m as AnyRec),
      reply: async () => {},
      standalonePrompt: (_a: AnyRec, t: string) => t,
    }, store);
    try {
      const d1 = hAcct.makeDelivery("park-me", { channelId: "c1", root: "r1" });
      await rt.run(d1.delivery as Parameters<Runtime["run"]>[0]);
      expect((await d1.done()).ok).toBe(true);
      const parkedSpawn = hAcct.agy.spawns[0];

      hAcct.agy.state.hold = true;
      const d2 = hAcct.makeDelivery("live-me", { channelId: "c2", root: "r1" });
      const p2 = rt.run(d2.delivery as Parameters<Runtime["run"]>[0]);
      await hAcct.agy.waitForPrompt(2);
      const liveSpawn = hAcct.agy.spawns[1];

      const waitAcc = (pred: () => boolean) => pred() ? Promise.resolve() : new Promise<void>((r) => {
        const stop = acc.subscribe(() => { if (pred()) { stop(); r(); } });
      });

      const genBefore = acc.generation;
      acc.signIn();
      await authHit.promise;
      expect([acc.generation, parkedSpawn.killed, liveSpawn.killed]).toEqual([genBefore, 0, 0]);
      acc.cancel();
      await waitAcc(() => acc.snapshot().phase === "signed-in");
      expect([acc.generation, acc.signedIn(), parkedSpawn.killed, liveSpawn.killed]).toEqual([genBefore, true, 0, 0]);

      failAuth = true;
      acc.signIn();
      await waitAcc(() => acc.snapshot().phase === "failed");
      expect([acc.generation, acc.signedIn(), parkedSpawn.killed, liveSpawn.killed]).toEqual([genBefore, true, 0, 0]);

      failAuth = false;
      acc.refresh();
      await waitAcc(() => acc.snapshot().phase === "signed-in");
      expect([acc.generation, parkedSpawn.killed, liveSpawn.killed]).toEqual([genBefore, 0, 0]);

      liveSpawn.releaseNextPrompt({ stopReason: "end_turn" });
      await p2;
      expect((await d2.done()).ok).toBe(true);

      acc.signIn();
      await waitAcc(() => acc.generation > genBefore);
      await flush(10);
      expect([acc.generation > genBefore, acc.lastChange, parkedSpawn.killed > 0, liveSpawn.killed > 0]).toEqual([true, "credentials", true, true]);
    } finally { authRel.resolve(); rt.dispose(); acc.dispose(); hAcct.unload(); }
  });

  it("preserves signedOut across offline replies & steers, fires credentialsRenewed post-recovery without signOut false positives, and emits zero-echo auth reasons", async () => {
    seedSignedIn();
    const rawDetail = "oauth2: invalid_grant Cookie: SID=secret1; HSID=secret2\nSet-Cookie: __Secure-1PSID=secret3; HttpOnly\nrefresh_token%253D1%252F%252F0gSecretRefreshToken key=AIzaSyAbCdEfGhIjKlMnOpQrStUvWx tok=ya29.secret_oauth_token_1234 jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig123";
    const failSteer = gate<void>();
    const warnSpy = vi.spyOn(console, "warn");
    try {
      let failLogout = false;
      await withHost(apply, {
        agyOptions: {
          hold: true,
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/prompt" && JSON.stringify(f.params).includes("steer-1")) {
              void failSteer.promise.then(() => ctx.emit({ id: f.id, error: { code: -32603, message: rawDetail, data: { detail: rawDetail } } }));
              return true;
            }
            if (f.method === "logout" && failLogout) {
              ctx.emit({ id: f.id, error: { code: -32603, message: "logout failed" } });
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        let renewed = 0;
        const stopRenew = h.type.credentialsRenewed(() => { renewed++; });

        const d1 = h.makeDelivery("m1", { channelId: "c1", root: "r1" });
        const d2 = h.makeDelivery("m2", { channelId: "c2", root: "r2" });
        const p1 = h.type.run(d1.delivery), p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2);

        const dSteer = h.makeDelivery("steer-1", { channelId: "c1", root: "r1" });
        const pSteer = h.type.run(dSteer.delivery);
        await h.agy.waitForPrompt(3);

        failSteer.resolve();
        await Promise.all([p1, p2, pSteer]);
        const [r1, r2, rSteer] = await Promise.all([d1.done(), d2.done(), dSteer.done()]);

        expect([r1.ok, r1.signedOut, r2.ok, r2.signedOut, rSteer.ok, rSteer.signedOut, renewed]).toEqual([false, true, false, true, false, true, 0]);
        const err1 = r1.error ?? "", errSteer = rSteer.error ?? "", reply1 = h.replies.join("\n");
        for (const out of [err1, errSteer, reply1]) {
          expect(out).toContain("[Sign in to Antigravity](buzz://settings?section=agents&provider=com.squareup.antigravity%2Fantigravity) in Settings to continue. The saved sign-in expired or was revoked (invalid_grant).");
          expect(out).not.toMatch(/SID|HSID|1PSID|0gSecretRefreshToken|Cookie|Set-Cookie|AIzaSy|ya29\.|eyJhb/i);
        }
        expect(warnSpy.mock.calls.flatMap((c) => c.map((a) => (typeof a === "string" ? a : JSON.stringify(a)))).join("\n")).not.toMatch(/SID|HSID|1PSID|0gSecretRefreshToken|AIzaSy|ya29\.|eyJhb/);

        h.agy.state.hold = false;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        await flush(20);
        expect(renewed).toBe(1);

        const refreshSpawnsBefore = h.agy.spawns.length;
        fireEvent.click(screen.getByRole("button", { name: /Refresh models/i }));
        await h.agy.waitForFrame((f) => f.method === "session/close" && h.agy.spawns.length > refreshSpawnsBefore);
        await waitForDom(() => !!screen.queryByRole("button", { name: /^Sign out$/i }));
        expect(renewed).toBe(1);

        failLogout = true;
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        await waitForDom(() => /sign-out failed/i.test(document.body.textContent ?? ""));
        await flush(20);
        expect(renewed).toBe(1);
        stopRenew();
      });
      cleanup();

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        agyOptions: { authError: { code: -32603, message: "USER_PROJECT_DENIED Cookie: SID=secret9" } },
      }, async (h) => {
        const res = await h.runTurn("auth-allowlist"), out = h.replies.join("\n") + (res.error ?? "");
        expect([res.ok, out.includes("USER_PROJECT_DENIED"), /SID|secret9|Cookie/.test(out)]).toEqual([false, true, false]);
      });

      localStorage.clear(); seedSignedIn();
      await withHost(apply, {
        kitOverrides: { reply: async () => { throw new Error("relay offline"); } },
        agyOptions: { authError: { code: -32000, message: "invalid_grant" } },
      }, async (h) => {
        const res = await h.runTurn("offline-signed-out");
        expect([res.ok, res.signedOut]).toEqual([false, true]);
      });

      localStorage.clear(); seedSignedIn();
      const replyStartedA = gate<void>(), replyStartedB = gate<void>(), releaseReplyA = gate<void>(), releaseReplyB = gate<void>();
      const failA = gate<void>();
      await withHost(apply, {
        kitOverrides: {
          reply: async (_a: AnyRec, place: AnyRec) => {
            if (place.channel === "c-a") { replyStartedA.resolve(); await releaseReplyA.promise; }
            else { replyStartedB.resolve(); await releaseReplyB.promise; }
          },
        },
        agyOptions: {
          hold: true,
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/prompt" && JSON.stringify(f.params).includes("stagger-a")) {
              void failA.promise.then(() => ctx.emit({ id: f.id, error: { code: -32603, message: "invalid_grant" } }));
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        const dA = h.makeDelivery("stagger-a", { channelId: "c-a", root: "r1" });
        const dB = h.makeDelivery("stagger-b", { channelId: "c-b", root: "r1" });
        const pA = h.type.run(dA.delivery), pB = h.type.run(dB.delivery);
        await h.agy.waitForPrompt(2);
        failA.resolve();
        await Promise.all([replyStartedA.promise, replyStartedB.promise]);

        releaseReplyA.resolve();
        await pA;
        const resA = await dA.done();
        expect([resA.ok, resA.signedOut]).toEqual([false, true]);

        let subA = 0;
        const offA = h.type.credentialsRenewed(() => { subA++; offA(); });
        h.agy.state.hold = false;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        await flush(10);
        expect(subA).toBe(1);

        releaseReplyB.resolve();
        await pB;
        const resB = await dB.done();
        expect([resB.ok, resB.signedOut]).toEqual([false, true]);
        let subB = 0;
        const offB = h.type.credentialsRenewed(() => { subB++; });
        await flush(10);
        expect(subB).toBe(1);
        offB();
      });
      cleanup();

      localStorage.clear(); seedSignedIn();
      const steerReplyHit = gate<void>(), steerReplyRel = gate<void>();
      await withHost(apply, {
        kitOverrides: {
          reply: async () => { steerReplyHit.resolve(); await steerReplyRel.promise; },
        },
        agyOptions: { hold: true },
      }, async (h) => {
        await h.type.provider.check();
        const d1 = h.makeDelivery("primary-1", { channelId: "c-s", root: "r-steer" }), p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const s1 = h.makeDelivery("steer-late", { channelId: "c-s", root: "r-steer" }), ps1 = h.type.run(s1.delivery);
        await h.agy.waitForPrompt(2);
        const s2 = h.makeDelivery("steer-done", { channelId: "c-s", root: "r-steer" }), ps2 = h.type.run(s2.delivery);
        await h.agy.waitForPrompt(3);
        const sp = h.agy.spawns[0], [f1, f2, f3] = sp.heldPrompts.splice(0, 3);
        sp.emit({ id: f3.id, result: { stopReason: "end_turn" } });
        sp.emit({ id: f1.id, result: { stopReason: "end_turn" } });
        await Promise.all([p1, ps2, d1.done(), s2.done()]);

        sp.emit({ id: f2.id, error: { code: -32603, message: "invalid_grant" } });
        await steerReplyHit.promise;

        h.agy.state.hold = false;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        steerReplyRel.resolve();
        await ps1;
        const rSteerLate = await s1.done();
        expect([rSteerLate.ok, rSteerLate.signedOut]).toEqual([false, true]);
        let subSteer = 0;
        const offSteer = h.type.credentialsRenewed(() => { subSteer++; });
        await flush(10);
        expect(subSteer).toBe(1);
        offSteer();
      });
      cleanup();

      const makeRunnerTracker = (h: AnyRec) => {
        const waiting = new Set<string>(), recovered: string[] = [];
        let off: (() => void) | undefined;
        const track = (id: string, d: AnyRec) => {
          const base = d.delivery.workingUntil;
          d.delivery.workingUntil = (p: Promise<AnyRec>) => {
            base(p);
            void Promise.resolve(p).then((res) => {
              if (!res.ok && res.signedOut) {
                waiting.add(id);
                off ??= h.type.credentialsRenewed(() => {
                  for (const item of waiting) recovered.push(item);
                  waiting.clear();
                  off?.();
                  off = undefined;
                });
              }
            });
          };
        };
        return { waiting, recovered, track, stop: () => off?.() };
      };

      localStorage.clear(); seedSignedIn();
      const steeredReplyHit = gate<void>(), steeredReplyRel = gate<void>(), failAcceptedSteer = gate<void>();
      await withHost(apply, {
        kitOverrides: { reply: async () => { steeredReplyHit.resolve(); await steeredReplyRel.promise; } },
        agyOptions: {
          hold: true,
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "session/prompt" && JSON.stringify(f.params).includes("steer-accepted")) {
              void failAcceptedSteer.promise.then(() => ctx.emit({ id: f.id, error: { code: -32603, message: "invalid_grant" } }));
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        const runner = makeRunnerTracker(h);
        const d1 = h.makeDelivery("primary-steered", { channelId: "c-fifo", root: "r1" });
        const s1 = h.makeDelivery("steer-accepted", { channelId: "c-fifo", root: "r1" });
        runner.track("d1", d1); runner.track("s1", s1);
        const p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const ps1 = h.type.run(s1.delivery);
        await h.agy.waitForPrompt(2);
        failAcceptedSteer.resolve();
        await steeredReplyHit.promise;

        h.agy.state.hold = false;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        steeredReplyRel.resolve();
        await Promise.all([p1, ps1, d1.done(), s1.done()]);
        await flush(10);
        expect([runner.recovered.sort(), runner.waiting.size]).toEqual([["d1", "s1"], 0]);
        runner.stop();
      });
      cleanup();

      localStorage.clear(); seedSignedIn();
      const gateAHit = gate<void>(), gateA = gate<void>(), gateBHit = gate<void>(), gateB = gate<string>();
      await withHost(apply, {
        commandHandlers: {
          "setup-folder": async (i) => {
            if (i === "new\n") return "/tmp/buzz-antigravity-setup-TwoGate1\n";
            if (i?.startsWith("remove\n")) { gateBHit.resolve(); return await gateB.promise; }
            return "";
          },
        },
        kitOverrides: { reply: async () => { gateAHit.resolve(); await gateA.promise; } },
        agyOptions: {
          onFrame: onPrompt((f, ctx) => ctx.emit({ id: f.id, error: { code: -32603, message: "invalid_grant" } })),
        },
      }, async (h) => {
        await h.type.provider.check();
        const runner = makeRunnerTracker(h);
        const d = h.makeDelivery("two-gate-race", { channelId: "c-tg", root: "r1" });
        runner.track("tg", d);
        const runP = h.type.run(d.delivery);
        await gateAHit.promise;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
        await gateBHit.promise;

        gateA.resolve();
        gateB.resolve("");
        await h.waitForProvider((s) => s.readiness === "ready");
        await runP;
        const res = await d.done();
        await flush(10);
        expect([res.ok, res.signedOut, runner.recovered, runner.waiting.size]).toEqual([false, true, ["tg"], 0]);
        runner.stop();
      });
    } finally { warnSpy.mockRestore(); }
  });

  it("exposes attentionDescription on attention states and rechecks readiness on window focus with 60s ready throttle", async () => {
    const clock = useFakeClock();
    try {
      let binaryPresent = false, presentCalls = 0;
      await withHost(apply, {
        commandHandlers: {
          "agy-check": async (i) => {
            if (i === "present\n") { presentCalls++; return binaryPresent ? "/usr/local/bin/agy\n" : null; }
            return "";
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        expect([h.type.provider.snapshot().readiness, h.type.provider.snapshot().attentionDescription]).toEqual(["attention", "Antigravity is not installed."]);

        binaryPresent = true;
        const beforeUnreadyFocus = presentCalls;
        window.dispatchEvent(new Event("focus"));
        await flush(10);
        expect(presentCalls).toBe(beforeUnreadyFocus + 1);
        expect([h.type.provider.snapshot().readiness, h.type.provider.snapshot().attentionDescription]).toEqual(["attention", "Connect with Gemini API key to load models."]);
      });

      localStorage.clear(); seedSignedIn();
      presentCalls = 0;
      await withHost(apply, {
        commandHandlers: {
          "agy-check": async (i) => {
            if (i === "present\n") { presentCalls++; return "/usr/local/bin/agy\n"; }
            return "";
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        expect([h.type.provider.snapshot().readiness, h.type.provider.snapshot().attentionDescription]).toEqual(["ready", undefined]);
        const afterInit = presentCalls;

        window.dispatchEvent(new Event("focus"));
        await flush(10);
        expect(presentCalls).toBe(afterInit + 1);

        window.dispatchEvent(new Event("focus"));
        await flush(10);
        expect(presentCalls).toBe(afterInit + 1);

        clock.shift(60_000);
        window.dispatchEvent(new Event("focus"));
        await flush(10);
        expect(presentCalls).toBe(afterInit + 2);

        h.unload();
        clock.shift(60_000);
        window.dispatchEvent(new Event("focus"));
        await flush(10);
        expect(presentCalls).toBe(afterInit + 2);
      });
    } finally { clock.restore(); }
  });

  it("parses session-log input count and enforces requiredUserInputs in isFinishedReply", () => {
    const withOne = parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":1}]\n');
    const withTwo = parseSessionLog('1:2\n[{"max":6,"type":15,"status":3,"payload":null,"reached":1,"input":2}]\n');
    const withoutInput = parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":0}]\n');
    const omittedInput = parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1}]\n');
    expect([withOne?.userInputs, withTwo?.userInputs, withoutInput?.userInputs, omittedInput?.userInputs]).toEqual([1, 2, 0, undefined]);
    expect(isFinishedReply({ ...withOne!, plannerFinal: true }, 1)).toBe(true);
    expect(isFinishedReply({ ...withOne!, plannerFinal: true }, 2)).toBe(false);
    expect(isFinishedReply({ ...withTwo!, plannerFinal: true }, 2)).toBe(true);
    expect(isFinishedReply({ ...withoutInput!, plannerFinal: true }, 0)).toBe(true);
    expect(isFinishedReply({ ...withoutInput!, plannerFinal: true }, 1)).toBe(false);
    expect(isFinishedReply({ ...omittedInput!, plannerFinal: true }, 0)).toBe(true);
    expect(isFinishedReply({ ...omittedInput!, plannerFinal: true }, 1)).toBe(false);
    expect(parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":null}]\n')).toBeUndefined();
    expect(parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":-1}]\n')).toBeUndefined();
    expect(parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":1.5}]\n')).toBeUndefined();
    expect(parseSessionLog('1:2\n[{"max":4,"type":15,"status":3,"payload":null,"reached":1,"input":"1"}]\n')).toBeUndefined();
  });

  it("normalizes attachment MIME/text detection, URL basenames, and slash-command detection", () => {
    expect([imageMimeType("image/jpg"), imageMimeType("IMAGE/JFIF; charset=binary"), imageMimeType("image/png")]).toEqual(["image/jpeg", "image/jpeg", "image/png"]);

    const caps = { image: true, audio: true, embeddedContext: true };
    const atts = promptAttachments([
      ["imeta", "url https://cdn.example/a/pic.jpg", "m application/octet-stream"],
      ["imeta", "url https://cdn.example/a/snap.png"],
      ["imeta", "url https://cdn.example/a/shot.webp", "m unknown/unknown"],
      ["imeta", "url https://cdn.example/a/Dockerfile", "m application/octet-stream"],
      ["imeta", "url https://cdn.example/a/schema.proto", "m binary/octet-stream"],
      ["imeta", "url https://cdn.example/a/notes.customext", "m application/octet-stream"],
      ["imeta", "url https://cdn.example/a/deck.pptx", "m application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    ], caps);
    expect(atts.map((a) => [a.type, a.mimeType, a.kind])).toEqual([
      ["image", "image/jpeg", "image"],
      ["image", "image/png", "image"],
      ["image", "image/webp", "image"],
      ["file", "application/octet-stream", "text"],
      ["file", "binary/octet-stream", "text"],
      ["file", "application/octet-stream", "text"],
      ["file", "application/vnd.openxmlformats-officedocument.presentationml.presentation", undefined],
    ]);

    expect([
      resourceMimeType("application/octet-stream", "text/markdown"),
      resourceMimeType("application/octet-stream", "application/octet-stream"),
      resourceMimeType("application/json", "application/octet-stream"),
      resourceMimeType("", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    ]).toEqual(["text/markdown", "text/plain", "application/json", "text/plain"]);

    const utf16 = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00]);
    const nul = new Uint8Array([0x41, 0x00, 0x42]);
    const highCtrl = new Uint8Array(Array.from({ length: 64 }, (_, i) => (i % 4 === 0 ? 0x02 : 0x41)));
    const ansiLog = enc("\x1b[31m\x1b]0;build\x07ERR\x1b[0m\n".repeat(12));
    expect(attachmentText(utf16)).toBe("Hi");
    expect(attachmentText(nul)).toBeUndefined();
    expect(attachmentText(highCtrl)).toBeUndefined();
    expect(attachmentText(ansiLog)).toContain("ERR");

    expect(notSavedLine({ url: "https://cdn.example/files/dir%2Fsub%2Freport.txt?sig=1#p=2", type: "file", mimeType: "", fetch: false })).toContain('"report.txt"');
    expect(notSavedLine({ url: "https://cdn.example/?a=1", type: "file", mimeType: "", name: "   ", fetch: false })).toContain('"file"');
    expect(notSavedLine({ url: "https://cdn.example/files/dir%2F?sig=1", type: "file", mimeType: "", fetch: false })).toContain('"file"');
    expect(savedLine({ url: "https://cdn.example/x", type: "file", mimeType: "", name: "  ", fetch: true }, "/tmp/")).toContain('"file"');

    expect([isSlashCommand("/compact"), isSlashCommand("  /help now"), isSlashCommand("/review\nbody")]).toEqual([true, true, true]);
    expect([isSlashCommand("//comment"), isSlashCommand("/usr/local/bin"), isSlashCommand("/"), isSlashCommand("/ spaced"), isSlashCommand("hello /help")]).toEqual([false, false, false, false, false]);
  });

  it("scrubs AQ keys, fixes quoted/prose auth redaction, strips hardened ANSI, and classifies errors", async () => {
    const aq1 = `AQ.${"A1b2_-".repeat(8)}`;
    const aq2 = `AQ.${"Z9y8_-".repeat(8)}`;
    expect(providerFailureMessage(`bad ${aq1} and token${aq1} and ${aq1}${aq2}`)).toBe("bad [REDACTED] and token[REDACTED] and [REDACTED][REDACTED]");
    expect(providerFailureMessage("keys AQ.Ab8RN6xy... and AQ.Ab8RN6xy… stay hidden")).toBe("keys [REDACTED]... and [REDACTED]… stay hidden");
    expect(providerFailureMessage(`keep FAQ.Ab8RN6xy... and aq.${"a".repeat(44)}`)).toBe(`keep FAQ.Ab8RN6xy... and aq.${"a".repeat(44)}`);

    expect(providerFailureMessage('{"token": "user\'s \\"secret\\"", "note": "ok"}')).toBe('{"token": "[REDACTED]", "note": "ok"}');
    expect(providerFailureMessage("{'api_key': 'don\\'t \"leak\"', 'ok': 'yes'}")).toBe("{'api_key': '[REDACTED]', 'ok': 'yes'}");
    expect(providerFailureMessage("Missing bearer or basic authentication.")).toBe("Missing bearer or basic authentication.");
    expect(providerFailureMessage("Use Bearer header or Basic credentials")).toBe("Use Bearer header or Basic credentials");
    expect(providerFailureMessage("X-Auth: Bearer token; X-Alt=Basic auth")).toBe("X-Auth: Bearer [REDACTED]; X-Alt=Basic [REDACTED]");
    expect(providerFailureMessage('{"token": "Bearer auth"}')).toBe('{"token": "[REDACTED]"}');
    expect(providerFailureMessage('Authorization=Bearer secret_tok_999; token=Basic dXNlcjpwYXNz')).toBe('Authorization=[REDACTED]; token=[REDACTED]');
    expect(providerFailureMessage('token="Bearer secret_tok_999" ok=1')).toBe('token=[REDACTED] ok=1');
    expect(providerFailureMessage('token="Bearer secret tok 999" ok=1')).toBe('token=[REDACTED] ok=1');
    expect(providerFailureMessage('{"error": "Bearer secret_tok_999"}')).toBe('{"error": "Bearer [REDACTED]"}');
    expect(providerFailureMessage("Authorization: Bearer auth\nBearer test-key-do-not-use")).toBe("Authorization: [REDACTED]\nBearer [REDACTED]"); // sadscan:disable np.http.2
    expect(providerFailureMessage("bad `Bearer tok-bt-123` header")).toBe("bad `Bearer [REDACTED]` header");
    expect(providerFailureMessage("Bearer `tok-bt-456` rejected")).toBe("Bearer [REDACTED] rejected");
    expect(providerFailureMessage("Basic\ndXNlcjpwYXNz rejected")).toBe("Basic [REDACTED] rejected");
    expect(providerFailureMessage("Authorization=Bearer\nopaque123456")).toBe("Authorization=[REDACTED]");
    expect(providerFailureMessage("Authorization: Bearer\ntest-key-do-not-use")).toBe("Authorization: [REDACTED]");
    expect(providerFailureMessage("Authorization: `Bearer test-key-do-not-use`")).toBe("Authorization: [REDACTED]");
    expect(providerFailureMessage('{"error": "Bearer\ntok-nl-9"}')).toBe('{"error": "Bearer [REDACTED]"}');
    expect(providerFailureMessage("Visit https://accounts.google.com/v3/signin/continue?sarp=1&dsh=tok or accounts.google.com/signin/continue?tok=2 not evil.accounts.google.com/ok")).toBe("Visit https://accounts.google.com/[REDACTED] or accounts.google.com/[REDACTED] not evil.accounts.google.com/ok");
    expect(classifyErrorText(`status${"\t".repeat(12000)}ECONNRESET: socket hang up`)?.connectionLost).toBe(true);

    expect(stripAnsi("\x1b]0;title\x07\x1bP1$r\nmulti\x1b\\\x1b_Gimg\n2\x1b\\\x1b[31\x1b[0m\x1bcok\x1b[38;5;")).toBe("ok");
    expect(launchFailureMessage("\x1b]0;agy\x07\x1bP1\n2\x1b\\error while loading shared libraries: \x1b[31\x1b[0mlibfoo.so.1: cannot open")).toBe(copy.install.missingLibrary("libfoo.so.1"));

    expect(classifyErrorText("Error 400, Message: Unable to submit request because it has a mimeType parameter with value application/vnd.openxmlformats-officedocument.presentationml.presentation, which is not supported., Status: INVALID_ARGUMENT")).toEqual({
      message: copy.error.brokenSession, broken: true, retry: false,
    });

    expect(classifyErrorText('request failed: Post "https://cloudcode-pa.googleapis.com/v1": x509: certificate signed by unknown authority', Date.now())).toEqual({
      message: copy.error.tlsUntrusted, broken: false, retry: false,
    });
    expect(classifyErrorText("SELF_SIGNED_CERT_IN_CHAIN", Date.now())).toEqual({
      message: copy.error.tlsUntrusted, broken: false, retry: false,
    });
    expect(classifyErrorText("SSL: certificate verify failed", Date.now())).toEqual({
      message: copy.error.tlsUntrusted, broken: false, retry: false,
    });

    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const thirdParty = classifyErrorText("Error 429, Message: Third-party quota reached. Resets in 2h, Status: RESOURCE_EXHAUSTED", now);
    expect(thirdParty).toEqual({
      message: copy.error.thirdPartyUsageLimit(new Date(now + 2 * 3600_000).toISOString(), now),
      broken: false, retry: false, quota: true,
    });

    expect(safeAuthReason("You do not have a valid license of this product (#3501)")).toBe(copy.error.authReason.licenseDenied);
    expect(classifyErrorText("Error 403, Message: You do not have a valid license of this product (#3501), Status: PERMISSION_DENIED")).toEqual({
      message: copy.error.licenseDenied, broken: false, retry: false,
    });
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/new") return false;
          ctx.emit({ id: f.id, error: { code: -32603, message: "Internal error", data: { details: "You do not have a valid license of this product (#3501)" } } });
          return true;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      expect((await screen.findByRole("alert")).textContent).toBe(copy.signIn.failure.licenseDenied);
    });
    cleanup();

    expect([
      isDiskFullText("ENOSPC: no space left on device"),
      isDiskFullText("SQLITE_FULL: database or disk is full"),
      isDiskFullText("ENOSPC: System limit for number of file watchers reached"),
      isDiskFullText("ENOSPC: user limit on the total number of inotify watches reached"),
      isDiskFullText("inotify_add_watch: no space left on device"),
      isDiskFullText("file watcher started\nSQLITE_FULL: database or disk is full"),
      isDiskFullText("file watcher started\nENOSPC: no space left on device"),
      isDiskFullText("file watcher error: SQLITE_FULL"),
    ]).toEqual([true, true, false, false, false, true, true, true]);
    expect(classifyErrorText("SQLITE_FULL: database or disk is full")).toEqual({
      message: copy.error.diskFull, broken: false, retry: false,
    });
    expect(classifyProcessExit(2, `E1221 db.go:9] write: no space left on device\nSIGABRT: abort\n${"goroutine\n".repeat(2000)}`)).toEqual({
      message: copy.error.diskFull, broken: false, retry: false,
    });
    expect(classifyProcessExit(2, `no space left on device\n${"x".repeat(9000)}\nSIGABRT: abort\n`)).toBeUndefined();
    expect(classifyProcessExit(1, "no space left on device")).toBeUndefined();
    expect([
      isCrashLogDiskFull("DF 0\n"),
      isCrashLogDiskFull("DF 1024\n"),
      isCrashLogDiskFull("DF 1025\nLOG\nall clear\n"),
      isCrashLogDiskFull("DF 2048\nLOG\nENOSPC: no space left on device\n"),
      isCrashLogDiskFull("LOG\nENOSPC: System limit for number of file watchers reached\n"),
      isCrashLogDiskFull("DF -1\n"),
      isCrashLogDiskFull(""),
      isCrashLogDiskFull(null),
    ]).toEqual([true, true, false, true, false, false, false, false]);
  });

  it("probes crash-log before dropping Account disposable folder and caches non-empty login-shell-key for 5m", async () => {
    const ops: string[] = [], crashTargets: string[] = [];
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          const [op = "", target = ""] = (i ?? "").split("\n");
          ops.push(op);
          if (op === "new") return "/tmp/buzz-antigravity-setup-DiskFull\n";
          if (op === "crash-log") {
            crashTargets.push(target);
            if (/^helper\/disposable\/[0-9a-f-]{36}$/.test(target)) return "LOG\nsecret-acct-leak ENOSPC: no space left on device\n";
            return "LOG\n";
          }
          return "";
        },
      },
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method !== "session/new") return false;
          ctx.exit(1);
          return true;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      const alertText = (await screen.findByRole("alert")).textContent ?? "";
      await flush(15);
      const crashIdx = ops.indexOf("crash-log"), dropIdx = ops.indexOf("drop");
      expect([
        alertText,
        alertText.includes("secret-acct-leak"),
        crashIdx >= 0 && dropIdx > crashIdx,
        crashTargets.length === 1 && /^helper\/disposable\/[0-9a-f-]{36}$/.test(crashTargets[0]!),
      ]).toEqual([copy.error.diskFull, false, true, true]);
    });
    cleanup();

    const clock = useFakeClock();
    try {
      localStorage.clear(); seedSignedIn();
      let shellCalls = 0;
      await withHost(apply, {
        commandHandlers: { "login-shell-key": async () => `AIza-cached-${++shellCalls}` },
      }, async (h) => {
        await h.waitForProvider((s) => s.readiness === "ready");
        expect((await h.runTurn("t1", { agent: { key: "owner/a1", pubkey: "1".repeat(64) }, channelId: "c1", root: "r1" })).ok).toBe(true);
        expect(shellCalls).toBe(1);
        clock.shift(2 * 60_000);
        expect((await h.runTurn("t2", { agent: { key: "owner/a2", pubkey: "2".repeat(64) }, channelId: "c2", root: "r2" })).ok).toBe(true);
        expect(shellCalls).toBe(1);
        clock.shift(4 * 60_000);
        expect((await h.runTurn("t3", { agent: { key: "owner/a3", pubkey: "3".repeat(64) }, channelId: "c3", root: "r3" })).ok).toBe(true);
        expect(shellCalls).toBe(2);
        const framesBefore = h.agy.frames.length;
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /Refresh models/i }));
        await h.agy.waitForFrame((f) => f.method === "session/close" && h.agy.frames.indexOf(f) >= framesBefore);
        expect(shellCalls).toBe(3);
      });
      cleanup();

      localStorage.clear(); seedSignedIn();
      const prof = "/home/tester/.local/state/buzz-antigravity";
      let step = 0, tr = "", renewed = 0;
      await withHost(apply, {
        supportsGuardedWake: true,
        profilePath: prof,
        commandHandlers: {
          "session-log": async () => (step === 0 ? "431\nnosteps\n" : `431\n${JSON.stringify([{ max: step, type: 15, status: 3, payload: null, reached: 1, input: 2 }])}\n`),
          "session-files": async (i?: string) => (i?.includes("@") ? `R ${prof}/antigravity-acp\n` : `R ${prof}/antigravity-acp\nT ${enc(tr).length}\n${tr}`),
        },
        agyOptions: { hold: true, answer: "", thought: "" },
      }, async (h) => {
        await h.waitForProvider((s) => s.readiness === "ready");
        const stopSub = h.type.credentialsRenewed(() => { renewed++; });
        try {
          const d1 = h.makeDelivery("base-cutoff-auth"), p1 = h.type.run(d1.delivery);
          await h.agy.waitForPrompt(1); await flush();
          const sp = h.agy.spawns[0], sid = h.agy.promptFrames[0].params.sessionId;
          const dSteer = h.makeDelivery("steer-cutoff-auth"), pSteer = h.type.run(dSteer.delivery);
          await h.agy.waitForPrompt(2); await flush();
          const steerFrame = sp.heldPrompts[1];
          step = 5;
          tr = `${JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", content: "detached" })}\n`;
          toolCall(sp, sid, "cmd1", "run_command", { kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 60" } });
          upd(sp, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "detached" } });
          upd(sp, sid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
          await clock.advance(10_001);
          await p1;
          await clock.advance(15 * 60_000 + 1_000);
          await pSteer;
          h.agy.state.authError = { code: -32000, message: "Unauth" };
          sp.emit({ id: steerFrame.id, error: { code: -32000, message: "Unauth" } });
          await h.waitForProvider((s) => s.readiness === "attention");
          await flush(20);
          expect([h.replies.length, /sign in/i.test(h.replies[0] ?? ""), h.type.provider.snapshot().readiness, renewed]).toEqual([1, true, "attention", 0]);
          h.agy.state.authError = undefined;
          h.agy.state.hold = false;
          render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
          fireEvent.click(screen.getByRole("button", { name: /^Connect$/i }));
          await h.waitForProvider((s) => s.readiness === "ready");
          await flush(20);
          expect(renewed).toBe(1);
        } finally { stopSub(); }
      });
      cleanup();
    } finally { clock.restore(); }
  });

  it("supports Google account (oauth-personal) sign-in, GCP stripping, logout-before-reauth, and refresh without logout", async () => {
    const profilePayloads: string[] = [];
    await withHost(apply, {
      commandHandlers: {
        profile: async (input) => {
          if (input) profilePayloads.push(input);
          return "/home/tester/.local/state/buzz-antigravity\n";
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
      expect([
        screen.queryByLabelText(/GCP project/i),
        screen.queryByLabelText(/GCP location/i),
        screen.queryByRole("link", { name: /Generate a Gemini API key/i }),
      ]).toEqual([null, null, null]);

      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await h.waitForProvider((s) => s.readiness === "ready");
      await flush(10);

      const signInMethods = h.agy.frames.map((f) => f.method).filter((m) => m === "logout" || m === "authenticate");
      const signInArgs = h.agy.spawns[0].args;
      const signInSettings = JSON.parse(profilePayloads[0]!.split("\n")[0]!);
      expect([
        signInMethods,
        h.agy.frames.find((f) => f.method === "authenticate")?.params.methodId,
        signInArgs.some((a: string) => a.endsWith("-helper")),
        signInArgs[signInArgs.indexOf("--app-data-dir") + 1],
        signInSettings,
        Boolean(screen.queryByRole("button", { name: /^Refresh models$/i })),
        Boolean(screen.queryByRole("button", { name: /^Sign in again$/i })),
        Boolean(screen.queryByRole("button", { name: /^Sign out$/i })),
      ]).toEqual([
        ["logout", "authenticate"],
        "oauth-personal",
        false,
        "antigravity-acp",
        { auth: { type: "oauth-personal" } },
        true,
        true,
        true,
      ]);

      const framesBeforeRefresh = h.agy.frames.length;
      fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i }));
      await h.agy.waitForFrame((f) => f.method === "session/close" && h.agy.frames.indexOf(f) >= framesBeforeRefresh);
      await flush(10);
      const refreshFrames = h.agy.frames.slice(framesBeforeRefresh);
      const refreshArgs = h.agy.spawns[1].args;
      expect([
        refreshFrames.filter((f) => f.method === "logout").length,
        refreshFrames.filter((f) => f.method === "authenticate").map((f) => f.params.methodId),
        refreshArgs.some((a: string) => a.endsWith("-helper")),
        /^disposable\/[0-9a-f-]{36}$/.test(refreshArgs[refreshArgs.indexOf("--app-data-dir") + 1] ?? ""),
      ]).toEqual([0, ["oauth-personal"], true, true]);
    });
    cleanup(); localStorage.clear();

    seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "global" });
    const switchPayloads: string[] = [];
    await withHost(apply, {
      commandHandlers: {
        profile: async (input) => {
          if (input) switchPayloads.push(input);
          return "/home/tester/.local/state/buzz-antigravity\n";
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await h.waitForProvider((s) => s.readiness === "ready");
      await flush(10);
      expect([
        JSON.parse(h.store.get(AUTH_KEY) ?? "{}"),
        JSON.parse(switchPayloads.at(-1)!.split("\n")[0]!),
        h.agy.frames.map((f) => f.method).filter((m) => m === "logout" || m === "authenticate"),
      ]).toEqual([
        { method: "oauth-personal", project: "", location: "" },
        { auth: { type: "oauth-personal" } },
        ["logout", "authenticate"],
      ]);
    });
    cleanup(); localStorage.clear();

    localStorage.setItem(AUTH_KEY, JSON.stringify({ method: "oauth-personal", project: "stale-proj", location: "us-central1" }));
    const reloadPayloads: string[] = [];
    await withHost(apply, {
      commandHandlers: {
        profile: async (input) => {
          if (input) reloadPayloads.push(input);
          return "/home/tester/.local/state/buzz-antigravity\n";
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      expect([h.type.provider.snapshot().readiness, h.type.provider.snapshot().attentionDescription]).toEqual([
        "attention",
        "Sign in with Google account to use Antigravity.",
      ]);
      const turnRes = await h.runTurn("signed-out-google");
      expect(turnRes.ok).toBe(false);
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await h.waitForProvider((s) => s.readiness === "ready");
      await flush(10);
      expect([
        JSON.parse(h.store.get(SIGNED_IN_KEY) ?? "{}"),
        JSON.parse(reloadPayloads.at(-1)!.split("\n")[0]!),
      ]).toEqual([
        { method: "oauth-personal", project: "", location: "" },
        { auth: { type: "oauth-personal" } },
      ]);
    });
  });

  it("handles browser re-auth logout transitions and strict version, authMethods, and logout capability gates", async () => {
    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    let holdAuth: ReturnType<typeof gate<void>> | null = null;
    let holdLogout: ReturnType<typeof gate<void>> | null = null;
    let holdRemoveHit: ReturnType<typeof gate<void>> | null = null;
    let holdRemove: ReturnType<typeof gate<string>> | null = null;
    let logoutError: AnyRec | null = null;
    let failRefreshAuth = false;
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i === "new\n") return "/tmp/buzz-antigravity-setup-ReauthGate1\n";
          if (i?.startsWith("remove\n") && holdRemove) {
            holdRemoveHit?.resolve();
            return await holdRemove.promise;
          }
          return "";
        },
      },
      agyOptions: {
        hold: true,
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "logout" && logoutError) {
            ctx.emit({ id: f.id, error: logoutError });
            return true;
          }
          if (f.method === "logout" && holdLogout) {
            const g = holdLogout;
            void g.promise.then(() => ctx.emit({ id: f.id, result: {} }));
            return true;
          }
          if (f.method === "authenticate" && !ctx.spawn.agentCredential && failRefreshAuth) {
            ctx.emit({ id: f.id, error: { code: -32000, message: "Session expired" } });
            return true;
          }
          if (f.method === "authenticate" && !ctx.spawn.agentCredential && holdAuth) {
            const g = holdAuth;
            void g.promise.then(() => ctx.emit({ id: f.id, result: {} }));
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      let renewed = 0;
      const stopRenew = h.type.credentialsRenewed(() => { renewed++; });
      try {
        const d1 = h.makeDelivery("turn-1", { channelId: "c1", root: "r1" });
        const p1 = h.type.run(d1.delivery);
        await h.agy.waitForPrompt(1);
        const turnSpawn1 = h.agy.spawns.at(-1)!;

        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));

        logoutError = { code: -32000, message: "logout rejected" };
        holdRemoveHit = gate<void>();
        holdRemove = gate<string>();
        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        await holdRemoveHit.promise;
        fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
        holdRemove.resolve("");
        holdRemove = null;
        holdRemoveHit = null;
        await screen.findByRole("button", { name: /^Sign in again$/i });
        expect([h.type.provider.snapshot().readiness, h.store.get(SIGNED_IN_KEY) !== null, turnSpawn1.killed]).toEqual(["ready", true, 0]);

        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        await waitForDom(() => /Google sign-in failed/i.test(document.body.textContent ?? ""));
        expect([h.type.provider.snapshot().readiness, h.store.get(SIGNED_IN_KEY) !== null, turnSpawn1.killed]).toEqual(["ready", true, 0]);
        logoutError = null;

        const authStart = h.agy.frames.length;
        holdAuth = gate<void>();
        fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i }));
        await h.agy.waitForFrame((f) => f.method === "authenticate" && h.agy.frames.indexOf(f) >= authStart);
        await p1;
        expect([(await d1.done()).stopped, h.type.provider.snapshot().readiness, h.store.get(SIGNED_IN_KEY)]).toEqual([true, "attention", null]);
        fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
        await flush(15);
        expect([h.type.provider.snapshot().readiness, renewed]).toEqual(["attention", 0]);
        holdAuth.resolve();
        holdAuth = null;

        fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        await flush(15);
        expect(renewed).toBe(1);

        const d2 = h.makeDelivery("turn-2", { channelId: "c2", root: "r2" });
        const p2 = h.type.run(d2.delivery);
        await h.agy.waitForPrompt(2);

        const logoutStart = h.agy.frames.length;
        holdLogout = gate<void>();
        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
        await h.agy.waitForFrame((f) => f.method === "logout" && h.agy.frames.indexOf(f) >= logoutStart);
        fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
        await p2;
        await flush(15);
        expect([(await d2.done()).stopped, h.type.provider.snapshot().readiness, h.store.get(SIGNED_IN_KEY), renewed]).toEqual([true, "attention", null, 1]);
        holdLogout.resolve();
        holdLogout = null;

        fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
        await h.waitForProvider((s) => s.readiness === "ready");
        await flush(15);
        expect(renewed).toBe(2);

        const d3 = h.makeDelivery("turn-3", { channelId: "c3", root: "r3" });
        const p3 = h.type.run(d3.delivery);
        await h.agy.waitForPrompt(3);
        failRefreshAuth = true;
        fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i }));
        await p3;
        await flush(15);
        expect([(await d3.done()).ok, h.type.provider.snapshot().readiness, h.store.get(SIGNED_IN_KEY), renewed]).toEqual([false, "attention", null, 2]);
        failRefreshAuth = false;
      } finally { stopRenew(); }
    });
    cleanup(); localStorage.clear();

    const personalNotAdvertised = /doesn't advertise Google account sign-in/i;
    for (const agyOptions of [
      { authMethods: [{ id: "gemini-api-key" }, { id: "agent-platform" }] },
      { authMethods: undefined },
      { authMethods: "oauth-personal" },
    ]) {
      await withHost(apply, { agyOptions }, async (h) => {
        await h.type.provider.check();
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
        fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
        await waitForDom(() => personalNotAdvertised.test(document.body.textContent ?? ""));
        expect(h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate")).toHaveLength(0);
      });
      cleanup(); localStorage.clear();

      seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
      await withHost(apply, { agyOptions }, async (h) => {
        await h.type.provider.check();
        const res = await h.runTurn("gated-personal"), out = h.replies.join("\n") + (res.error ?? "");
        expect([
          res.ok,
          personalNotAdvertised.test(out),
          out.includes("buzz://settings"),
          h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate").length,
        ]).toEqual([false, true, true, 0]);

        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
        await h.waitForProvider((s) => s.readiness === "attention");
        expect([
          h.agy.frames.filter((f) => f.method === "logout").length,
          h.agy.frames.filter((f) => f.method === "authenticate").length,
          h.store.get(SIGNED_IN_KEY),
        ]).toEqual([1, 0, null]);
      });
      cleanup(); localStorage.clear();

      seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
      await withHost(apply, { agyOptions }, async (h) => {
        await h.type.provider.check();
        const outRes = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
        expect([
          outRes.ok,
          h.replies.at(-1),
          h.agy.frames.filter((f) => f.method === "logout").length,
          h.agy.frames.filter((f) => f.method === "authenticate").length,
          h.store.get(SIGNED_IN_KEY),
        ]).toEqual([true, copy.signIn.signedOutFromChat, 1, 0, null]);
      });
      cleanup(); localStorage.clear();
    }

    const outdatedPersonal = /requires Antigravity 1\.5\.28 or later/i;
    await withHost(apply, { agyOptions: { serverVersion: "1.5.27" } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await waitForDom(() => outdatedPersonal.test(document.body.textContent ?? ""));
      expect(h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate")).toHaveLength(0);
    });
    cleanup(); localStorage.clear();

    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    await withHost(apply, { agyOptions: { serverVersion: "1.5.27" } }, async (h) => {
      await h.type.provider.check();
      const res = await h.runTurn("gated-personal"), out = h.replies.join("\n") + (res.error ?? "");
      expect([
        res.ok,
        outdatedPersonal.test(out),
        out.includes("buzz://settings"),
        h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate").length,
      ]).toEqual([false, true, true, 0]);

      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
      await waitForDom(() => outdatedPersonal.test(document.body.textContent ?? ""));
      expect([
        h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate").length,
        h.store.get(SIGNED_IN_KEY) !== null,
      ]).toEqual([0, true]);

      const outRes = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
      const logoutReply = h.replies.at(-1) ?? "";
      expect([
        outRes.ok,
        outdatedPersonal.test(logoutReply),
        logoutReply.includes("buzz://settings"),
        h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate").length,
        h.store.get(SIGNED_IN_KEY) !== null,
      ]).toEqual([false, true, true, 0, true]);
    });
    cleanup(); localStorage.clear();

    await withHost(apply, { agyOptions: { authMethods: undefined } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-business" } });
      fireEvent.change(screen.getByLabelText(/project/i), { target: { value: "ent-proj" } });
      fireEvent.change(screen.getByLabelText(/location/i), { target: { value: "global" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await waitForDom(() => /compatible Gemini Enterprise sign-in method/i.test(document.body.textContent ?? ""));
      expect(h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate")).toHaveLength(0);
    });
    cleanup(); localStorage.clear();

    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    await withHost(apply, { agyOptions: { supportsLogout: false } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i }));
      await h.agy.waitForFrame((f) => f.method === "session/close");
      const signInAgainBtn = await screen.findByRole("button", { name: /^Sign in again$/i });
      expect([
        h.agy.frames.filter((f) => f.method === "logout").length,
        h.agy.frames.filter((f) => f.method === "authenticate").map((f) => f.params.methodId),
      ]).toEqual([0, ["oauth-personal"]]);

      const beforeSignInAgain = h.agy.frames.length;
      fireEvent.click(signInAgainBtn);
      fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i }));
      await waitForDom(() => /doesn't support sign-out/i.test(document.body.textContent ?? ""));
      const afterFrames = h.agy.frames.slice(beforeSignInAgain);
      expect([
        afterFrames.filter((f) => f.method === "logout" || f.method === "authenticate").length,
        h.type.provider.snapshot().readiness,
        h.store.get(SIGNED_IN_KEY) !== null,
      ]).toEqual([0, "ready", true]);
    });
    cleanup(); localStorage.clear();

    await withHost(apply, { agyOptions: { supportsLogout: false } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      await waitForDom(() => /doesn't support sign-out/i.test(document.body.textContent ?? ""));
      expect(h.agy.frames.filter((f) => f.method === "logout" || f.method === "authenticate")).toHaveLength(0);
    });
    cleanup(); localStorage.clear();

    for (const via of ["settings", "chat"] as const) {
      seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
      await withHost(apply, {
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method === "logout") {
              ctx.exit(1);
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        let signOutFailed = false;
        if (via === "settings") {
          render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
          fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
          fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
          await waitForDom(() => /sign-out failed/i.test(document.body.textContent ?? ""));
          signOutFailed = true;
        } else {
          signOutFailed = !(await h.runTurn("/logout", { senderPubkey: "owner-pubkey" })).ok;
        }
        const framesAfterSignOut = h.agy.frames.length;
        const peerRes = await h.runTurn("peer-after-uncertain-logout", { senderPubkey: "peer-pubkey" });
        expect([
          signOutFailed,
          h.type.provider.snapshot().readiness,
          h.store.get(SIGNED_IN_KEY),
          peerRes.ok,
          peerRes.signedOut,
          h.agy.frames.length - framesAfterSignOut,
        ]).toEqual([true, "attention", null, false, true, 0]);
      });
      cleanup(); localStorage.clear();
    }
  });

  it("keeps Google verification URLs local to Antigravity settings across sign-in, refresh, and live turns", async () => {
    const validUrl = "https://accounts.google.com/v3/signin/continue?sarp=1&Email=owner@example.com&token=secret-tok";
    const validationPayload = (url: string, code = -32603) => ({
      code,
      message: code === -32000 ? "Authentication required" : "Internal error",
      data: {
        error: {
          code: 403,
          status: "PERMISSION_DENIED",
          message: "Verification required",
          details: [{
            "@type": "type.googleapis.com/google.rpc.ErrorInfo",
            domain: "cloudcode-pa.googleapis.com",
            reason: "VALIDATION_REQUIRED",
            metadata: { validation_url: url },
          }],
        },
      },
    });

    await withHost(apply, { agyOptions: { authError: validationPayload(validUrl) } }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "oauth-personal" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
      const alertEl = await screen.findByRole("alert");
      const anchor = alertEl.querySelector("a");
      expect([
        alertEl.textContent,
        anchor?.textContent,
        anchor?.getAttribute("href"),
      ]).toEqual([
        "Verify your Google account, then try again.",
        "Verify your Google account",
        validUrl,
      ]);
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      expect(screen.queryByRole("alert")).toBeNull();
    });
    cleanup(); localStorage.clear();

    for (const [url, expectedHref] of [
      [validUrl, validUrl],
      ["https://evil.example/signin/continue?x=1", null],
    ] as const) {
      seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
      await withHost(apply, { agyOptions: { authError: validationPayload(url, -32000) } }, async (h) => {
        await h.type.provider.check();
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
        fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i }));
        const alertEl = await screen.findByRole("alert");
        expect([
          alertEl.textContent,
          alertEl.querySelector("a")?.getAttribute("href") ?? null,
          h.type.provider.snapshot().readiness,
          h.store.get(SIGNED_IN_KEY) !== null,
        ]).toEqual([
          "Verify your Google account, then try again.",
          expectedHref,
          "ready",
          true,
        ]);
        h.agy.state.authError = undefined;
        expect((await h.runTurn("clears-refresh-challenge", { senderPubkey: "peer-pubkey" })).ok).toBe(true);
        await waitForDom(() => screen.queryByRole("alert") === null);
      });
      cleanup(); localStorage.clear();
    }

    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    let phase = "refresh-transient";
    let authCalls = 0;
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (phase === "refresh-transient" && f.method === "session/new") {
            ctx.emit({ id: f.id, error: { code: -32603, message: "transient network error" } });
            return true;
          }
          if (phase === "reauth-challenge" && f.method === "session/new") {
            ctx.emit({ id: f.id, error: { code: -32000, message: "Session expired" } });
            return true;
          }
          if (phase === "reauth-challenge" && f.method === "authenticate") {
            authCalls++;
            if (authCalls === 2) {
              ctx.emit({ id: f.id, error: validationPayload(validUrl, -32000) });
              return true;
            }
          }
          if (phase === "resume-challenge" && f.method === "session/resume") {
            ctx.emit({ id: f.id, error: validationPayload(validUrl, -32000) });
            return true;
          }
          if (phase === "overlap-challenge" && f.method === "session/prompt" && JSON.stringify(f.params).includes("chat-b-challenge")) {
            ctx.emit({ id: f.id, error: validationPayload(validUrl, -32000) });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));

      fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i }));
      await waitForDom(() => /Could not refresh Antigravity models/i.test(document.body.textContent ?? ""));

      phase = "reauth-challenge";
      const r1 = await h.runTurn("peer-turn-reauth", { senderPubkey: "peer-pubkey" });
      const reply1 = h.replies.at(-1) ?? "";
      const link1 = await screen.findByRole("link", { name: /^Verify your Google account$/i });
      expect([
        r1.ok,
        h.type.provider.snapshot().readiness,
        h.store.get(SIGNED_IN_KEY) !== null,
        /Verify your Google account in \[Antigravity settings\]\(buzz:\/\/settings/.test(reply1),
        /accounts\.google\.com|owner@example\.com|secret-tok/.test(reply1),
        link1.getAttribute("href"),
      ]).toEqual([false, "ready", true, true, false, validUrl]);

      phase = "ok";
      const r2 = await h.runTurn("turn-recovers", { senderPubkey: "peer-pubkey" });
      await waitForDom(() => screen.queryByRole("link", { name: /^Verify your Google account$/i }) === null);
      expect(r2.ok).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i }));
      await screen.findByRole("button", { name: /^Refresh models$/i });
      expect(screen.queryByRole("alert")).toBeNull();
      await flush(15);

      phase = "resume-challenge";
      const authBeforeResume = h.agy.frames.filter((f) => f.method === "authenticate").length;
      const r3 = await h.runTurn("peer-turn-resume", { senderPubkey: "peer-pubkey" });
      const reply3 = h.replies.at(-1) ?? "";
      const alert3 = await screen.findByRole("alert");
      expect([
        r3.ok,
        h.type.provider.snapshot().readiness,
        h.type.sessions.list("owner/agent").length,
        h.agy.frames.filter((f) => f.method === "session/resume").length,
        h.agy.frames.filter((f) => f.method === "authenticate").length,
        /Verify your Google account in \[Antigravity settings\]\(buzz:\/\/settings/.test(reply3),
        /accounts\.google\.com|owner@example\.com|secret-tok/.test(reply3),
        alert3.querySelector("a")?.getAttribute("href"),
      ]).toEqual([false, "ready", 1, 1, authBeforeResume + 1, true, false, validUrl]);

      phase = "ok";
      expect((await h.runTurn("turn-recovers-again", { senderPubkey: "peer-pubkey" })).ok).toBe(true);
      await waitForDom(() => screen.queryByRole("alert") === null);

      h.agy.state.hold = true;
      const promptCountBefore = h.agy.promptFrames.length;
      const dA = h.makeDelivery("chat-a-held", { channelId: "c-a", root: "r-a", senderPubkey: "peer-pubkey" });
      const pA = h.type.run(dA.delivery);
      await h.agy.waitForPrompt(promptCountBefore + 1);
      const spawnA = h.agy.spawns.at(-1)!;

      phase = "overlap-challenge";
      const rB = await h.runTurn("chat-b-challenge", { channelId: "c-b", root: "r-b", senderPubkey: "peer-pubkey" });
      const linkB = await screen.findByRole("link", { name: /^Verify your Google account$/i });
      expect([rB.ok, linkB.getAttribute("href"), h.type.provider.snapshot().readiness]).toEqual([false, validUrl, "ready"]);

      spawnA.releaseNextPrompt({ stopReason: "end_turn" });
      await pA;
      expect((await dA.done()).ok).toBe(true);
      await flush(10);
      expect([
        screen.queryByRole("link", { name: /^Verify your Google account$/i })?.getAttribute("href"),
        h.type.provider.snapshot().readiness,
      ]).toEqual([validUrl, "ready"]);

      phase = "ok";
      h.agy.state.hold = false;
      expect((await h.runTurn("chat-b-recovers", { channelId: "c-b", root: "r-b", senderPubkey: "peer-pubkey" })).ok).toBe(true);
      await waitForDom(() => screen.queryByRole("alert") === null);
    });
    cleanup(); localStorage.clear();

    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    const clock = useFakeClock();
    type Ctx = Parameters<typeof apply>[0];
    let wakeHit = gate<string>();
    const withWake = (ctx: Ctx) => apply({
      ...ctx,
      agents: { ...ctx.agents, supportsGuardedWake: true, wake: async (_m: string, p: AnyRec) => (wakeHit.resolve(p.text), { status: "delivered" }) },
    } as unknown as Ctx);
    try {
      let localPhase = "ok";
      await withHost(withWake, {
        agyOptions: {
          onFrame: (f: AnyRec, ctx: AnyRec) => {
            if (f.method !== "session/prompt") return false;
            const raw = JSON.stringify(f.params);
            if (localPhase === "challenge" && raw.includes("fail-verify")) {
              ctx.emit({ id: f.id, error: validationPayload(validUrl, -32000) });
              return true;
            }
            if (raw.includes("/help")) {
              upd(ctx, f.params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Available commands" } });
              endTurn(ctx, f);
              return true;
            }
            return false;
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));

        expect((await h.runTurn("park-warm", { channelId: "c-parked", root: "r-p", senderPubkey: "peer-pubkey" })).ok).toBe(true);
        const parkedSpawn = h.agy.spawns[0], parkedSid = [...h.agy.sessions.keys()][0];

        localPhase = "challenge";
        const failedVerify = await h.runTurn("fail-verify", { channelId: "c-fail", root: "r-f", senderPubkey: "peer-pubkey" });
        await waitForDom(() => screen.queryByRole("link", { name: /^Verify your Google account$/i }));
        expect([
          failedVerify.ok,
          screen.queryByRole("link", { name: /^Verify your Google account$/i })?.getAttribute("href"),
          h.type.provider.snapshot().readiness,
        ]).toEqual([false, validUrl, "ready"]);

        const promptsBeforeWake = h.agy.promptFrames.length;
        wakeHit = gate<string>();
        upd(parkedSpawn, parkedSid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "parked reply" } });
        upd(parkedSpawn, parkedSid, { sessionUpdate: "usage_update", used: 100, size: 1000 });
        const dw = h.makeDelivery("w", { channelId: "c-parked", root: "r-p", trigger: { type: "plugin", plugin: "com.squareup.antigravity", text: await wakeHit.promise } });
        const wp = h.type.run(dw.delivery);
        await flush(10);
        await clock.advance(5_000);
        await wp;
        expect([
          (await dw.done()).ok,
          h.agy.promptFrames.length,
          screen.queryByRole("link", { name: /^Verify your Google account$/i })?.getAttribute("href"),
          h.type.provider.snapshot().readiness,
        ]).toEqual([true, promptsBeforeWake, validUrl, "ready"]);

        const helpRes = await h.runTurn("/help", { channelId: "c-parked", root: "r-p", senderPubkey: "owner-pubkey" });
        await flush(10);
        expect([
          helpRes.ok,
          screen.queryByRole("link", { name: /^Verify your Google account$/i })?.getAttribute("href"),
          h.type.provider.snapshot().readiness,
        ]).toEqual([true, validUrl, "ready"]);

        localPhase = "ok";
        expect((await h.runTurn("provider-recovers", { channelId: "c-fail", root: "r-f", senderPubkey: "peer-pubkey" })).ok).toBe(true);
        await waitForDom(() => screen.queryByRole("alert") === null);
      });
    } finally { clock.restore(); cleanup(); localStorage.clear(); }
  });

  it("allows Enterprise sign-out when authMethods is omitted and keeps Google <1.5.28 logout guard", async () => {
    const entAuth = { method: "oauth-business", project: "ent-proj", location: "global" };
    seedSignedIn(localStorage, entAuth);
    await withHost(apply, { agyOptions: { authMethods: undefined, supportsLogout: true } }, async (h) => {
      await h.type.provider.check();
      const res = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
      expect([
        res.ok,
        h.agy.frames.filter((f) => f.method === "logout").length,
        h.type.provider.snapshot().readiness,
      ]).toEqual([true, 1, "attention"]);
    });

    localStorage.clear();
    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    await withHost(apply, { agyOptions: { serverVersion: "1.5.27", authMethods: undefined, supportsLogout: true } }, async (h) => {
      await h.type.provider.check();
      const res = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
      expect([
        res.ok,
        h.agy.frames.filter((f) => f.method === "logout").length,
        h.type.provider.snapshot().readiness,
        /1\.5\.28/i.test((h.replies.at(-1) ?? "") + (res.error ?? "")),
      ]).toEqual([false, 0, "ready", true]);
    });

    localStorage.clear();
    seedSignedIn(localStorage, { method: "oauth-personal", project: "", location: "" });
    await withHost(apply, { agyOptions: { serverVersion: "1.5.28", authMethods: undefined, supportsLogout: true } }, async (h) => {
      await h.type.provider.check();
      const res = await h.runTurn("/logout", { senderPubkey: "owner-pubkey" });
      expect([res.ok, h.agy.frames.filter((f) => f.method === "logout").length, h.type.provider.snapshot().readiness]).toEqual([true, 1, "attention"]);
    });
  });

  it("refreshes stale models silently in background on 30m TTL or version change without disrupting active flows", async () => {
    const clock = useFakeClock();
    try {
      const freshModels = { auth: DEFAULT_AUTH, ...DEFAULT_OFFERED, refreshedAt: clock.now(), version: "1.5.28" };
      const st = createMemoryAgentStore({
        [AUTH_KEY]: JSON.stringify(DEFAULT_AUTH),
        [SIGNED_IN_KEY]: JSON.stringify(DEFAULT_AUTH),
        [MODELS_KEY]: JSON.stringify(freshModels),
        [INSTALL_KEY]: JSON.stringify({ version: "1.5.28", installedAt: clock.now() }),
      });
      let bgFailRemoved: ReturnType<typeof gate<void>> | undefined;
      await withHost(apply, {
        agentStorage: st,
        commandHandlers: {
          "setup-folder": async (i?: string) => {
            if (i?.startsWith("remove\n")) bgFailRemoved?.resolve();
            return i === "new\n" ? "/tmp/buzz-antigravity-setup-Bg123456\n" : i?.startsWith("children\n") ? "absent\n" : "";
          },
        },
      }, async (h) => {
        await h.type.provider.check();
        const Tab = h.type.tabs.find((t: AnyRec) => t.id === "settings").component;
        const v1 = render(React.createElement(Tab, {
          agent: { key: "owner/agent", config: h.defaultConfig() },
          settingsSection: "identity",
          save: async () => {},
        }));
        await flush(20);
        expect(h.agy.spawns).toHaveLength(0);
        v1.unmount();

        h.agy.state.models = [
          { id: "gemini-pro-next", label: "Gemini Pro Next", efforts: [{ id: "high", label: "High" }] },
        ];
        clock.shift(30 * 60_000 + 1_000);
        const v2 = render(React.createElement(Tab, {
          agent: { key: "owner/agent", config: h.defaultConfig() },
          settingsSection: "identity",
          save: async () => {},
        }));
        await h.waitForProvider(() => {
          const raw = st.get(MODELS_KEY);
          return !!raw && JSON.parse(raw).models?.some((m: AnyRec) => m.id === "gemini-pro-next");
        });
        const saved = JSON.parse(st.get(MODELS_KEY) ?? "{}");
        expect([
          h.type.provider.snapshot().readiness,
          saved.models.map((m: AnyRec) => m.id),
          saved.refreshedAt >= clock.now(),
        ]).toEqual(["ready", ["gemini-pro-next"], true]);
        v2.unmount();

        const CM = h.type.CreateModel;
        h.agy.state.authError = { code: -32603, message: "transient background failure" };
        clock.shift(30 * 60_000 + 1_000);
        const failBefore = h.agy.spawns.length;
        bgFailRemoved = gate<void>();
        const v3 = render(React.createElement(CM, { config: h.defaultConfig(), onChange: () => {}, disabled: false }));
        await h.agy.waitForFrame((f) => f.method === "authenticate" && h.agy.spawns.length > failBefore);
        await bgFailRemoved.promise;
        await flush(10);
        const afterFail = JSON.parse(st.get(MODELS_KEY) ?? "{}");
        expect([h.type.provider.snapshot().readiness, afterFail.models.map((m: AnyRec) => m.id)]).toEqual(["ready", ["gemini-pro-next"]]);
        v3.unmount();
      });

      const signedOutStore = createMemoryAgentStore();
      const spawnsOut: AnyRec[] = [];
      const accOut = new Account({
        spawn: async (id, so) => { spawnsOut.push({ id, so }); return { write: async () => {}, end: async () => {}, kill: async () => {}, exited: Promise.resolve(0) }; },
        profile: async () => "/home/tester/.local/state/buzz-antigravity\n",
        shellKey: async () => "fake-key",
        setupFolder: async () => "/tmp/buzz-antigravity-setup-Out12345\n",
      }, createStore(signedOutStore, localStorage), false);
      accOut.refreshIfStale("1.6.4");
      await flush(10);
      expect(spawnsOut).toHaveLength(0);
      accOut.dispose();

      const busyStore = signedStore();
      const holdAuth = gate<void>();
      let busySpawns = 0;
      await withHost(apply, {
        agentStorage: busyStore,
        agyOptions: {
          onFrame: async (f: AnyRec) => {
            if (f.method === "authenticate" && busySpawns === 1) await holdAuth.promise;
            return false;
          },
        },
        onSpawn: async () => { busySpawns++; return null; },
      }, async (h) => {
        const acc = new Account({
          spawn: h.agy.spawn,
          profile: async () => "/home/tester/.local/state/buzz-antigravity\n",
          shellKey: async () => "fake-key",
          setupFolder: async (i?: string) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-Busy1234\n" : ""),
        }, createStore(busyStore, localStorage), false);
        const manual = acc.refresh();
        await h.agy.waitForFrame((f) => f.method === "authenticate");
        acc.refreshIfStale("1.6.4");
        await flush(10);
        expect(h.agy.spawns).toHaveLength(1);
        holdAuth.resolve();
        expect(await manual).toBeUndefined();
        acc.dispose();
      });
    } finally { clock.restore(); cleanup(); localStorage.clear(); }
  });

  it("confirms sign-out via disposable probe before invalidating and keeps sign-in on crash-log keyring network error", async () => {
    seedSignedIn();
    let authCalls = 0;
    await withHost(apply, {
      agyOptions: {
        onFrame: (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "authenticate" && ++authCalls === 1) {
            ctx.emit({ id: f.id, error: { code: -32000, message: "Transient unauth" } });
            return true;
          }
          return false;
        },
      },
    }, async (h) => {
      await h.type.provider.check();
      const r1 = await h.runTurn("transient-auth");
      expect([
        r1.ok,
        Boolean(r1.signedOut),
        h.type.provider.snapshot().readiness,
        h.agy.spawns.length,
        h.agy.spawns[1].args.some((a: string) => a.endsWith("-helper")),
      ]).toEqual([false, false, "ready", 2, true]);
      const r2 = await h.runTurn("recovers-next");
      expect(r2.ok).toBe(true);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      agyOptions: { authError: { code: -32000, message: "Real sign-out" } },
    }, async (h) => {
      await h.type.provider.check();
      const r = await h.runTurn("confirmed-sign-out");
      expect([
        r.ok,
        r.signedOut,
        Boolean(r.connectionLost),
        h.type.provider.snapshot().readiness,
        h.agy.spawns.some((s) => s.args.some((a: string) => a.endsWith("-helper"))),
      ]).toEqual([false, true, false, "attention", true]);
    });

    const outageLines = [
      "I0415 12:00:00.000000 12345 server.go:90] ACP Request received: authenticate",
      "I0415 12:00:00.100000 12345 keyring.go:100] keyringAuth: loaded token",
      "W0415 12:00:01.000000 12345 keyring.go:142] keyringAuth: token validation failed due to network error: dial tcp: i/o timeout",
    ].join("\n");
    const authRejectLines = [
      "I0415 12:01:00.000000 12345 server.go:90] ACP Request received: authenticate",
      "I0415 12:01:00.100000 12345 keyring.go:100] keyringAuth: loaded token",
      "W0415 12:01:00.500000 12345 keyring.go:142] keyringAuth: invalid_grant",
    ].join("\n");
    expect([
      isCrashLogKeyringNetworkError(`DF 99999\nLOG\n==> acp-1.log <==\n${outageLines}\n\n==> acp-2.log <==\n${authRejectLines}\n`),
      isCrashLogKeyringNetworkError(`DF 99999\nLOG\n==> acp-1.log <==\n${authRejectLines}\n\n==> acp-2.log <==\n${outageLines}\n`),
      isCrashLogKeyringNetworkError(`DF 99999\nLOG\n==> acp-1.log <==\n${outageLines}\n\n==> acp-2.log <==\n`),
      isCrashLogKeyringNetworkError(`LOG\n${outageLines}\n${authRejectLines}\n`),
      isCrashLogKeyringNetworkError(`LOG\n${authRejectLines}\n${outageLines}\n`),
    ]).toEqual([false, true, false, false, true]);

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i?.startsWith("crash-log\n")) {
            return `DF 99999\nLOG\n==> acp-1.log <==\n${outageLines}\n\n==> acp-2.log <==\n${authRejectLines}\n`;
          }
          return i === "new\n" ? "/tmp/buzz-antigravity-setup-Off23456\n" : i?.startsWith("children\n") ? "absent\n" : "";
        },
      },
      agyOptions: { authError: { code: -32000, message: "Unauth" } },
    }, async (h) => {
      await h.type.provider.check();
      const r = await h.runTurn("stale-outage-signed-out");
      expect([r.ok, r.signedOut, Boolean(r.connectionLost), h.type.provider.snapshot().readiness]).toEqual([false, true, false, "attention"]);
    });

    localStorage.clear(); seedSignedIn();
    const crashTargets: string[] = [];
    await withHost(apply, {
      commandHandlers: {
        "setup-folder": async (i?: string) => {
          if (i?.startsWith("crash-log\n")) {
            crashTargets.push(i);
            return `LOG\n${outageLines}\n`;
          }
          return i === "new\n" ? "/tmp/buzz-antigravity-setup-Off12345\n" : i?.startsWith("children\n") ? "absent\n" : "";
        },
      },
      agyOptions: { authError: { code: -32603, message: "No browser is available here" } },
    }, async (h) => {
      await h.type.provider.check();
      const r = await h.runTurn("keyring-offline");
      const out = h.replies.join("\n") + (r.error ?? "");
      expect([
        r.ok,
        Boolean(r.signedOut),
        r.connectionLost,
        h.type.provider.snapshot().readiness,
        out.includes(copy.error.authOffline),
        crashTargets.length > 0,
      ]).toEqual([false, false, true, "ready", true, true]);
    });
  });

  it("handles eligibility failures, trims shell GEMINI_API_KEY, classifies ENOEXEC/EACCES spawns, and leaves NO_PROXY unset in spawn env", async () => {
    await withHost(apply, {
      agyOptions: { authError: { code: -32603, message: "Eligibility check failed: region unsupported\nsecret-tail" } },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      await waitForDom(() => /eligibility check failed: region unsupported/i.test(document.body.textContent ?? ""));
      expect(document.body.textContent).not.toContain("secret-tail");
    });
    cleanup();

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      shellKey: "  trimmed-api-key \n",
      commandHandlers: {
        profile: async () => "/home/tester/.local/state/buzz-antigravity\n\n",
      },
    }, async (h) => {
      expect((await h.runTurn("trim-and-preserve-noproxy")).ok).toBe(true);
      const env = h.agy.spawns[0].env;
      expect([env.GEMINI_API_KEY, "NO_PROXY" in env, "no_proxy" in env]).toEqual(["trimmed-api-key", false, false]);
    });

    localStorage.clear(); seedSignedIn();
    await withHost(apply, {
      onSpawn: async () => { throw Object.assign(new Error("spawn agy ENOEXEC"), { code: "ENOEXEC" }); },
    }, async (h) => {
      const r = await h.runTurn("wrong-arch"), out = h.replies.join("\n") + (r.error ?? "");
      expect([r.ok, out.includes(copy.error.wrongArchitecture)]).toEqual([false, true]);
    });

    localStorage.clear();
    await withHost(apply, {
      onSpawn: async () => { throw Object.assign(new Error("spawn agy EACCES"), { code: "EACCES" }); },
    }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      fireEvent.change(screen.getByRole("combobox", { name: /sign-in method|method/i }), { target: { value: "gemini-api-key" } });
      fireEvent.click(screen.getByRole("button", { name: /connect/i }));
      await waitForDom(() => (document.body.textContent ?? "").includes(copy.error.permissionDenied));
      expect(document.body.textContent).toContain(copy.error.permissionDenied);
    });
  });
});
