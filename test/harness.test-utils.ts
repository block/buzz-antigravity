import type { Context } from "@buzz/author";
import * as React from "react";
import { vi } from "vitest";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AnyRec = Record<string, any>;
export type HostOpts = { commandHandlers?: Record<string, (i?: string) => Promise<string | null>>; [k: string]: any };

const P = "com.squareup.antigravity.v1/";
export const AUTH_KEY = `${P}auth`, SIGNED_IN_KEY = `${P}signed-in`, MODELS_KEY = `${P}models`, INSTALL_KEY = `${P}install`, ACTIVITY_KEY = "com.squareup.antigravity.activity.v1";
export const DEFAULT_AUTH = Object.freeze({ method: "gemini-api-key", project: "", location: "" });
export const DEFAULT_OFFERED = Object.freeze({
  defaultModel: "gemini-fast",
  models: [
    { id: "gemini-fast", label: "Gemini Fast", efforts: [{ id: "low", label: "Low" }, { id: "high", label: "High" }] },
    { id: "gemini-deep", label: "Gemini Deep", efforts: [{ id: "medium", label: "Medium" }, { id: "max", label: "Max" }] },
  ],
});
export const ALWAYS_LISTED = Object.freeze("send reply_in_subthread self_handoff edit delete react read search channel_list channel_get users dm mem_get mem_set mem_rm notes_get notes_set media_get".split(" "));

const S_UPD = "session/update", S_PRM = "session/prompt";
export const enc = (s: string) => new TextEncoder().encode(s);
export const upd = (ctx: AnyRec, sid: string, update: AnyRec) => ctx.emit({ method: S_UPD, params: { sessionId: sid, update } });
export const toolCall = (ctx: AnyRec, sid: string, id: string, title: string, extra: AnyRec = {}) => upd(ctx, sid, { sessionUpdate: "tool_call", toolCallId: id, title, ...extra });
export const toolUpd = (ctx: AnyRec, sid: string, id: string, status: string, extra: AnyRec = {}) => upd(ctx, sid, { sessionUpdate: "tool_call_update", toolCallId: id, status, ...extra });
export const endTurn = (ctx: AnyRec, f: AnyRec, extra: AnyRec = {}) => ctx.emit({ id: f.id, result: { stopReason: "end_turn", ...extra } });
export const onPrompt = (fn: (f: AnyRec, ctx: AnyRec) => void) => (f: AnyRec, ctx: AnyRec) => (f.method === S_PRM ? (fn(f, ctx), true) : false);
export const resetDomEnv = () => { localStorage.clear(); document.head.querySelectorAll('style[data-plugin="com.squareup.antigravity"]').forEach((e) => e.remove()); };

export function gate<T = void>() {
  let resolve!: (v: T | PromiseLike<T>) => void;
  return { promise: new Promise<T>((r) => { resolve = r; }), resolve };
}

export async function flush(n = 12) { for (let i = 0; i < n; i++) await Promise.resolve(); }

export function waitForDom(pred: () => unknown) {
  const hit = pred();
  if (hit) return Promise.resolve(hit);
  return new Promise((res) => {
    const chk = () => { const v = pred(); if (v) { obs.disconnect(); res(v); } };
    const obs = new MutationObserver(chk);
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    queueMicrotask(chk);
  });
}

export function withNavigator<T>(val: unknown, fn: () => T) {
  // oxlint-disable-next-line landmines/no-test-doubles
  vi.stubGlobal("navigator", val);
  try { return fn(); } finally { vi.unstubAllGlobals(); }
}

export function useFakeClock(start = Date.UTC(2026, 3, 15, 12, 0, 0)) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(start);
  return { now: () => Date.now(), advance: async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await flush(); }, shift: (ms: number) => vi.setSystemTime(Date.now() + ms), restore: () => vi.useRealTimers() };
}

