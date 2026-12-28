import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { apply } from "./index";
import { Activity, cut, cutTail, type Conversation } from "./activity";
import { formatContextNote, toTranscript } from "./activity-tab";
import { transcriptSteps } from "./child-transcript";
import { createStore } from "./config";
import { boundedValue, extractSearchTitle, extractToolDiffs, stepFromUpdate, tailKept, type ToolSnapshot } from "./tools";
import { ACTIVITY_KEY, type AnyRec, createBuzzHost, createMemoryAgentStore, createMockPluginUi, endTurn, flush, gate, onPrompt, resetDomEnv, seedSignedIn, toolCall, toolUpd, upd, useFakeClock, waitForDom, withHost } from "../test/harness.test-utils";

afterEach(() => { cleanup(); resetDomEnv(); });
const uiLog = () => ({ buttons: [], fields: [], relativeTimes: [] } as AnyRec);
const agentObj = (cfg: AnyRec) => ({ key: "owner/agent", pubkey: "a".repeat(64), name: "Clover", config: cfg });

describe("Activity tab, Transcript, SettingsTab, Create & ProviderDialogBody", () => {
  it("persists Activity <=1 MB, caps 30 convos, reloads working->unknown via native Transcript, passes Unix seconds to RelativeTime & deduplicates Buzz sends", async () => {
    seedSignedIn();
    const sharedStore = createMemoryAgentStore();
    const h1 = createBuzzHost(apply, { agentStorage: sharedStore, agyOptions: { hold: true } }), d0 = h1.makeDelivery("in flight"), runP = h1.type.run(d0.delivery);
    await h1.agy.waitForPrompt(1); await flush();
    const snap = h1.activityText();
    expect(snap).toContain("in flight"); expect(snap.length).toBeLessThanOrEqual(1_000_000);
    const snapEntries = [...sharedStore.map.entries()].filter(([k]) => k.startsWith(`${ACTIVITY_KEY}/`));
    h1.unload(); await runP.then(() => undefined, () => undefined);
    for (const [k, v] of snapEntries) sharedStore.map.set(k, v);

    const loaded: AnyRec[] = [], opened: AnyRec[] = [], log = uiLog();
    let hRef!: AnyRec;
    await withHost(apply, {
      agentStorage: sharedStore,
      ctxUi: createMockPluginUi(log),
      agentsUi: {
        Transcript: (p: AnyRec) => {
          const [tr, setTr] = React.useState<AnyRec>({ turns: [] });
          React.useEffect(() => { const ac = new AbortController(); Promise.resolve(p.read(ac.signal)).then((r) => { if (r) { loaded.push(r); setTr(r); } }); return () => ac.abort(); }, [p.readKey, p.readAgain]);
          return React.createElement("div", null, ...(tr.turns ?? []).map((t: AnyRec, i: number) => React.createElement("span", { key: i }, t.outcome ?? "")), React.createElement("button", { onClick: () => p.openConversation?.({ channelId: "chan-1", root: "root-1" }) }, "Open Conv"));
        },
        Subview: ({ children }: AnyRec) => React.createElement("div", null, children),
        useOpenTranscript: () => { const [open, show] = React.useState<AnyRec | undefined>(undefined); return { open, show, back: () => show(undefined) }; },
      },
      agyOptions: {
        onFrame: onPrompt((f, ctx) => {
          const sid = f.params.sessionId;
          toolCall(ctx, sid, "ok-s", "Run mcp_buzz_send?", { rawInput: { text: "posted ok" } }); toolUpd(ctx, sid, "ok-s", "completed", { rawOutput: { id: "evt-ok" } });
          toolCall(ctx, sid, "bad-s", "mcp_buzz_send", { name: "mcp_buzz_send", rawInput: { text: "failed" } }); toolUpd(ctx, sid, "bad-s", "failed");
          upd(ctx, sid, { sessionUpdate: "notice", severity: "warning", title: "Heads up", description: "Detail" });
          if (f.params.prompt?.some((b: AnyRec) => b.text?.includes("dedup-check"))) {
            for (const [id, cmd] of [
              ["n1", "nice -n 10 cargo test"], ["n2", "nice -19 -- vitest"], ["n3", "nice"],
              ["t1", "time -p pytest"], ["t2", "time -- go test"], ["t3", "time nice -n 5 rustc"], ["t4", "time"],
            ]) {
              toolCall(ctx, sid, id, "run_command", { kind: "execute", rawInput: { CommandLine: cmd } });
            }
            toolCall(ctx, sid, "bz-fb", "Run mcp_buzz_read?", { name: "custom_alias" });
            toolCall(ctx, sid, "ct1", "run_command", { kind: "execute", rawInput: { CommandLine: "echo thai" } });
            toolUpd(ctx, sid, "ct1", "completed", { content: [{ type: "content", content: { type: "text", text: `${"x".repeat(100)}คำ${"y".repeat(7999)}` } }] });
            toolCall(ctx, sid, "ct2", "run_command", { kind: "execute", rawInput: { CommandLine: "echo skin" } });
            toolUpd(ctx, sid, "ct2", "completed", { content: [{ type: "content", content: { type: "text", text: `${"x".repeat(100)}a\u{1F3FD}${"y".repeat(7998)}` } }] });
            toolCall(ctx, sid, "ct3", "run_command", { kind: "execute", rawInput: { CommandLine: "echo wave" } });
            toolUpd(ctx, sid, "ct3", "completed", { content: [{ type: "content", content: { type: "text", text: `${"x".repeat(100)}👋🏽${"y".repeat(7998)}` } }] });
            toolCall(ctx, sid, "ex-fail", "run_command", { kind: "execute", rawInput: { CommandLine: "false" } });
            toolUpd(ctx, sid, "ex-fail", "completed", { content: [{ type: "content", content: { type: "text", text: "error output\nCommand exited with code 1" } }] });
            toolCall(ctx, sid, "ex-zero", "run_command", { kind: "execute", rawInput: { CommandLine: "echo ok" } });
            toolUpd(ctx, sid, "ex-zero", "completed", { rawOutput: { exitCode: 0 }, content: [{ type: "content", content: { type: "text", text: "Process exited with code 2" } }] });
            toolCall(ctx, sid, "ex-txt0", "run_command", { kind: "execute", rawInput: { CommandLine: "true" } });
            toolUpd(ctx, sid, "ex-txt0", "completed", { content: [{ type: "content", content: { type: "text", text: "Command exited with code 0" } }] });
            toolCall(ctx, sid, "ti-send", "mcp_buzz_tool_call", { name: "mcp_buzz_tool_call", rawInput: { tool_input: { name: "send", arguments: { text: "via tool_input" } } } });
            toolUpd(ctx, sid, "ti-send", "failed");
            upd(ctx, sid, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "\n\n" } });
            upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } });
            upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "a" } });
            upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } });
            upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "b" } });
            void hRef.mcp.rpc(hRef.mcp.latestUrl(), "tools/call", { name: "send", arguments: { text: "posted ok" } }).then(() => {
              upd(ctx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } });
              endTurn(ctx, f);
            });
            return;
          }
          endTurn(ctx, f);
        }),
      },
    }, async (h) => {
      hRef = h;
      const Tab = h.type.tabs.find((t: AnyRec) => t.id === "activity").component;
      render(React.createElement(Tab, { agent: agentObj(h.defaultConfig()), conversation: { channelId: "chan-1", root: "root-1" }, openConversation: (t: AnyRec) => opened.push(t) }));
      for (const rt of log.relativeTimes) expect(rt.time).toBeLessThan(10_000_000_000);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /View transcript/i })); await flush(20); });
      expect(loaded.at(-1)?.turns?.[0]?.outcome).toBe("unknown");
      fireEvent.click(screen.getByRole("button", { name: "Open Conv" })); expect(opened).toHaveLength(1);
      await h.runTurn("dedup-check", { channelId: "chan-1", root: "root-1" });
      await act(async () => { await flush(20); });
      const items: AnyRec[] = loaded.at(-1)?.turns?.at(-1)?.items ?? [];
      expect(items.some((i) => i.type === "message" && i.posted && i.text === "posted ok")).toBe(true);
      expect(items.some((i) => i.type === "message" && !i.posted && i.text === "a\n\nb")).toBe(true);
      expect(items.some((i) => (i.type === "message" || i.type === "thought") && !String(i.text ?? "").trim())).toBe(false);
      expect(items.some((i) => i.type === "tool" && i.toolCallId === "ok-s")).toBe(false);
      expect(items.some((i) => i.type === "tool" && i.toolCallId === "bad-s")).toBe(true);
      const tailOf = (id: string) => String(items.find((i) => i.toolCallId === id)?.output ?? "").split("\n\n").slice(1).join("\n\n");
      expect([tailOf("ct1").startsWith("\u0e33"), tailOf("ct2").startsWith("\u{1F3FD}"), tailOf("ct3").startsWith("\u{1F3FD}"), tailOf("ct1").startsWith("y"), tailOf("ct2").startsWith("y"), tailOf("ct3").startsWith("y")]).toEqual([false, false, false, true, true, true]);
      const statusOf = (id: string) => items.find((i) => i.toolCallId === id)?.status;
      expect([statusOf("ex-fail"), statusOf("ex-zero"), statusOf("ex-txt0")]).toEqual(["failed", "completed", "completed"]);
      expect(items.find((i) => i.toolCallId === "ti-send")?.title).toBe("buzz.send");
      expect([
        cut("abcdef", 3), cutTail("abcdef", 3),
        cut("abc\r\ndef", 4), cutTail("abc\r\ndef", 4),
        cut("abက\u102Bcd", 3), cutTail("abက\u102Bcd", 3),
        cut(`${"a".repeat(20_000)}👩‍👩‍👧‍👦${"b".repeat(20_000)}`, 20_004),
        cutTail(`${"a".repeat(20_000)}👩‍👩‍👧‍👦${"b".repeat(20_000)}`, 20_004),
      ]).toEqual(["abc", "def", "abc", "def", "ab", "cd", "a".repeat(20_000), "b".repeat(20_000)]);
      expect(h.steps).toEqual(expect.arrayContaining([
        { tool: "send", target: undefined, origin: "buzz" },
        { tool: "read", target: undefined, origin: "buzz" },
        { tool: "Shell", target: "cargo", origin: undefined },
        { tool: "Shell", target: "vitest", origin: undefined },
        { tool: "Shell", target: "nice", origin: undefined },
        { tool: "Shell", target: "pytest", origin: undefined },
        { tool: "Shell", target: "go", origin: undefined },
        { tool: "Shell", target: "rustc", origin: undefined },
        { tool: "Shell", target: "time", origin: undefined },
      ]));
      await flush();
      expect(h.activityText()).toContain('"messageTool":true');
      for (let i = 0; i < 32; i++) await h.runTurn(`c-${i}`, { channelId: `c-${i}`, root: `r-${i}` });
      await flush(30);
      expect(h.activityRows().length).toBeLessThanOrEqual(30);
      expect(h.activityText().length).toBeLessThanOrEqual(1_000_000);
    });
  });

  it("renders native SettingsTab, ProviderDialogBody & CreateModel with Session scope, Sign in again, focus handoff, grouped models & unavailable hint", async () => {
    seedSignedIn();
    await withHost(apply, { present: false, ctxUi: createMockPluginUi(uiLog()) }, async (h) => {
      await h.type.provider.check();
      const Tab = h.type.tabs.find((t: AnyRec) => t.id === "settings").component, saved: AnyRec[] = [];
      let failSave = false;
      render(React.createElement(Tab, {
        agent: { key: "owner/agent", config: { ...h.defaultConfig(), model: "retired-model", effort: "weird" } },
        settingsSection: "identity",
        save: async (n: AnyRec) => { if (failSave) throw new Error("Save failed"); saved.push(n); },
      }));
      expect(document.body.textContent).toMatch(/retired-model \(unavailable\)/);
      fireEvent.change(screen.getByRole("combobox", { name: /^Model$/i }), { target: { value: "gemini-deep" } });
      failSave = true;
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Save$/i })); await flush(); });
      const errAlert = screen.getByRole("alert");
      expect([errAlert.textContent, document.activeElement === errAlert]).toEqual(["Save failed", true]);
      failSave = false;
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Save$/i })); await flush(); });
      expect(saved.at(-1)?.model).toBe("gemini-deep"); cleanup();

      render(React.createElement(Tab, { agent: { key: "owner/agent", config: { ...h.defaultConfig(), model: "route:auto" } }, settingsSection: "identity", save: async (n: AnyRec) => { saved.push(n); } }));
      expect([document.body.textContent?.includes("Route (auto)"), document.body.textContent?.includes("unavailable"), screen.queryByRole("combobox", { name: /^Thinking$/i })]).toEqual([true, false, null]); cleanup();

      render(React.createElement(Tab, { agent: { key: "owner/agent", config: h.defaultConfig() }, settingsSection: "runtime", save: async (n: AnyRec) => { saved.push(n); } }));
      expect(screen.getByRole("combobox", { name: /^Session scope$/i })).toBeTruthy();
      fireEvent.change(screen.getByLabelText(/Workspace/i), { target: { value: "relative/bad" } });
      expect(document.body.textContent).toMatch(/absolute or ~\//i);
      fireEvent.click(screen.getByRole("button", { name: /Open setup/i }));
      expect(h.opened[0]).toMatchObject({ kind: "settings", section: "agents" });
    });
    cleanup(); localStorage.clear();

    await withHost(apply, { ctxUi: createMockPluginUi(uiLog()) }, async (h) => {
      await h.type.provider.check();
      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      expect(screen.getByRole("heading", { name: /Connection/i })).toBeTruthy();
      const sel = screen.getByRole("combobox", { name: /sign-in method|method/i }), opts = [...sel.querySelectorAll("option")].map((o) => o.textContent ?? "");
      expect(opts).toEqual(["Google account", "Gemini Enterprise", "Gemini API key", "Agent Platform (Vertex AI)"]);
      fireEvent.change(sel, { target: { value: "oauth-business" } }); fireEvent.click(screen.getByRole("button", { name: /Sign in/i })); await flush();
      expect(document.body.textContent).toMatch(/project/i);
      fireEvent.change(sel, { target: { value: "agent-platform" } }); fireEvent.click(screen.getByRole("button", { name: /Connect/i })); await flush();
      expect(document.body.textContent).toMatch(/project/i);
      cleanup();
      const ready: boolean[] = [], CM = h.type.CreateModel;
      const v = render(React.createElement(CM, { config: { ...h.defaultConfig(), workspace: "rel/bad" }, onChange: () => {}, onReadyChange: (r: boolean) => ready.push(r), disabled: false }));
      expect(ready.at(-1)).toBe(false);
      v.rerender(React.createElement(CM, { config: h.defaultConfig(), onChange: () => {}, onReadyChange: (r: boolean) => ready.push(r), disabled: false }));
      expect(ready.at(-1)).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: /Sign in/i })); expect(screen.queryByRole("dialog")).not.toBeNull();
    });
    cleanup();

    const multiCatalog = {
      defaultModel: "gemini-3-pro",
      models: [
        { id: "gemini-10", label: "Gemini 10" },
        { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
        { id: "gemini-3-pro", label: "Gemini 3 Pro" },
        { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
        { id: "custom-model", label: "Custom Alpha" },
      ],
    };
    seedSignedIn(localStorage, { method: "oauth-business", project: "ent-proj", location: "global" }, multiCatalog);
    let authGate: ReturnType<typeof gate<void>> | null = null;
    await withHost(apply, {
      agyOptions: {
        hold: true,
        models: multiCatalog.models,
        defaultModel: multiCatalog.defaultModel,
        onFrame: async (f: AnyRec, ctx: AnyRec) => {
          if (f.method === "authenticate" && authGate) {
            await authGate.promise;
            if (ctx.state.authError) { ctx.emit({ id: f.id, error: ctx.state.authError }); return true; }
          }
          return false;
        },
      },
      ctxUi: createMockPluginUi(uiLog()),
    }, async (h) => {
      await h.type.provider.check();
      const heldTurn = h.makeDelivery("active-ent-turn", { channelId: "chan-ent", root: "root-ent", config: { model: "gemini-3-pro" } });
      const turnP = h.type.run(heldTurn.delivery);
      await h.agy.waitForPrompt(1);
      const turnSpawn = h.agy.spawns.at(-1)!;

      render(React.createElement(h.type.provider.DialogBody, { onClose: () => {} }));
      expect(screen.queryByRole("alert")).toBeNull();
      const signOutBtn = screen.getByRole("button", { name: /^Sign out$/i });
      signOutBtn.focus();
      await act(async () => { fireEvent.click(signOutBtn); });
      expect([document.body.textContent?.includes("Sign out of Antigravity"), document.activeElement?.tagName]).toEqual([true, "BUTTON"]);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i })); });
      expect(document.activeElement?.tagName).toBe("BUTTON");

      authGate = gate<void>();
      h.agy.state.authError = { code: -32603, message: "temporarily unavailable" };
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i })); });
      expect(document.activeElement?.textContent).toBe("Cancel");
      authGate.resolve();
      await act(async () => { await waitForDom(() => screen.queryByRole("button", { name: /^Retry sign-in$/i })); await flush(10); });
      expect([document.activeElement?.textContent, turnSpawn.killed, turnSpawn.ended]).toEqual(["Retry sign-in", 0, 0]);
      const failAlert = screen.getByRole("alert");
      expect([failAlert.getAttribute("data-tone"), screen.queryByRole("status")]).toEqual(["danger", null]);

      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i })); });
      expect([document.body.textContent?.includes("Running agents sharing it will stop"), turnSpawn.killed, document.activeElement?.textContent]).toEqual([true, 0, "Retry sign-in"]);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i })); });
      expect([turnSpawn.killed, document.activeElement?.textContent]).toEqual([0, "Retry sign-in"]);

      fireEvent.change(screen.getByLabelText(/GCP project/i), { target: { value: "ent-proj-2" } });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i })); });
      expect([document.body.textContent?.includes("Change Antigravity sign-in on this computer"), turnSpawn.killed]).toEqual([true, 0]);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i })); });
      fireEvent.change(screen.getByLabelText(/GCP project/i), { target: { value: "ent-proj" } });

      h.agy.state.authError = null;
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i })); });
      authGate = gate<void>();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry sign-in$/i })); });
      expect(document.activeElement?.textContent).toBe("Cancel");
      authGate.resolve();
      await act(async () => { await waitForDom(() => screen.queryByRole("button", { name: /^Refresh models$/i })); await turnP; await flush(10); });
      expect([document.activeElement?.tagName, (await heldTurn.done()).stopped]).toEqual(["BUTTON", true]);

      authGate = gate<void>();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Refresh models$/i })); });
      expect(document.activeElement?.textContent).toBe("Cancel");
      authGate.resolve();
      await act(async () => { await waitForDom(() => screen.queryByRole("button", { name: /^Refresh models$/i })); await flush(10); });
      expect(document.activeElement?.tagName).toBe("BUTTON");

      const ready: boolean[] = [], CM = h.type.CreateModel;
      const v = render(React.createElement(CM, { config: { ...h.defaultConfig(), model: "retired-model" }, onChange: () => {}, onReadyChange: (r: boolean) => ready.push(r), disabled: false }));
      expect([ready.at(-1), screen.getByRole("alert").textContent]).toEqual([false, "This model isn't available. Choose another model to continue."]);
      const modelSelect = screen.getByRole("combobox", { name: /^Model$/i });
      expect([...modelSelect.querySelectorAll("optgroup")].map((g) => g.getAttribute("label"))).toEqual(["Claude", "Gemini", "Other"]);
      const geminiOpts = [...modelSelect.querySelectorAll('optgroup[label="Gemini"] option')].map((o) => o.textContent);
      expect(geminiOpts).toEqual(["Gemini 2.5 Pro", "Gemini 3 Pro", "Gemini 10"]);
      v.rerender(React.createElement(CM, { config: { ...h.defaultConfig(), model: "gemini-3-pro" }, onChange: () => {}, onReadyChange: (r: boolean) => ready.push(r), disabled: false }));
      expect([ready.at(-1), screen.queryByRole("alert")]).toEqual([true, null]);
      v.unmount();

      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i })); });
      expect([document.body.textContent?.includes("Running agents sharing it will stop"), document.activeElement?.textContent]).toEqual([true, "Sign in again"]);
      const authBefore = h.agy.frames.length;
      authGate = gate<void>();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Sign in again$/i })); });
      await h.agy.waitForFrame((f) => f.method === "authenticate" && h.agy.frames.indexOf(f) >= authBefore);
      const other = document.createElement("input");
      document.body.append(other);
      other.focus();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i })); });
      expect([document.activeElement === other, h.type.provider.snapshot().readiness]).toEqual([true, "attention"]);
      other.remove();
      authGate.resolve();
      cleanup();
    });
  });

  it("normalizes command output, redacts base64/data:image, falls back to description, catches bare Exit code, terminalizes dangling tools & guards clock skew", async () => {
    expect([
      boundedValue({ type: "image", base64: "AAAA" }).value,
      boundedValue({ mimeType: "IMAGE/PNG", base64: "BBBB" }).value,
      boundedValue("  data:image/png;base64,CCCC").value,
      boundedValue(`data:image/${";".repeat(2000)}\nafter`).value,
      boundedValue(`data:image/png;charset=utf-8;base64,${"A".repeat(76)}\n${"B".repeat(76)}\n${" ".repeat(2000)}!`).value,
      boundedValue(`data:image/svg+xml,<svg>;base64,AAAA\n${"B".repeat(76)}\nkeep`).value,
      boundedValue("Preview: data:image/png;base64,iVBORw0KGgoAAAANSUhEUg== (1x1)").value,
      boundedValue('{"preview":"data:image/png;base64,JSON_INLINE_SECRET","icon":"data:image/svg+xml,<svg xmlns=\\"http://www.w3.org/2000/svg\\"></svg>","ok":true}').value,
      boundedValue('{"escaped":"data:image\\/png;base64,SLASH\\/SECRET==","wrapped":"data:image/png;base64,' + "A".repeat(76) + "\\n" + "B".repeat(76) + '\\nJSONWRAPPEDAAA=="}').value,
      boundedValue("![a](data:image/png;base64,MD_ONE) and <img src=\"data:image/jpeg;base64,HTML_TWO\">").value,
      boundedValue("Supported: data:image/png, data:image/jpeg").value,
      boundedValue("data:image/png, data:image/jpeg").value,
      boundedValue("data:image/png;base64,.PVT_BLOB_REST").value,
      boundedValue("data:image/png;base64,AAAA.BBBB").value,
      boundedValue("data:image/png,AAA BBB").value,
      boundedValue(`{"img":"data:image/png;base64,${"A".repeat(67)}JJJJ_KKKK\\nLLLLMMMMNN==","ok":true}`).value,
      boundedValue("Asset hint: data:image/png;base64,\n0123456789abcdef\n0123456789abcdef").value,
      boundedValue(`{"img":"data:image/png;base64,${"A".repeat(64)}"}\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`).value,
      boundedValue('Note: 5" screen data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"></svg> ok').value,
      boundedValue('{"preview":"Preview: data:image/svg+xml,<svg><rect>","ok":true}').value,
      boundedValue("data:image/svg+xml,<svg><\\/svg> ".repeat(200)).value,
      boundedValue("Use data:image/png;base64, then paste base64 here").value,
      boundedValue("Use data:image/png;base64, then see RFC2397_SPEC").value,
      boundedValue("Supported: data:image/png;base64, data:image/jpeg;base64,").value,
      boundedValue(" ".repeat(400) + "data:image/png, ".repeat(25)).value,
      boundedValue(`data:image/png;base64,iVBORw0KGgoA after-wrapped-image-ok`).value,
      boundedValue(`data:image/png;base64, ${"A".repeat(4096)}`).value,
      boundedValue(`{"preview":"<img src='data:image/svg+xml,%3Csvg%2F%3E","ok":true}`).value,
      boundedValue(`{"preview":"Preview: data:image/svg+xml,<svg><svg></svg><text>inside</text></svg> (ok)","ok":true}`).value,
      boundedValue(`{"preview":"Preview: data:image/svg+xml,<svg><svg\\/><text>nested</text><\\/svg > (ok)","ok":true}`).value,
      boundedValue(`{"preview":"Preview: data:image/svg+xml,%3Csvg%2F%3E\\nkept","ok":true}`).value,
      boundedValue(`{"preview":"Preview: data:image/svg+xml,%3Csvg%2F%3E\\tkept","ok":true}`).value,
      boundedValue(`{"note":"data:image/png;base64, iVBO\\\\tRw0KGgoAAAANSUhEUg==","ok":true}`).value,
      boundedValue(`{"preview":"data:image/png;base64,iVBORw0KGgoA AAANSUhEUgAA","ok":true}`).value,
    ]).toEqual([
      { type: "image", base64: "[Image]" },
      { mimeType: "IMAGE/PNG", base64: "[Image]" },
      "[Image]",
      "[Image]\nafter",
      `[Image]\n${" ".repeat(2000)}!`,
      `[Image]\n${"B".repeat(76)}\nkeep`,
      "Preview: [Image] (1x1)",
      '{"preview":"[Image]","icon":"[Image]","ok":true}',
      '{"escaped":"[Image]","wrapped":"[Image]"}',
      '![a]([Image]) and <img src="[Image]">',
      "Supported: data:image/png, data:image/jpeg",
      "data:image/png, data:image/jpeg",
      "[Image]",
      "[Image]",
      "[Image]",
      '{"img":"[Image]","ok":true}',
      "Asset hint: data:image/png;base64,\n0123456789abcdef\n0123456789abcdef",
      '{"img":"[Image]"}\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      'Note: 5" screen [Image] ok',
      '{"preview":"Preview: [Image]","ok":true}',
      "[Image] ".repeat(200),
      "Use data:image/png;base64, then paste base64 here",
      "Use data:image/png;base64, then see RFC2397_SPEC",
      "Supported: data:image/png;base64, data:image/jpeg;base64,",
      " ".repeat(400) + "data:image/png, ".repeat(25),
      "[Image] after-wrapped-image-ok",
      "[Image]",
      '{"preview":"<img src=\'[Image]","ok":true}',
      '{"preview":"Preview: [Image] (ok)","ok":true}',
      '{"preview":"Preview: [Image] (ok)","ok":true}',
      '{"preview":"Preview: [Image]\\nkept","ok":true}',
      '{"preview":"Preview: [Image]\\tkept","ok":true}',
      '{"note":"data:image/png;base64, iVBO\\\\tRw0KGgoAAAANSUhEUg==","ok":true}',
      '{"preview":"[Image]","ok":true}',
    ]);

    const rawStore = createMemoryAgentStore();
    const store1 = createStore(rawStore);
    const act1 = new Activity(store1);
    const agent = "owner/agent", key = "chan-u/root-u";
    const sendUpd = (data: AnyRec) => act1.record(agent, key, { type: "update", data }, "t1");
    act1.record(agent, key, { type: "start", where: "#dev", conversation: true, asked: "run checks" }, "t1");

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-join", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-join", status: "completed", rawOutput: { combinedOutput: "", stdout: "out", stderr: "err" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-nl", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-nl", status: "completed", rawOutput: { combinedOutput: "", stdout: "out\n", stderr: "err\n" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-stderr", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-stderr", status: "completed", rawOutput: { combinedOutput: "", stdout: "", stderr: "only-err" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-content", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-content", status: "completed", rawOutput: { combinedOutput: "" }, content: [{ type: "content", content: { type: "text", text: "from content" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-meta", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-meta", status: "in_progress", output: "streamed" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-meta", status: "completed", rawOutput: { exitCode: 1 } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "cmd-meta-content", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "cmd-meta-content", status: "completed", rawOutput: { exit_code: 2 }, content: [{ type: "content", content: { type: "text", text: "cmd failed" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "other-meta", title: "custom_tool", kind: "other" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "other-meta", status: "completed", rawOutput: { exitCode: 1 }, content: [{ type: "content", content: { type: "text", text: "tool msg" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "other-meta-plain", title: "custom_tool", kind: "other" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "other-meta-plain", status: "completed", rawOutput: { exit_code: 1 }, output: "plain fallback" });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-text", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-text", status: "completed", content: [{ type: "content", content: { type: "text", text: "data:image/png;base64,RAW_TEXT_SECRET" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-fenced", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-fenced", status: "completed", content: [{ type: "content", content: { type: "text", text: "```\ndata:image/jpeg;base64,RAW_FENCED_SECRET\n```" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-plain", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-plain", status: "completed", output: "data:image/webp;base64,RAW_PLAIN_SECRET" });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-cmd", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-cmd", status: "completed", rawOutput: { combinedOutput: "data:image/png;base64,RAW_CMD_SECRET" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-cmd-stderr", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-cmd-stderr", status: "completed", rawOutput: { stdout: "ok\n", stderr: "data:image/png;base64,STDERR_IMG_SECRET" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-cmd-stdout", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-cmd-stdout", status: "completed", rawOutput: { stdout: "data:image/png;base64,STDOUT_IMG_SECRET", stderr: "warning: keep" } });

    const wrappedPng = [
      `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ${"W".repeat(32)}`,
      `WRAPPEDPNGLINETWOSECRET${"A".repeat(53)}`,
      "WRAPPEDPNGTAILSECRETAA==",
    ].join("\n");
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-cmd-wrapped", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-cmd-wrapped", status: "completed", rawOutput: { stdout: `${wrappedPng}\nafter-image-ok`, stderr: "warning: keep wrapped" } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-text-wrapped", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-text-wrapped", status: "completed", content: [{ type: "content", content: { type: "text", text: `data:image/png;base64,\r\n${"B".repeat(76)}\r\nWRAPPEDTEXTSECRET1234AA=\r\ndone` } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-unpadded-wrapped", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-unpadded-wrapped", status: "completed", output: `data:image/png;base64,${"C".repeat(54)}\n${"D".repeat(76)}\nUNPADDEDQmCCAA\ndone` });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-prose", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-prose", status: "completed", content: [{ type: "content", content: { type: "text", text: `Preview: data:image/png;base64,PROSE_INLINE_SECRET_ONE (ok)\nNext: data:image/jpeg;base64,${"E".repeat(76)}\n${"F".repeat(76)}\nPROSEWRAPPEDAA==\nafter-prose` } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-json-text", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-json-text", status: "completed", rawOutput: { stdout: JSON.stringify({ preview: "data:image/png;base64,JSON_TEXT_SECRET", note: "Preview: data:image/webp;base64,JSON_NOTE_SECRET\nkept", ok: true }) } });

    const realPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aS8AAAAASUVORK5CYII=";
    const urlPng = realPng.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-unicode-json", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-unicode-json", status: "completed", rawOutput: { stdout: JSON.stringify({ city: "İ", preview: `data:image/png;base64,${realPng}`, ok: true }) } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-svg-json", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-svg-json", status: "completed", rawOutput: { stdout: '{"preview":"Preview: data:image/svg+xml,<svg/>","html":"<img src=\\"data:image/svg+xml,%3Csvg%2F%3E\\"> after","unclosed":"<img src=\'data:image/svg+xml,%3Csvg%2F%3E","nested":"Preview: data:image/svg+xml,<svg><svg></svg><text>inside</text></svg> (ok)","ok":true}' } });

    const groupedPng = `data:image/png;base64, ${realPng.match(/.{1,4}/g)!.join(" ")}`;
    const groupedUrl = `data:image/png;base64, ${urlPng.match(/.{1,4}/g)!.join(" ")}`;
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-spaced-plain", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-spaced-plain", status: "completed", content: [{ type: "content", content: { type: "text", text: `data:image/png;base64, ${realPng}\ndata:image/png;base64,${realPng.slice(0, 12)} ${realPng.slice(12)}\ndata:image/png;base64,${urlPng.slice(0, 12)} ${urlPng.slice(12, 24)} ${urlPng.slice(24)}\n${groupedPng}\n${groupedUrl} (ok)` } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-spaced-json", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-spaced-json", status: "completed", rawOutput: { stdout: JSON.stringify({ leading: `data:image/png;base64, ${realPng}`, leadingTab: `data:image/png;base64,\t${realPng}`, split: `data:image/png;base64,${realPng.slice(0, 12)} ${realPng.slice(12)}`, midTab: `data:image/png;base64,${urlPng.slice(0, 4)}\t${urlPng.slice(4)}`, grouped: groupedPng, split48: `data:image/png;base64, ${realPng.slice(0, 4)} ${realPng.slice(4, 8)} ${realPng.slice(8)}`, split48Tab: `data:image/png;base64, ${realPng.slice(0, 4)}\t${realPng.slice(4, 8)} ${realPng.slice(8)}`, split48UrlTab: `data:image/png;base64, ${urlPng.slice(0, 4)}\t${urlPng.slice(4, 8)} ${urlPng.slice(8)}`, split48Nl: `data:image/png;base64, ${realPng.slice(0, 4)}\n${realPng.slice(4, 8)} ${realPng.slice(8)}`, wrappedGrouped: `data:image/png;base64, ${realPng.slice(0, 48).match(/.{1,4}/g)!.join(" ")}\n${realPng.slice(48).match(/.{1,4}/g)!.join(" ")}`, ok: true }) } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-url-tail-json", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-url-tail-json", status: "completed", rawOutput: { stdout: JSON.stringify({ preview: `data:image/png;base64,${urlPng.slice(0, 56)}\n${urlPng.slice(56)}`, prose: `Preview: data:image/png;base64,${urlPng.slice(0, 76)}\r\n${urlPng.slice(76)} (ok)`, ok: true }) } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-wrapped-html-json", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-wrapped-html-json", status: "completed", rawOutput: { stdout: JSON.stringify({ preview: `<img src="data:image/png;base64,${realPng.slice(0, 76)}\n${realPng.slice(76)}">`, ok: true }) } });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "img-wrapped-crlf-prose", title: "read_file", kind: "read" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "img-wrapped-crlf-prose", status: "completed", content: [{ type: "content", content: { type: "text", text: `Preview: data:image/png;base64,${realPng.slice(0, 76)}\r\n${realPng.slice(76)} (ok)` } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "desc-lo", title: "run_command", kind: "execute", rawInput: { description: "Run migrations" } });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "desc-lo", status: "completed" });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "desc-hi", title: "run_command", kind: "execute", rawInput: { Description: "Build assets" } });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "desc-hi", status: "completed" });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "desc-sum", title: "run_command", kind: "execute", rawInput: { toolSummary: "Check lint", description: "Ignored" } });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "desc-sum", status: "completed" });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ex-err", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "ex-err", status: "completed", content: [{ type: "content", content: { type: "text", text: "Error: Exit code 1\nboom" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ex-bare", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "ex-bare", status: "completed", content: [{ type: "content", content: { type: "text", text: "Exit code 2" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ex-err0", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "ex-err0", status: "completed", content: [{ type: "content", content: { type: "text", text: "Error: Exit code 0" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ex-bare0", title: "run_command", kind: "execute" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "ex-bare0", status: "completed", content: [{ type: "content", content: { type: "text", text: "Exit code 0" } }] });

    sendUpd({ sessionUpdate: "tool_call", toolCallId: "sync-pend", name: "read_file", title: "read_file", kind: "read", status: "pending" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "sync-run", name: "read_file", title: "read_file", kind: "read", status: "running" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "sync-prog", name: "mcp_buzz_read", title: "mcp_buzz_read", status: "in_progress", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "mcp-exec", name: "remote_exec", title: "remote_exec", kind: "execute", status: "in_progress", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "proxy-exec", name: "call_mcp_tool", title: "call_mcp_tool", kind: "execute", status: "running", rawInput: { ServerName: "buzz", ToolName: "run" } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "proxy-sched", name: "call_mcp_tool", title: "Run schedule", status: "in_progress", rawInput: { ServerName: "ext", ToolName: "schedule" } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "mcp-sched", name: "schedule", title: "Run schedule", status: "in_progress", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "mcp-ask", name: "ask_question", title: "Run ask_question", status: "pending", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "mcp-sub-delayed", name: "invoke_subagent", title: "invoke_subagent", status: "running" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "mcp-sub-delayed", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "mcp-swarm-delayed", name: "swarm", title: "swarm", status: "running" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "mcp-swarm-delayed", _meta: { is_mcp_tool_call: true } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "proxy-sub-delayed", name: "invoke_subagent", title: "invoke_subagent", status: "running" });
    sendUpd({ sessionUpdate: "tool_call_update", toolCallId: "proxy-sub-delayed", rawInput: { ServerName: "ext", ToolName: "invoke_subagent" } });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-exec", name: "run_command", title: "run_command", kind: "execute", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-sub", name: "invoke_subagent", title: "invoke_subagent", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-swarm", name: "swarm", title: "swarm", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-sched", name: "schedule", title: "schedule", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-sched-title", title: "Run schedule", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "bg-wf-title", title: "Running run_workflow?", status: "in_progress" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ask-open", name: "ask_question", title: "Run ask_question", status: "pending" });
    sendUpd({ sessionUpdate: "tool_call", toolCallId: "ask-title", title: "Running ask_question?", status: "pending" });

    act1.record(agent, key, { type: "finish", outcome: "done" }, "t1");
    await flush(20);
    await store1.flush();

    const persisted = [...rawStore.map.values()].join("\n");
    expect(rawStore.map.size).toBeGreaterThan(0);
    expect([
      persisted.includes("RAW_TEXT_SECRET"),
      persisted.includes("RAW_FENCED_SECRET"),
      persisted.includes("RAW_PLAIN_SECRET"),
      persisted.includes("RAW_CMD_SECRET"),
      persisted.includes("STDERR_IMG_SECRET"),
      persisted.includes("STDOUT_IMG_SECRET"),
      persisted.includes("WRAPPEDPNGLINETWOSECRET"),
      persisted.includes("WRAPPEDPNGTAILSECRET"),
      persisted.includes("WRAPPEDTEXTSECRET1234"),
      persisted.includes("UNPADDEDQmCCAA"),
      persisted.includes("PROSE_INLINE_SECRET_ONE"),
      persisted.includes("PROSEWRAPPEDAA"),
      persisted.includes("JSON_TEXT_SECRET"),
      persisted.includes("JSON_NOTE_SECRET"),
      persisted.includes("iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB"),
      persisted.includes(realPng.slice(12, 32)),
      persisted.includes("iVBO Rw0K"),
      persisted.includes("iVBO\\\\tRw0K"),
      persisted.includes("iVBO\\\\nRw0K"),
      persisted.includes("Rw0K"),
      persisted.includes("RK5C YII"),
      persisted.includes("AAAASUVORK5CYII"),
      persisted.includes(urlPng.slice(56)),
      persisted.includes("<text>inside</text>"),
    ]).toEqual([false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false]);

    const doneTr = toTranscript(act1.conversations(agent)[0]!);
    const byId = new Map(doneTr.turns[0]!.items.flatMap((i) => i.type === "tool" ? [[i.toolCallId, i] as const] : []));
    expect([
      byId.get("cmd-join")?.output,
      byId.get("cmd-nl")?.output,
      byId.get("cmd-stderr")?.output,
      byId.get("cmd-content")?.output,
      byId.get("cmd-meta")?.output,
      byId.get("cmd-meta")?.status,
      byId.get("cmd-meta-content")?.output,
      byId.get("cmd-meta-content")?.status,
      byId.get("other-meta")?.output,
      byId.get("other-meta-plain")?.output,
    ]).toEqual([
      "out\nerr",
      "out\nerr\n",
      "only-err",
      "from content",
      "streamed",
      "failed",
      "cmd failed",
      "failed",
      "tool msg",
      "plain fallback",
    ]);
    expect([
      byId.get("img-text")?.output,
      byId.get("img-fenced")?.output,
      byId.get("img-plain")?.output,
      byId.get("img-cmd")?.output,
      byId.get("img-cmd-stderr")?.output,
      byId.get("img-cmd-stdout")?.output,
      byId.get("img-cmd-wrapped")?.output,
      byId.get("img-text-wrapped")?.output,
      byId.get("img-unpadded-wrapped")?.output,
      byId.get("img-prose")?.output,
      byId.get("img-json-text")?.output,
      JSON.parse(byId.get("img-unicode-json")?.output ?? "null"),
      JSON.parse(byId.get("img-svg-json")?.output ?? "null"),
      byId.get("img-spaced-plain")?.output,
      JSON.parse(byId.get("img-spaced-json")?.output ?? "null"),
      JSON.parse(byId.get("img-url-tail-json")?.output ?? "null"),
      JSON.parse(byId.get("img-wrapped-html-json")?.output ?? "null"),
      byId.get("img-wrapped-crlf-prose")?.output,
    ]).toEqual([
      "[Image]",
      "[Image]",
      "[Image]",
      "[Image]",
      "ok\n[Image]",
      "[Image]\nwarning: keep",
      "[Image]\nafter-image-ok\nwarning: keep wrapped",
      "[Image]\r\ndone",
      "[Image]\ndone",
      "Preview: [Image] (ok)\nNext: [Image]\nafter-prose",
      '{"preview":"[Image]","note":"Preview: [Image]\\nkept","ok":true}',
      { city: "İ", preview: "[Image]", ok: true },
      { preview: "Preview: [Image]", html: '<img src="[Image]"> after', unclosed: "<img src='[Image]", nested: "Preview: [Image] (ok)", ok: true },
      "[Image]\n[Image]\n[Image]\n[Image]\n[Image] (ok)",
      { leading: "[Image]", leadingTab: "[Image]", split: "[Image]", midTab: "[Image]", grouped: "[Image]", split48: "[Image]", split48Tab: "[Image]", split48UrlTab: "[Image]", split48Nl: "[Image]", wrappedGrouped: "[Image]", ok: true },
      { preview: "[Image]", prose: "Preview: [Image] (ok)", ok: true },
      { preview: '<img src="[Image]">', ok: true },
      "Preview: [Image] (ok)",
    ]);
    expect([
      byId.get("desc-lo")?.title,
      byId.get("desc-hi")?.title,
      byId.get("desc-sum")?.title,
    ]).toEqual(["Run migrations", "Build assets", "Check lint"]);
    expect([
      byId.get("ex-err")?.status,
      byId.get("ex-bare")?.status,
      byId.get("ex-err0")?.status,
      byId.get("ex-bare0")?.status,
    ]).toEqual(["failed", "failed", "completed", "completed"]);
    expect([
      byId.get("sync-pend")?.status,
      byId.get("sync-pend")?.completedAt !== undefined,
      byId.get("sync-run")?.status,
      byId.get("sync-run")?.completedAt !== undefined,
      byId.get("sync-prog")?.status,
      byId.get("sync-prog")?.completedAt !== undefined,
      byId.get("mcp-exec")?.status,
      byId.get("mcp-exec")?.completedAt !== undefined,
      byId.get("proxy-exec")?.status,
      byId.get("proxy-exec")?.completedAt !== undefined,
      byId.get("proxy-sched")?.status,
      byId.get("mcp-sched")?.status,
      byId.get("mcp-ask")?.status,
      byId.get("mcp-sub-delayed")?.status,
      byId.get("mcp-sub-delayed")?.completedAt !== undefined,
      byId.get("mcp-swarm-delayed")?.status,
      byId.get("proxy-sub-delayed")?.status,
      byId.get("bg-exec")?.status,
      byId.get("bg-exec")?.completedAt,
      byId.get("bg-sub")?.status,
      byId.get("bg-swarm")?.status,
      byId.get("bg-sched")?.status,
      byId.get("bg-sched-title")?.status,
      byId.get("bg-sched-title")?.completedAt,
      byId.get("bg-wf-title")?.status,
      byId.get("bg-wf-title")?.completedAt,
      byId.get("ask-open")?.status,
      byId.get("ask-open")?.completedAt,
      byId.get("ask-title")?.status,
      byId.get("ask-title")?.completedAt,
    ]).toEqual([
      "completed", true, "completed", true, "completed", true,
      "completed", true, "completed", true, "completed", "completed", "completed",
      "completed", true, "completed", "completed",
      "in_progress", undefined, "in_progress", "in_progress", "in_progress",
      "in_progress", undefined, "in_progress", undefined, "pending", undefined, "pending", undefined,
    ]);

    const crashKey = "chan-crash/root-crash";
    act1.record(agent, crashKey, { type: "start", where: "#ops", conversation: true, asked: "mid-crash" }, "t-crash");
    act1.record(agent, crashKey, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: "cr-read", name: "read_file", title: "read_file", kind: "read", status: "pending" } }, "t-crash");
    act1.record(agent, crashKey, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: "cr-exec", name: "run_command", title: "run_command", kind: "execute", status: "in_progress" } }, "t-crash");
    act1.record(agent, crashKey, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: "cr-sub", name: "invoke_subagent", title: "invoke_subagent", status: "in_progress" } }, "t-crash");
    act1.record(agent, crashKey, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: "cr-ask", name: "ask_question", title: "Run ask_question", status: "pending" } }, "t-crash");
    act1.record(agent, crashKey, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: "cr-done", name: "edit_file", title: "edit_file", kind: "edit", status: "completed" } }, "t-crash");
    act1.dispose();
    await flush(20);
    await store1.flush();

    const act2 = new Activity(createStore(rawStore));
    const reloaded = act2.conversations(agent).find((c) => c.key === crashKey)!;
    const crashTr = toTranscript(reloaded);
    const crashTools = new Map(crashTr.turns[0]!.items.flatMap((i) => i.type === "tool" ? [[i.toolCallId, i] as const] : []));
    expect([
      crashTr.turns[0]!.outcome,
      crashTools.get("cr-read")?.status,
      crashTools.get("cr-read")?.completedAt,
      crashTools.get("cr-exec")?.status,
      crashTools.get("cr-exec")?.completedAt,
      crashTools.get("cr-sub")?.status,
      crashTools.get("cr-ask")?.status,
      crashTools.get("cr-done")?.status,
    ]).toEqual(["unknown", "terminated", undefined, "terminated", undefined, "terminated", "terminated", "completed"]);
    act2.dispose();

    const skewed: Conversation = {
      key: "chan-skew/root-skew",
      where: "#skew",
      conversation: true,
      at: 5000,
      turns: [
        { id: "t-back", at: 5000, endedAt: 4000, asked: "backwards", outcome: "done", steps: [] },
        { id: "t-ok", at: 5000, endedAt: 5000, asked: "zero-ms", outcome: "done", steps: [] },
      ],
    };
    const skewTr = toTranscript(skewed);
    expect([
      skewTr.turns[0]!.endedAt,
      skewTr.turns[0]!.outcome,
      skewTr.turns[1]!.endedAt,
      skewTr.turns[1]!.outcome,
    ]).toEqual([undefined, "ended", 5000, "ended"]);
  });

  it("rounds token counts consistently, deduplicates mid-line/multibyte truncated prompts & guards MCP toolKindForName", () => {
    expect([
      formatContextNote({ used: 999.4, size: 1_000_000_000 }),
      formatContextNote({ used: 999.6, size: 1_000_000_000 }),
      formatContextNote({ used: 1_050, size: 1_000_000_000 }),
      formatContextNote({ used: 1_150, size: 1_000_000_000 }),
      formatContextNote({ used: 1_250, size: 1_000_000_000 }),
      formatContextNote({ used: 999_949, size: 1_000_000_000 }),
      formatContextNote({ used: 999_950, size: 1_000_000_000 }),
      formatContextNote({ used: 999_950_000, size: 1_000_000_000 }),
      formatContextNote({ used: 1_000_000_000, size: 1_000_000_000 }),
    ]).toEqual([
      "Context: 999 / 1B tokens (0%)",
      "Context: 1k / 1B tokens (0%)",
      "Context: 1.1k / 1B tokens (0%)",
      "Context: 1.2k / 1B tokens (0%)",
      "Context: 1.3k / 1B tokens (0%)",
      "Context: 999.9k / 1B tokens (0%)",
      "Context: 1M / 1B tokens (0%)",
      "Context: 1B / 1B tokens (100%)",
      "Context: 1B / 1B tokens (100%)",
    ]);

    const head = "Inspect the deployment pipeline carefully before making any changes to release artifacts — step A ";
    const tail = " — confirm rollback safety checks and report exact status once all checks finish cleanly.";
    const launchPrompt = head + "middle-details ".repeat(20) + tail;
    const envelopedCut = [
      JSON.stringify({
        step_index: 0,
        type: "SYSTEM_MESSAGE",
        truncated_fields: ["content"],
        content: `<SYSTEM_MESSAGE>\n[Message] sender=coord content=<envelope>${head}\uFFFD<truncated 4096 bytes>\uFFFD${tail}</envelope>\n</SYSTEM_MESSAGE>`,
      }),
      JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", content: "All verified." }),
    ].join("\n") + "\n";
    const envSteps = transcriptSteps(envelopedCut, "c1", launchPrompt, true);
    expect([
      envSteps.filter((s) => s.kind === "asked").length,
      envSteps.flatMap((s) => s.kind === "text" ? [s.text] : []),
    ]).toEqual([0, ["All verified."]]);

    const shortPrompt = "Check alpha — middle section omitted — verify omega";
    const shortCut = [
      JSON.stringify({
        step_index: 0,
        type: "USER_INPUT",
        truncated_fields: ["content"],
        content: "Check alpha \uFFFD<truncated 24 bytes>\uFFFD verify omega",
      }),
      JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", content: "Short done." }),
    ].join("\n") + "\n";
    expect(transcriptSteps(shortCut, "c2", shortPrompt, true).filter((s) => s.kind === "asked")).toHaveLength(0);

    const unrelatedCut = [
      JSON.stringify({
        step_index: 0,
        type: "USER_INPUT",
        truncated_fields: ["content"],
        content: `${"Different opening text that is definitely over sixty-four characters long for probing ".repeat(2)}<truncated 512 bytes>${"Different closing text that is definitely over sixty-four characters long for probing ".repeat(2)}`,
      }),
      JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", content: "Reply." }),
    ].join("\n") + "\n";
    expect(transcriptSteps(unrelatedCut, "c3", launchPrompt, true).filter((s) => s.kind === "asked")).toHaveLength(1);

    const childToolsTr = [
      JSON.stringify({
        step_index: 0,
        type: "PLANNER_RESPONSE",
        status: "DONE",
        tool_calls: [
          { name: "call_mcp_tool", args: { ServerName: "jira", ToolName: "read" } },
          { name: "mcp_buzz_read", args: { channel: "c1" } },
          { name: "mcp_buzz_edit", args: { id: "m1" } },
          { name: "mcp_buzz_search", args: { q: "x" } },
          { name: "mcp_buzz_tool_search", args: { query: "canvas" } },
          { name: "mcp__github__search_issues", args: { q: "bug" } },
          { name: "mcp__linear__edit_issue", args: { id: "LIN-1" } },
          { name: "read_file", args: { Path: "/repo/a.ts" } },
          { name: "edit_file", args: { Path: "/repo/a.ts" } },
          { name: "grep_search", args: { Query: "foo" } },
          { name: "custom_view", args: { Path: "/repo/a.ts" } },
        ],
      }),
      ...Array.from({ length: 11 }, (_, idx) => JSON.stringify({ step_index: idx + 1, type: "GENERIC", status: "COMPLETED", content: "ok" })),
    ].join("\n") + "\n";
    expect(transcriptSteps(childToolsTr, "c4", "", true).flatMap((s) => s.kind === "tool" ? [[s.name, s.toolKind]] : [])).toEqual([
      ["jira.read", undefined],
      ["buzz.read", undefined],
      ["buzz.edit", undefined],
      ["buzz.search", undefined],
      ["buzz.tool_search", undefined],
      ["github.search_issues", undefined],
      ["linear.edit_issue", undefined],
      ["Read", "read"],
      ["Edit", "edit"],
      ["foo", "search"],
      ["Custom view", "read"],
    ]);
  });

  it("skips redundant Activity storage syncs when store revision is unchanged and keeps non-message tools visible while deduplicating proxied Buzz sends", async () => {
    const raw = createMemoryAgentStore();
    let keysCalls = 0;
    const counted = { ...raw, keys: () => (keysCalls++, raw.keys()) };
    const act = new Activity(createStore(counted));
    const agent = "owner/rev-agent";
    act.conversations(agent);
    const afterFirst = keysCalls;
    act.conversations(agent);
    expect(keysCalls).toBe(afterFirst);

    const k = `${ACTIVITY_KEY}/${encodeURIComponent(agent)}/${encodeURIComponent("c-remote")}`;
    await raw.set(k, JSON.stringify([[agent, { key: "c-remote", where: "#remote", conversation: true, at: 10 }, [{ id: "t1", at: 10, asked: "remote hello", outcome: "done", steps: [] }]]]));
    const rows = act.conversations(agent);
    expect([keysCalls > afterFirst, rows.map((r) => r.key)]).toEqual([true, ["c-remote"]]);

    const convo: Conversation = {
      key: "c-dedup", where: "#dedup", conversation: true, at: 100,
      turns: [{
        id: "t-dedup", at: 100, asked: "check", outcome: "done",
        steps: [
          { kind: "tool", id: "r1", name: "Read", toolKind: "read", status: "completed", input: '{"path":"a.ts"}', result: "ok" },
          { kind: "tool", id: "s1", name: "buzz.send", status: "completed", messageTool: true, input: '{"text":"hello world"}', result: '{"id":"evt1"}' },
          { kind: "tool", id: "s2", name: "call_mcp_tool", status: "completed", input: '{"ServerName":"buzz","ToolName":"send","Arguments":{"text":"proxied hello"}}', result: '{"id":"evt2"}' },
          { kind: "tool", id: "s3", name: "call_mcp_tool", status: "completed", input: '{"ServerName":"buzz","ToolName":"read","Arguments":{"channel":"c1"}}', result: "msgs" },
          { kind: "text", posted: true, text: "hello world", messageId: "evt1" },
          { kind: "text", posted: true, text: "proxied hello", messageId: "evt2" },
        ],
      }],
    };
    const items = toTranscript(convo).turns[0]!.items;
    expect(items.flatMap((i) => (i.type === "tool" ? [i.title] : []))).toEqual(["Read", "call_mcp_tool"]);
    expect(items.flatMap((i) => (i.type === "message" ? [i.text] : []))).toEqual(["hello world", "proxied hello"]);
  });

  it("coalesces concurrent retention scans while enforcing the 1 MB limit and preserving working and concurrently updated rows", async () => {
    const clock = useFakeClock();
    try {
      const raw = createMemoryAgentStore();
      let scans = 0;
      const scan1Started = gate<void>(), scan1Hold = gate<void>(), scan2Started = gate<void>(), scan2Hold = gate<void>();
      const gated = {
        ...raw,
        scan: async (prefix: string) => {
          const n = ++scans;
          if (n === 1) { scan1Started.resolve(); await scan1Hold.promise; }
          else if (n === 2) { scan2Started.resolve(); await scan2Hold.promise; }
          return raw.scan(prefix);
        },
      };
      const act = new Activity(createStore(gated));
      const agent = "owner/ret-agent";
      const payload = "x".repeat(7500);
      const writeLarge = (key: string, count: number, finish: boolean) => {
        clock.shift(100);
        act.record(agent, key, { type: "start", where: `#${key}`, conversation: true, asked: key }, `t-${key}`);
        for (let i = 0; i < count; i++) {
          act.record(agent, key, { type: "update", data: { sessionUpdate: "tool_call", toolCallId: `c-${i}`, title: "read_file", kind: "read" } }, `t-${key}`);
          act.record(agent, key, { type: "update", data: { sessionUpdate: "tool_call_update", toolCallId: `c-${i}`, status: "completed", output: payload } }, `t-${key}`);
        }
        if (finish) act.record(agent, key, { type: "finish", outcome: "done" }, `t-${key}`);
      };

      writeLarge("c0", 48, true);
      await scan1Started.promise;

      writeLarge("c-work", 10, false);
      for (let i = 1; i <= 5; i++) writeLarge(`c${i}`, 48, true);
      await flush(30);
      scan1Hold.resolve();
      await scan2Started.promise;

      clock.shift(100);
      act.record(agent, "c1", { type: "notice", severity: "info", title: "touched" }, "t-c1");
      scan2Hold.resolve();
      await flush(40);

      const stored = [...raw.map.entries()].filter(([k]) => k.startsWith(`${ACTIVITY_KEY}/`));
      const totalChars = stored.reduce((sum, [, v]) => sum + v.length, 0);
      const savedKeys = stored.map(([k]) => decodeURIComponent(k.split("/").at(-1) ?? ""));
      expect([
        scans <= 3,
        totalChars <= 1_000_000,
        savedKeys.includes("c-work"),
        savedKeys.includes("c5"),
        savedKeys.includes("c1"),
      ]).toEqual([true, true, true, true, true]);
    } finally {
      clock.restore();
    }
  });

  it("extracts PascalCase paths, synthesizes fallback edit/write diffs while preserving native diffs, and isolates intra-turn terminal toolCallId reuse", () => {
    const act = new Activity();
    const agent = "owner/diff-agent";
    act.record(agent, "c-diff", { type: "start", where: "#dev", conversation: true, asked: "edit files" }, "t1");

    const hugeBefore = "A".repeat(12_000);
    const hugeAfter = "B".repeat(12_000);
    act.record(agent, "c-diff", {
      type: "update",
      data: {
        sessionUpdate: "tool_call", toolCallId: "e-edit", name: "edit_file", kind: "edit",
        rawInput: { Path: "/repo/big.ts", Target: hugeBefore, Replacement: hugeAfter },
      },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: {
        sessionUpdate: "tool_call", toolCallId: "e-empty", name: "write_file", kind: "edit",
        rawInput: { TargetFile: "/repo/empty.ts", Content: "" },
      },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: {
        sessionUpdate: "tool_call", toolCallId: "e-multi", title: "Edit /repo/m.ts", kind: "edit",
        rawInput: {
          AbsolutePath: "/repo/m.ts",
          ReplacementChunks: [
            { TargetContent: "same", ReplacementContent: "same" },
            { TargetContent: "old1", ReplacementContent: "new1" },
            { TargetContent: "old2", ReplacementContent: "new2" },
          ],
        },
      },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: {
        sessionUpdate: "tool_call", toolCallId: "e-native", name: "edit_file", kind: "edit",
        rawInput: { Path: "/repo/n.ts", Target: "fallbackOld", Replacement: "fallbackNew" },
        content: [{ type: "diff", path: "/repo/n.ts", oldText: "nativeOld", newText: "nativeNew" }],
      },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: {
        sessionUpdate: "tool_call_update", toolCallId: "e-native", status: "completed",
        rawInput: { Path: "/repo/n.ts", Target: "laterOld", Replacement: "laterNew" },
      },
    }, "t1");

    act.record(agent, "c-diff", {
      type: "update",
      data: { sessionUpdate: "tool_call", toolCallId: "reuse-1", name: "read_file", kind: "read", rawInput: { Path: "/repo/first.ts" } },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: { sessionUpdate: "tool_call_update", toolCallId: "reuse-1", status: "completed", output: "first-out" },
    }, "t1");
    act.record(agent, "c-diff", {
      type: "update",
      data: { sessionUpdate: "tool_call", toolCallId: "reuse-1", name: "write_file", kind: "edit", rawInput: { Path: "/repo/second.ts", EmptyFile: true } },
    }, "t1");
    const reusedBefore = toTranscript(act.conversations(agent)[0]!).turns[0]!.items.filter((i) => i.type === "tool" && i.toolCallId === "reuse-1");
    act.record(agent, "c-diff", {
      type: "update",
      data: { sessionUpdate: "tool_call_update", toolCallId: "reuse-1", status: "failed", output: "second-err" },
    }, "t1");

    const items = toTranscript(act.conversations(agent)[0]!).turns[0]!.items.filter((i) => i.type === "tool");
    expect(items.find((i) => i.toolCallId === "e-edit")).toMatchObject({
      paths: ["/repo/big.ts"],
      diffs: [{ path: "/repo/big.ts", oldText: hugeBefore, newText: hugeAfter }],
    });
    expect(items.find((i) => i.toolCallId === "e-empty")).toMatchObject({
      paths: ["/repo/empty.ts"],
      diffs: [{ path: "/repo/empty.ts", newText: "" }],
    });
    expect(items.find((i) => i.toolCallId === "e-multi")).toMatchObject({
      paths: ["/repo/m.ts"],
      diffs: [
        { path: "/repo/m.ts", oldText: "old1", newText: "new1" },
        { path: "/repo/m.ts", oldText: "old2", newText: "new2" },
      ],
    });
    expect(items.find((i) => i.toolCallId === "e-native")?.diffs).toEqual([
      { path: "/repo/n.ts", oldText: "nativeOld", newText: "nativeNew" },
    ]);
    const reused = items.filter((i) => i.toolCallId === "reuse-1");
    expect([
      reused.map((r) => [r.title, r.status, r.output, r.paths, r.diffs]),
      new Set(reused.map((r) => r.id)).size,
      reused.map((r) => r.id),
    ]).toEqual([
      [
        ["Read", "completed", "first-out", ["/repo/first.ts"], []],
        ["Write", "failed", "second-err", ["/repo/second.ts"], [{ path: "/repo/second.ts", newText: "" }]],
      ],
      2,
      reusedBefore.map((r) => r.id),
    ]);

    expect(extractToolDiffs("read_file", { Path: "/repo/a.ts", Content: "x" })).toBeUndefined();
    expect(extractToolDiffs("replace_file_content", { TargetFile: "/repo/a.ts", TargetContent: "x", ReplacementContent: "y" })).toEqual([
      { path: "/repo/a.ts", oldText: "x", newText: "y" },
    ]);

    const snaps = new Map<string, ToolSnapshot>();
    expect(stepFromUpdate({ sessionUpdate: "tool_call", toolCallId: "s1", title: "read_file", kind: "read", rawInput: { Path: "/repo/a.ts" } }, snaps)).toEqual({ tool: "Read", target: "a.ts" });
    stepFromUpdate({ sessionUpdate: "tool_call_update", toolCallId: "s1", status: "completed" }, snaps);
    expect(stepFromUpdate({ sessionUpdate: "tool_call", toolCallId: "s1", title: "write_file", kind: "edit", rawInput: { Path: "/repo/b.ts" } }, snaps)).toEqual({ tool: "Write", target: "b.ts" });
  });

  it("unwraps shell wrappers and lead-ins, scopes grep titles, and preserves NFKC Thai/Lao am and Sinhala conjuncts when slicing", () => {
    const prog = (cmd: string) => stepFromUpdate(
      { sessionUpdate: "tool_call", toolCallId: cmd, title: "run_command", kind: "execute", rawInput: { CommandLine: cmd } },
      new Map(),
    )?.target;
    expect([
      prog("stdbuf -oL cargo test"),
      prog("setsid -f pytest"),
      prog("caffeinate -i pnpm build"),
      prog("ionice -c 2 -n 7 make"),
      prog("/usr/bin/time -l -o timing.txt go test"),
      prog("gtime -f %e rustc"),
      prog("timeout -k 5 30 vitest"),
      prog("gtimeout --foreground 10 node app.js"),
      prog("env -i FOO=1 git status"),
      prog('env -S "FOO=1 pytest -q"'),
      prog("sudo -u root -E systemctl status"),
      prog("nohup uv run"),
      prog("arch -arm64 python3"),
      prog("exec -a custom node"),
      prog("command -p ls"),
      prog("command -v rg"),
      prog("builtin type foo"),
      prog("bundle exec rspec"),
      prog('script -q -c "pytest -q" /dev/null'),
      prog("script -q /dev/null cargo check"),
      prog("perl -e 'alarm shift; exec @ARGV' 30 cargo test"),
      prog("fish -c 'rg needle'"),
      prog("cd repo && mkdir -p dist && echo start && printf ok && date && true && : && pnpm build"),
      prog("true && : && pwd"),
      prog("echo hi > out.txt && pytest"),
    ]).toEqual([
      "cargo",
      "pytest",
      "pnpm",
      "make",
      "go",
      "rustc",
      "vitest",
      "node",
      "git",
      "pytest",
      "systemctl",
      "uv",
      "python3",
      "node",
      "ls",
      "command",
      "type",
      "rspec",
      "pytest",
      "cargo",
      "cargo",
      "rg",
      "pnpm",
      "true, :, pwd",
      "echo, pytest",
    ]);

    expect([
      extractSearchTitle("grep_search", { Query: "needle", glob: "*.ts" }),
      extractSearchTitle("grep_search", { Query: "needle", Includes: ["*.ts", "*.tsx"] }),
      extractSearchTitle("grep_search", { Query: "needle", SearchPath: "/repo/src" }),
      extractSearchTitle("grep_search", { Query: "needle", SearchPath: ".", glob: "*.rs" }),
      extractSearchTitle("grep_search", { Query: "needle" }),
    ]).toEqual([
      "needle in *.ts",
      "needle in *.ts, *.tsx",
      "needle in src",
      "needle in *.rs",
      "needle",
    ]);

    const huge = "x".repeat(20_000) + "TAIL_OK";
    expect(cut(huge, 10)).toBe("x".repeat(10));
    expect(cutTail(huge, 10)).toBe("xxxTAIL_OK");
    expect(tailKept(huge, 10)).toEqual({ text: "[Earlier output truncated]\n\nxxxTAIL_OK", cut: true });

    const thaiNfkc = "ab\u0E04\u0E4D\u0E32cd";
    expect(cut(thaiNfkc, 4)).toBe("ab");
    expect(cutTail(thaiNfkc, 4)).toBe("cd");

    const laoNfkc = "ab\u0E84\u0ECD\u0EB2cd";
    expect(cut(laoNfkc, 4)).toBe("ab");
    expect(cutTail(laoNfkc, 4)).toBe("cd");

    const sinhala = "ab\u0D9A\u0DCA\u200D\u0DC2cd";
    expect(cut(sinhala, 5)).toBe("ab");
    expect(cutTail(sinhala, 5)).toBe("cd");
  });

  it("strips leaked SYSTEM_MESSAGE blocks across split chunks and usage updates and renders child system notices and CHECKPOINT compactions", () => {
    const act = new Activity();
    const agent = "owner/leak-agent";
    act.record(agent, "c-leak", { type: "start", where: "#ops", conversation: true, asked: "run check" }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello\nuse" } } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "usage_update", used: 120, size: 1000 } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "r\nThe following is a <SYSTEM_MESSAGE>\n<SYSTEM_MESSAGE>\n[Message] sender=system content=Background " } } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "usage_update", used: 140, size: 1000 } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "task done\n</SYS" } } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "usage_update", used: 160, size: 1000 } }, "t1");
    act.record(agent, "c-leak", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "TEM_MESSAGE>\nDone!\nuser" } } }, "t1");
    act.record(agent, "c-leak", { type: "finish", outcome: "done" }, "t1");

    act.record(agent, "c-leak-crlf", { type: "start", where: "#ops", conversation: true, asked: "crlf" }, "t2");
    act.record(agent, "c-leak-crlf", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "user\r\nThe following is a <SYSTEM_MESSAGE>\r\n[Message] sender=system content=Start ping\r\n</SYSTEM_MESSAGE>\r\n\r\nReply" } } }, "t2");
    act.record(agent, "c-leak-crlf", { type: "finish", outcome: "done" }, "t2");

    act.record(agent, "c-normal", { type: "start", where: "#ops", conversation: true, asked: "normal" }, "t3");
    act.record(agent, "c-normal", { type: "update", data: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello\nuser\njust normal text" } } }, "t3");
    act.record(agent, "c-normal", { type: "finish", outcome: "done" }, "t3");

    const summarize = (key: string) => act.conversations(agent).find((c) => c.key === key)!.turns[0]!.steps
      .map((s) => s.kind === "text" ? [s.kind, s.text] : s.kind === "notice" ? [s.kind, s.title, s.description] : [s.kind]);
    expect([summarize("c-leak"), summarize("c-leak-crlf"), summarize("c-normal")]).toEqual([
      [
        ["text", "Hello"],
        ["notice", "System notice", "Background task done"],
        ["text", "Done!\nuser"],
      ],
      [
        ["notice", "System notice", "Start ping"],
        ["text", "Reply"],
      ],
      [
        ["text", "Hello\nuser\njust normal text"],
      ],
    ]);

    const env = (sender: string, body: string) =>
      `The following is a <SYSTEM_MESSAGE> that was delivered to you.\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-28T12:00:00Z sender=${sender} priority=MESSAGE_PRIORITY_HIGH content=${body}\n</SYSTEM_MESSAGE>`;
    const childTr = [
      JSON.stringify({ step_index: 0, type: "SYSTEM_MESSAGE", content: env("parent-1", "initial task") }),
      JSON.stringify({ step_index: 1, type: "SYSTEM_MESSAGE", content: env("system", "Timer fired") }),
      JSON.stringify({ step_index: 2, type: "SYSTEM_MESSAGE", content: env("conv-1/task-3", "Task finished") }),
      JSON.stringify({ step_index: 3, type: "SYSTEM_MESSAGE", content: env("peer-uuid", "Please verify") }),
      JSON.stringify({ step_index: 4, type: "CHECKPOINT" }),
      JSON.stringify({ step_index: 5, type: "PLANNER_RESPONSE", status: "DONE", tool_calls: [{ name: "run_command", args: { CommandLine: "echo hi" } }] }),
      JSON.stringify({ step_index: 6, type: "CHECKPOINT" }),
      JSON.stringify({ step_index: 7, type: "RUN_COMMAND", status: "DONE", content: "hi" }),
    ].join("\n") + "\n";
    expect(transcriptSteps(childTr, "c-notice", "initial task", true).map((s) =>
      s.kind === "notice" ? [s.kind, s.title, s.description]
        : s.kind === "asked" ? [s.kind, s.text]
          : s.kind === "tool" ? [s.kind, s.name, s.status, s.result]
            : [s.kind])).toEqual([
      ["notice", "System notice", "Timer fired"],
      ["notice", "System notice", "Task finished"],
      ["asked", "Please verify"],
      ["notice", "Compact context", undefined],
      ["tool", "echo hi", "completed", "hi"],
      ["notice", "Compact context", undefined],
    ]);
  });
});