export function seedSignedIn(s: Storage = localStorage, auth: AnyRec = DEFAULT_AUTH, off: AnyRec = DEFAULT_OFFERED) {
  s.setItem(AUTH_KEY, JSON.stringify(auth));
  s.setItem(SIGNED_IN_KEY, JSON.stringify(auth));
  s.setItem(MODELS_KEY, JSON.stringify({ auth, ...off }));
}

export function createMemoryAgentStore(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init)), writes: { key: string; value: string | null }[] = [];
  let rev = 0;
  const put = async (k: string, v: string | null) => { writes.push({ key: k, value: v }); if (v === null) map.delete(k); else map.set(k, v); rev++; };
  const add = async (k: string, v: string) => { const cur = map.get(k); if (cur !== undefined) return cur; await put(k, v); return v; };
  return { map, writes, revision: () => rev, keys: () => [...map.keys()], get: (k: string) => map.get(k) ?? null, read: async (k: string) => map.get(k) ?? null, scan: async (p: string) => Object.fromEntries([...map.entries()].filter(([k]) => k.startsWith(p))), set: put, add };
}

const toHex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");
const viBytes = (v: number) => { const o: number[] = []; let n = v >>> 0; while (n >= 0x80) { o.push((n & 0x7f) | 0x80); n >>>= 7; } o.push(n); return Uint8Array.from(o); };
const pbField = (f: number, p: Uint8Array) => { const t = viBytes((f << 3) | 2), l = viBytes(p.length), r = new Uint8Array(t.length + l.length + p.length); r.set(t); r.set(l, t.length); r.set(p, t.length + l.length); return r; };
export function encodeErrorStepPayload(msg: string, tail = new Uint8Array(0)) {
  const o = pbField(24, pbField(3, enc(msg)));
  if (!tail.length) return toHex(o);
  const r = new Uint8Array(o.length + tail.length); r.set(o); r.set(tail, o.length); return toHex(r);
}
export const encodeLaunchedChildPayload = (childId: string) => toHex(pbField(143, pbField(10, pbField(1, enc(childId)))));
export const outcomeRow = (t: string, max = 3, type = 17) => `431\n${JSON.stringify([{ max, type, status: null, payload: toHex(enc(t)), reached: 1 }])}`;
const objS = (p: AnyRec, req?: string[]) => ({ type: "object", properties: p, ...(req && { required: req }) });
export const defaultUpstreamTools = (extra: AnyRec[] = []) => [
  ...ALWAYS_LISTED.map((name) => ({ name, description: `Buzz ${name}`, inputSchema: objS({ text: { type: "string" } }) })),
  { name: "canvas_get", description: "Read canvas", inputSchema: objS({ channel: { type: "string" } }, ["channel"]) },
  { name: "canvas_set", description: "Update canvas", inputSchema: objS({ content: { type: "string" }, expected: { type: "number" } }, ["content", "expected"]) },
  ...extra,
];

function createFakeMcp(opts: { tools?: AnyRec[]; failTools?: Map<string, any> } = {}) {
  const tools = opts.tools ?? defaultUpstreamTools(), fail = opts.failTools ?? new Map();
  const eps = new Map<string, { fn: (r: AnyRec) => Promise<AnyRec>; closed: ReturnType<typeof gate<void>>; options?: AnyRec }>(), servers: { url: string; options?: AnyRec; fn: (r: AnyRec) => Promise<AnyRec> }[] = [];
  let id = 0, port = 41000;
  return {
    latestUrl: () => [...eps.entries()].reverse().find(([, e]) => !e.options?.sharedSession)?.[0] ?? [...eps.keys()][eps.size - 1],
    servers,
    serveMcp: async (fn: (r: AnyRec) => Promise<AnyRec>, options?: AnyRec) => {
      const url = `http://127.0.0.1:${++port}/mcp`, closed = gate<void>();
      eps.set(url, { fn, closed, options });
      servers.push({ url, options, fn });
      return {
        url,
        headers: [{ name: "Authorization", value: `Bearer tok-${port}` }],
        closed: closed.promise,
        close: async () => { eps.delete(url); closed.resolve(); },
      };
    },
    close: (url: string) => { const e = eps.get(url); if (e) { eps.delete(url); e.closed.resolve(); } },
    upstream: () => async ({ method: m, params: p = {} }: AnyRec) => {
      if (m === "initialize") return { result: { protocolVersion: "2025-03-26", instructions: "STRIP", capabilities: { tools: {} }, serverInfo: { name: "buzz", version: "1.0.0" } } };
      if (m === "tools/list") return { result: { tools } };
      if (m === "tools/call") {
        if (fail.has(p.name)) { const f = fail.get(p.name); return typeof f === "function" ? f(p) : f; }
        return { result: { content: [{ type: "text", text: JSON.stringify({ ok: true, tool: p.name }) }] } };
      }
      return { result: {} };
    },
    rpc: async (url: string, method: string, params: AnyRec = {}, reqId: number = ++id) => {
      const ep = eps.get(url);
      if (!ep) throw new Error("MCP server closed");
      return ep.fn({ jsonrpc: "2.0", id: reqId, method, params });
    },
  };
}

function createFakeAgy(opts: AnyRec = {}) {
  const spawns: AnyRec[] = [], frames: AnyRec[] = [], promptFrames: AnyRec[] = [], chunks: string[] = [], sessions = new Map<string, AnyRec>(), waiters = new Set<() => boolean>();
  let seq = 0;
  const poke = () => { for (const fn of [...waiters]) if (fn()) waiters.delete(fn); };
  const wait = <T,>(chk: () => T | undefined) => { const v = chk(); return v !== undefined ? Promise.resolve(v) : new Promise<T>((r) => { waiters.add(() => { const h = chk(); return h === undefined ? false : (r(h), true); }); }); };
  const state: AnyRec = {
    serverName: "Antigravity ACP Server", serverVersion: "1.5.28", protocolVersion: 2, supportsResume: true, supportsClose: true, supportsLogout: true, supportsSystemPromptAppend: true,
    promptCapabilities: { image: true, audio: true, embeddedContext: true }, authMethods: [{ id: "oauth-personal" }, { id: "oauth-business" }, { id: "gemini-api-key" }, { id: "agent-platform" }],
    models: DEFAULT_OFFERED.models.map((m) => ({ ...m, efforts: [...m.efforts] })), defaultModel: "gemini-fast", answer: "done", thought: "thinking",
    usage: { inputTokens: 12, outputTokens: 5 }, hold: false, answerCancel: true, authError: null, onFrame: null, splitSurrogateChunks: [] as string[], ...opts,
  };
  const cfgOpts = (mid?: string, tid?: string) => {
    const m = state.models.find((x: AnyRec) => x.id === mid) ?? state.models[0];
    const out: AnyRec[] = [{ id: "model", category: "model", currentValue: m?.id ?? "", options: state.models.map((x: AnyRec) => ({ value: x.id, name: x.label })) }];
    if (m?.efforts?.length) out.push({ id: "thought_level", category: "thought_level", currentValue: m.efforts.some((e: AnyRec) => e.id === tid) ? tid : m.efforts[0].id, options: m.efforts.map((e: AnyRec) => ({ value: e.id, name: e.label })) });
    return out;
  };
  const spawn = async (id: string, so: AnyRec = {}) => {
    const exit = gate<number | null>(), held: AnyRec[] = [];
    let closed = false, buf = "";
    const emit = (m: AnyRec) => { if (!closed) { const l = `${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`, c = Math.min(13, l.length); so.onStdout?.(l.slice(0, c)); so.onStdout?.(l.slice(c)); } };
    const rec: AnyRec = {
      id, args: [...(so.args ?? [])], env: { ...(so.env ?? {}) }, cwd: so.cwd,
      secrets: so.secrets ? [...so.secrets] : undefined, envAgent: so.envAgent, makeRoom: so.makeRoom,
      agentCredential: so.agentCredential === true, boundAgents: [] as { pubkey: string; relay: string }[], writeStreamCalls: 0,
      killed: 0, ended: 0, heldPrompts: held, emit, emitRaw: (s: string) => so.onStdout?.(s), emitStderr: (s: string) => so.onStderr?.(s),
      exit: (c: number | null = 0) => { if (!closed) { closed = true; exit.resolve(c); } },
      releaseNextPrompt: (r: AnyRec = { stopReason: "end_turn" }) => { const n = held.shift(); if (n) emit({ id: n.id, result: r }); return n; },
    };
    spawns.push(rec); poke();
    return {
      write: async (ch: string) => {
        if (state.onWriteChunk) await state.onWriteChunk(ch, rec);
        chunks.push(ch);
        const f0 = ch.charCodeAt(0), fl = ch.charCodeAt(ch.length - 1);
        if (ch.length && ((f0 >= 0xdc00 && f0 <= 0xdfff) || (fl >= 0xd800 && fl <= 0xdbff))) state.splitSurrogateChunks.push(ch);
        buf += ch;
        while (buf.includes("\n")) {
          const i = buf.indexOf("\n"), raw = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!raw.trim()) continue;
          const fr = JSON.parse(raw); frames.push(fr);
          if (fr.method === S_PRM) promptFrames.push(fr);
          poke();
          if (state.onFrame && await state.onFrame(fr, { emit, emitRaw: rec.emitRaw, emitStderr: rec.emitStderr, exit: rec.exit, spawn: rec, state, sessions }) === true) continue;
          const { id: rid, method: m, params: pr = {} } = fr;
          if (m === "session/cancel") { if (state.answerCancel) for (let k = held.length - 1; k >= 0; k--) if (held[k].sessionId === pr.sessionId) emit({ id: held.splice(k, 1)[0].id, result: { stopReason: "cancelled" } }); continue; }
          if (!m || rid === undefined) continue;
          if (m === "initialize") emit({ id: rid, result: { protocolVersion: state.protocolVersion, authMethods: state.authMethods, agentInfo: { name: state.serverName, version: state.serverVersion }, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, promptCapabilities: state.promptCapabilities, sessionCapabilities: { ...(state.supportsResume && { resume: {} }), ...(state.supportsClose && { close: {} }) }, ...(state.supportsLogout && { auth: { logout: {} } }), ...(state.supportsSystemPromptAppend && { _meta: { antigravity: { systemPrompt: { append: true } } } }) } } });
          else if (m === "authenticate") emit(state.authError ? { id: rid, error: state.authError } : { id: rid, result: {} });
          else if (m === "logout") emit(state.supportsLogout ? { id: rid, result: {} } : { id: rid, error: { code: -32601, message: "Not found" } });
          else if (m === "session/new" || m === "session/resume") { const sid = pr.sessionId ?? `11111111-1111-4111-8111-${String(++seq).padStart(12, "0")}`; const cur = sessions.get(sid) ?? { model: state.defaultModel, thought: undefined, cwd: pr.cwd }; sessions.set(sid, cur); emit({ id: rid, result: { sessionId: sid, configOptions: cfgOpts(cur.model, cur.thought) } }); }
          else if (m === "session/set_config_option") {
            const cur = sessions.get(pr.sessionId) ?? { model: state.defaultModel, thought: undefined };
            if (pr.configId === "model") { if (!state.models.some((x: AnyRec) => x.id === pr.value)) { emit({ id: rid, error: { code: -32602, message: "bad" } }); continue; } cur.model = pr.value; }
            else if (pr.configId === "thought_level") { const md = state.models.find((x: AnyRec) => x.id === cur.model); if (!md?.efforts?.some((e: AnyRec) => e.id === pr.value)) { emit({ id: rid, error: { code: -32602, message: "bad" } }); continue; } cur.thought = pr.value; }
            sessions.set(pr.sessionId, cur); emit({ id: rid, result: { configOptions: cfgOpts(cur.model, cur.thought) } });
          } else if (m === S_PRM) {
            if (state.thought) upd({ emit }, pr.sessionId, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: state.thought } });
            if (state.answer) upd({ emit }, pr.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: state.answer } });
            if (state.hold) held.push({ id: rid, sessionId: pr.sessionId, params: pr }); else emit({ id: rid, result: { stopReason: "end_turn", usage: state.usage } });
          } else emit({ id: rid, result: {} });
        }
      },
      async writeStream(stream: AsyncIterable<string>) {
        rec.writeStreamCalls++;
        try {
          for await (const ch of stream) await this.write(ch);
        } catch (err) {
          await this.kill();
          throw err;
        }
      },
      ...(so.agentCredential === true && !state.omitActAs && {
        actAs: async (agent: { pubkey: string; relay: string }) => {
          if (state.onActAs) await state.onActAs(agent, rec);
          rec.boundAgents.push({ pubkey: agent.pubkey, relay: agent.relay });
        },
      }),
      end: async () => { rec.ended++; rec.exit(0); }, kill: async () => { rec.killed++; rec.exit(null); }, exited: exit.promise,
    };
  };
  return { state, spawns, frames, promptFrames, chunks, sessions, spawn, waitForFrame: (p: (f: AnyRec) => boolean) => wait(() => frames.find(p)), waitForPrompt: (n = 1) => wait(() => promptFrames[n - 1]) };
}

export function createMockPluginUi(log: AnyRec) {
  const h = React.createElement;
  return {
    Button: ({ children: c, onClick, disabled: d, type = "button", ...r }: AnyRec) => (log.buttons.push(r), h("button", { type, disabled: d, onClick, "aria-label": r["aria-label"] }, c)),
    Input: ({ value: v, onValueChange: f, placeholder: p, disabled: d, name: n, id, "aria-label": a }: AnyRec) => h("input", { value: v ?? "", placeholder: p, disabled: d, name: n, id, "aria-label": a, onChange: (e: AnyRec) => f?.(e.target.value) }),
    Field: ({ label: l, description: ds, error: er, children: c }: AnyRec) => (log.fields.push({ label: l, hasError: Boolean(er) }), h("div", null, h("label", null, l, c), er ? h("div", { role: "alert" }, er) : ds ? h("p", null, ds) : null)),
    Dialog: ({ open, onOpenChange: f, title: t, children: c, actions: a }: AnyRec) => (!open ? null : h("div", { role: "dialog" }, h("h2", null, t), c, a, h("button", { onClick: () => f(false) }, "Close"))),
    Select: ({ label: l, value: v, onValueChange: f, options: os = [], groups: gs, error: er, disabled: d }: AnyRec) => {
      const renderOpt = (o: AnyRec) => h("option", { key: o.value, value: o.value }, o.label);
      const children = gs
        ? gs.map((g: AnyRec, idx: number) => g.label
          ? h("optgroup", { key: `${g.label}-${idx}`, label: g.label }, ...(g.options ?? []).map(renderOpt))
          : h(React.Fragment, { key: `ungrouped-${idx}` }, ...(g.options ?? []).map(renderOpt)))
        : os.map(renderOpt);
      return h("div", null, h("select", { role: "combobox", "aria-label": l, value: v, disabled: d, onChange: (e: AnyRec) => f(e.target.value) }, ...children), er ? h("span", { role: "alert" }, er) : null);
    },
    SettingsGroup: ({ children: c }: AnyRec) => h("section", null, c),
    PreferenceRow: ({ title: t, subtitle: s, trailing: tr, onClick }: AnyRec) => h("div", { onClick }, h("span", null, t), s && h("span", null, s), tr),
    EmptyState: ({ title: t, description: d, action: a }: AnyRec) => h("div", null, h("h3", null, t), d, a),
    RelativeTime: ({ time }: AnyRec) => (log.relativeTimes.push({ time }), h("time", null, String(time))),
  };
}

export function createMockAgentsUi(overrides: AnyRec = {}) {
  const h = React.createElement;
  const useOpenTranscript = (conv: AnyRec, _title: AnyRec, initial: AnyRec) => {
    const [open, setOpen] = React.useState<AnyRec | undefined>(() => initial?.initial);
    const doneRef = React.useRef<number | undefined>(undefined);
    React.useEffect(() => {
      if (initial && doneRef.current !== initial.opening) { doneRef.current = initial.opening; initial.done?.(); }
    }, [initial?.opening]);
    const prev = React.useRef(conv);
    if (prev.current?.channelId !== conv?.channelId || prev.current?.rootId !== conv?.rootId) {
      prev.current = conv;
      setOpen(initial?.initial);
    }
    return { open, show: (r: AnyRec) => setOpen(r), back: () => setOpen(undefined) };
  };
  return {
    Transcript: () => h("div", { "data-testid": "mock-transcript" }),
    Subview: ({ title, onBack, backLabel, children }: AnyRec) =>
      h("div", { "data-testid": "mock-subview" }, h("button", { type: "button", onClick: () => onBack?.(), "aria-label": backLabel }, title), children),
    useOpenTranscript,
    SaveButton: ({ form, saving, dirty, disabled }: AnyRec) =>
      dirty || saving ? h("button", { type: "submit", form, disabled }, saving ? "Saving…" : "Save") : null,
    ...overrides,
  };
}

export function createBuzzHost(applyFn: (ctx: Context) => void, o: HostOpts = {}) {
  const agy = createFakeAgy(o.agyOptions), mcp = createFakeMcp({ tools: o.mcpTools, failTools: o.failTools });
  const registered: AnyRec[] = [], cleanups: (() => void)[] = [], opened: AnyRec[] = [], commands: AnyRec[] = [], processLimitHandlers: (() => Promise<boolean>)[] = [];
  const replies: string[] = [], replyOptions: AnyRec[] = [], published: AnyRec[] = [], steps: AnyRec[] = [], namedTitles: string[] = [], acceptedCalls: number[] = [], actionCalls: string[] = [], toolCtxCalls: AnyRec[] = [];
  const files = new Map<string, Uint8Array>(Object.entries(o.files ?? {})), listeners = new Set<() => void>(), memberships = new Map<string, AnyRec[]>(Object.entries(o.memberships ?? { "owner/agent": [{ relay: "home", connected: true }] }));
  const store = o.omitAgentStorage ? undefined : (o.agentStorage ?? createMemoryAgentStore());
  const uiLog = { buttons: [], fields: [], relativeTimes: [] };
  const ctxUi = o.omitUi ? undefined : (o.ctxUi ?? createMockPluginUi(uiLog));
  const agentsUi = o.omitAgentsUi ? undefined : createMockAgentsUi(o.agentsUi);
  let snap: AnyRec = o.snapshot ?? { status: "ready", running: [] };
  const prof = o.profilePath ?? "/home/tester/.local/state/buzz-antigravity";
  const rel = `darwin_arm64\n${JSON.stringify({ version: "1.5.28", url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.28-1/darwin-arm/cli_mac_arm64.tar.gz", sha512: "a".repeat(128) })}\n`;
  const handlers: Record<string, (i?: string) => Promise<string | null>> = {
    "agy-check": async (i) => (i === "present\n" ? (o.present === false ? null : "/usr/local/bin/agy\n") : ""), release: async () => o.releaseOutput ?? rel,
    profile: async () => (o.profileCa ? `${prof}\n${o.profileCa}` : `${prof}\n`), "login-shell-key": async () => (o.shellKey === undefined ? "fake-terminal-api-key" : o.shellKey),
    "setup-folder": async (i) => (i === "new\n" ? "/tmp/buzz-antigravity-setup-AbCd1234\n" : i?.startsWith("children\n") ? "absent\n" : ""),
    "session-log": async () => "431\nnosteps\n", "session-files": async () => `R ${prof}/antigravity-acp\n`, ...(o.commandHandlers ?? {}),
  };
  const host: AnyRec = {
    spawn: o.omitSpawn ? undefined : async (id: string, so: AnyRec) => (o.onSpawn ? (await o.onSpawn(id, so)) ?? agy.spawn(id, so) : agy.spawn(id, so)),
    serveMcp: o.omitServeMcp ? undefined : mcp.serveMcp, resolveDirectory: o.omitResolveDirectory ? undefined : async (p: string) => (p === "~/.buzz" ? "/workspace" : p),
    ...(o.omitProbeDirectory ? {} : { probeDirectory: o.probeDirectory ?? (async (p: string) => (p === "~/.buzz" ? "/workspace" : p)) }),
    ...(o.omitProcessLimit ? {} : {
      onProcessLimit: (fn: () => Promise<boolean>) => {
        processLimitHandlers.push(fn);
        return () => { const idx = processLimitHandlers.indexOf(fn); if (idx >= 0) processLimitHandlers.splice(idx, 1); };
      },
    }),
    runCommand: async (id: string, input?: string) => (commands.push({ id, input }), handlers[id] ? handlers[id](input) : null),
    ...(o.readFile !== false && { readFile: async (p: string, opts?: { cwd?: string }) => { const f = files.get(p) ?? files.get(opts?.cwd ? `${opts.cwd}/${p}` : p); if (f) return f; throw new Error(`ENOENT: ${p}`); } }),
    ...(o.repositoryFolders && { repositoryFolders: o.repositoryFolders }),
  };
  const kit = o.omitKit ? null : {
    conversation: async (d: AnyRec) => ({ key: `${d.channelId}/${d.root ?? "root"}`, channel: d.channelId, root: d.root ?? "root", where: "#work", topLevel: d.topLevel === true }),
    systemPrompt: async () => "Buzz base instructions",
    turnPrompt: async (d: AnyRec, _p: AnyRec, op: AnyRec) => ({ text: d.trigger?.type === "mention" ? d.trigger.event?.content ?? "" : d.promptText ?? "", cursor: `cur:${op?.cursor ?? "0"}`, restore: () => {} }),
    tools: (...a: AnyRec[]) => (toolCtxCalls.push(a), mcp.upstream()), reply: async (_a: AnyRec, _p: AnyRec, t: string, op: AnyRec) => { replies.push(t); replyOptions.push(op); },
    ...(o.omitResolveConversationFolder ? {} : { resolveConversationFolder: o.resolveConversationFolder ?? (async () => undefined) }),
    standalonePrompt: (a: AnyRec, t: string) => `<context>\nScope: standalone\nAgent: ${a.key}\n</context>\n\n${t}`, ...(o.kitOverrides ?? {}),
  };
  const agents: AnyRec = {
    harness: kit, register: (t: AnyRec) => registered.push(t), snapshot: () => snap, subscribe: (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn)),
    memberships: (pk: string) => memberships.get(pk) ?? [], conversationFolder: o.conversationFolder ?? (() => undefined),
    ...(o.omitDispatchHook ? {} : { dispatchHook: o.dispatchHook ?? (async () => undefined) }),
    ...(o.supportsGuardedWake && { supportsGuardedWake: true, wake: async () => ({ status: "accepted" }) }),
    ...(agentsUi && { ui: agentsUi }), ...(store && { storage: store }),
  };
  applyFn({ react: React, effect: (fn: () => (() => void) | void) => { const u = fn(); if (typeof u === "function") cleanups.push(u); }, pluginOwner: { id: "com.squareup.antigravity", revision: "1" }, navigation: { open: async (t: AnyRec) => { opened.push(t); } }, host, agents, ...(ctxUi && { ui: ctxUi, reflect: { get: (k: string) => (k === "ui" ? ctxUi : undefined) } }) } as unknown as Context);

  let seq = 0;
  const makeDelivery = (content: string, ov: AnyRec = {}) => {
    const donePs: Promise<AnyRec>[] = [], ac = new AbortController(); let stopper: (() => void) | null = null;
    const delivery: AnyRec = {
      channelId: ov.channelId ?? "chan-1", root: ov.root ?? "root-1", where: "#work", topLevel: ov.topLevel === true,
      agent: { key: "owner/agent", pubkey: "a".repeat(64), owner: "owner-pubkey", relay: "wss://buzz.example", name: "Clover", media: async (u: string) => { const h = ov.media?.get?.(u); if (!h) throw new Error(`Media: ${u}`); return h; }, publish: async (ev: AnyRec) => { published.push(ev); return { id: `pub-${published.length}`, ...ev }; }, ...(ov.agent ?? {}) },
      config: { model: "gemini-fast", effort: "", workspace: "~/.buzz", instructions: "", scope: "thread", ...(ov.config ?? {}) },
      ...(ov.model !== undefined && { model: ov.model }),
      ...(ov.effort !== undefined && { effort: ov.effort }),
      ...(ov.route && { route: ov.route }),
      ...(ov.place && { place: ov.place }),
      ...(ov.placement && { placement: ov.placement }),
      trigger: ov.trigger ?? { type: "mention", event: { id: ov.eventId ?? `evt-${++seq}`, pubkey: ov.senderPubkey ?? "owner-pubkey", content, tags: ov.tags ?? [] } },
      current: () => true, workingUntil: (p: Promise<AnyRec>) => { donePs.push(p); }, interruptible: (fn: () => void) => { stopper = fn; },
      step: (tool: string, target?: string, origin?: string) => { steps.push({ tool, target, origin }); }, named: (t: string) => { namedTitles.push(t); },
      accepted: () => { acceptedCalls.push(Date.now()); }, action: (id: string) => { actionCalls.push(id); }, signal: ac.signal,
    };
    return { delivery, done: (): Promise<AnyRec> => Promise.all(donePs).then((r) => r.at(-1) ?? {}), stop: () => stopper?.(), hasStopper: () => typeof stopper === "function" };
  };
  const runTurn = async (text: string, ov?: AnyRec): Promise<AnyRec> => { const d = makeDelivery(text, ov); await registered[0].run(d.delivery); return d.done(); };
  const makeStandaloneTurn = (prompt: string, ov: AnyRec = {}) => { const key = ov.key ?? "watch-1", base = makeDelivery(prompt, { trigger: { type: "interest", slug: key }, ...ov }); return { ...base, turn: { key, prompt: async () => prompt, delivery: base.delivery, signal: base.delivery.signal } }; };
  const waitForProvider = (p: (s: AnyRec) => boolean) => { const pr = registered[0]?.provider; return p(pr.snapshot()) ? Promise.resolve(pr.snapshot()) : new Promise<AnyRec>((r) => { const s = pr.subscribe(() => { const v = pr.snapshot(); if (p(v)) { s(); r(v); } }); }); };
  const activityText = () => store ? [...store.keys()].filter((k: string) => k.startsWith(`${ACTIVITY_KEY}/`)).map((k: string) => store.get(k) ?? "").join("\n") : "";
  const activityRows = () => store ? [...store.keys()].filter((k: string) => k.startsWith(`${ACTIVITY_KEY}/`)).flatMap((k: string) => { const raw = store.get(k); return raw ? JSON.parse(raw) : []; }) : [];
  return {
    type: registered[0], defaultConfig: () => registered[0]?.defaults().config, waitForProvider, runTurn, registered, agy, mcp, commands, opened, replies, replyOptions, published, steps, namedTitles, acceptedCalls, actionCalls, toolCtxCalls, memberships, store, uiLog, processLimitHandlers, activityText, activityRows,
    emitDirectory: (n?: AnyRec) => { if (n) snap = n; listeners.forEach((fn) => fn()); }, unload: () => cleanups.splice(0).forEach((u) => u()), makeDelivery, makeStandaloneTurn,
  };
}

export async function withHost<T>(applyFn: (ctx: Context) => void, opts: HostOpts, fn: (h: ReturnType<typeof createBuzzHost>) => Promise<T> | T) {
  const h = createBuzzHost(applyFn, opts);
  try { return await fn(h); } finally { h.unload(); }
}
