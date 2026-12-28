import { bundledPlugins } from "/src/bundled/index.ts";
import { catalog, createPeer, files, skill, workspace } from "./acp.mjs";
import { subagentError, subagentStepText, subagentThinking, subagentToolTitle } from "./visual-data.mjs";

const relay = "wss://demo-community.invalid", pluginId = "com.squareup.antigravity";
const acpRoot = "/Users/mira/.local/state/buzz-antigravity/antigravity-acp", childId = "lantern-subagent-child";
const fixture = globalThis.__AGY_DEMO_FIXTURE__ ?? {};
export const state = await fetch("/__demo/state").then((r) => r.json());
export const agentKey = state.people.clover;
const identity = { pubkey: agentKey, relay, owner: state.viewer, type: `${pluginId}/antigravity`, name: "Clover", deleted: false };
let created = !fixture.creation;
const recordKey = `buzz.agent.v1:${agentKey}`;
const agentState = new Map([[recordKey, JSON.stringify({ pubkey: agentKey, attention: {}, config: { workspace, ...fixture.config } })]]);
let stateVersion = 1;
const agentStateVersions = new Map([[recordKey, String(stateVersion)]]);
const putAgentState = (key, value) => {
  if (value === null) { agentState.delete(key); agentStateVersions.delete(key); }
  else { agentState.set(key, value); agentStateVersions.set(key, String(++stateVersion)); }
};

const STORE = "com.squareup.antigravity.v1", ACTIVITY_STORE = "com.squareup.antigravity.activity.v1";
let version = fixture.version === undefined ? "1.5.12" : fixture.version;
const releaseVersion = fixture.releaseVersion ?? (version && version !== "checking" ? version : "1.5.12");
const account = fixture.account === undefined ? { auth: { method: "gemini-api-key", project: "", location: "" }, signedIn: true, models: true } : fixture.account;
const seedAgentState = () => {
  if (version && version !== "checking") putAgentState(`${STORE}/install`, JSON.stringify({ version, installedAt: Date.now() }));
  if (account) {
    putAgentState(`${STORE}/auth`, JSON.stringify(account.auth));
    if (account.signedIn) putAgentState(`${STORE}/signed-in`, JSON.stringify(account.auth));
    const ver = version && version !== "checking" ? { version } : {};
    if (account.models) putAgentState(`${STORE}/models`, JSON.stringify({ auth: account.auth, refreshedAt: Date.now(), ...ver, ...(typeof account.models === "object" ? account.models : catalog) }));
    else if (account.signedIn) putAgentState(`${STORE}/models`, JSON.stringify({ auth: account.auth, models: [], refreshedAt: Date.now(), ...ver }));
  }
  if (!fixture.activity) return;
  const ch = state.channels["lantern-dev"].id, another = Boolean(fixture.activity.anotherConversation);
  const withAuthor = (list) => list.map(({ noAuthor, steps, ...rest }) => ({
    ...rest, ...(!noAuthor && !rest.authorPubkey && { authorPubkey: state.viewer }),
    steps: steps.map((s) => (s.kind === "asked" && !s.authorPubkey ? { ...s, authorPubkey: state.viewer } : s)),
  }));
  const seeded = withAuthor(fixture.activity.turns);
  const rows = [[agentKey, { key: another ? `${ch}/older-thread` : ch, where: another ? "Earlier Lantern checklist" : "#lantern-dev", conversation: !another, at: seeded.at(-1).at }, seeded]];
  for (const ex of fixture.activity.recent ?? []) {
    const t = withAuthor(ex.turns);
    rows.push([agentKey, { key: ex.sameChannel ? `${ch}/${ex.root}` : ex.key, where: ex.where, conversation: ex.conversation ?? true, at: t.at(-1).at }, t]);
  }
  for (const [agent, meta, turns] of rows) {
    putAgentState(`${ACTIVITY_STORE}/${encodeURIComponent(agent)}/${encodeURIComponent(meta.key)}`, JSON.stringify([[agent, meta, turns]]));
  }
};
seedAgentState();
const origClear = Storage.prototype.clear;
Storage.prototype.clear = function () { origClear.call(this); if (this === localStorage) { Storage.prototype.clear = origClear; localStorage.setItem("buzz-thread-placement.v1", "side"); } };

const plugins = bundledPlugins.map(({ manifest, enabledByDefault = true }) => ({
  manifest, source: "bundled", enabled: enabledByDefault, revision: "bundled", previous: null, reloadable: false, error: null,
}));
const receipts = { authenticated: [], boundAgents: [], envAgents: [], permissions: [], tools: [], skillPaths: [], turns: [], publications: [], failures: [] };
globalThis.__AGY_DEMO__ = { agentKey, skill, receipts };

async function agentRelay(path, body) {
  const r = await fetch(`/__demo/agent/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const res = await r.json();
  if (!r.ok) throw new Error(res.error);
  return res;
}

let nextHandle = 0, nextRequest = 0, nextSession = 0, nextCb = 0;
const processes = new Map(), sessions = new Map(), servers = new Map(), callbacks = new Map(), subagentFiles = new Map();
const pending = new Promise(() => {});

function subagentSessionFiles(input) {
  const [parentId, reqChild] = String(input ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parentId) return null;
  const put = (rel, body) => { subagentFiles.set(`${acpRoot}/${rel}`, body); return `F ${body.length} ${rel}`; };
  if (!reqChild) {
    return [`R ${acpRoot}`,
      put(`brain/${parentId}/.system_generated/subagents/${childId}.json`, JSON.stringify({ conversationId: childId, state: "SUBAGENT_STATE_DONE" })),
      put(`brain/${parentId}/.system_generated/messages/report-1.json`, JSON.stringify({ id: "report-1", sender: childId, priority: "MESSAGE_PRIORITY_LOW", content: "Staging verified." })),
      put(`brain/${parentId}/.system_generated/messages/read.json`, JSON.stringify({ "report-1": true })),
      "T",
    ].join("\n");
  }
  if (reqChild !== childId) return null;
  const launch = JSON.stringify({ sender: parentId, content: "Verify Lantern staging", sourceMetadata: { tool: { conversationId: parentId, toolCall: { id: "sub-verify", name: "invoke_subagent" } } } });
  const rows = [
    { step_index: 1, type: "PLANNER_RESPONSE", status: "DONE", thinking: subagentThinking, tool_calls: [{ name: "run_command", args: { CommandLine: "curl -sf https://staging.lantern.invalid/health", toolSummary: subagentToolTitle } }] },
    { step_index: 2, type: "GENERIC", status: "RUNNING", content: "Preview health check started." },
    { step_index: 3, type: "ERROR_MESSAGE", error: subagentError },
    { step_index: 4, type: "PLANNER_RESPONSE", status: "FAILED", content: subagentStepText },
    { step_index: 5, type: "CHECKPOINT" },
    { step_index: 6, type: "SYSTEM_MESSAGE", content: "<SYSTEM_MESSAGE>\n[Message] sender=system content=Health probe checkpoint recorded.\n</SYSTEM_MESSAGE>" },
  ].map((r) => JSON.stringify(r));
  return [`R ${acpRoot}`, put(`brain/${childId}/.system_generated/messages/launch-1.json`, launch), "T", ...rows].join("\n");
}

async function callTool(cfg, name, args) {
  const auth = cfg?.headers?.find((h) => h.name.toLowerCase() === "authorization");
  const srv = [...servers.values()].find((s) => s.url === cfg?.url && auth?.value === `Bearer ${s.token}`);
  if (!srv) throw new Error("Buzz tools are unavailable");
  const req = ++nextRequest;
  const reply = new Promise((resolve, reject) => srv.waiting.set(req, { resolve, reject }));
  srv.onEvent.onmessage({ type: "request", request: req, body: JSON.stringify({ jsonrpc: "2.0", id: req, method: "tools/call", params: { name, arguments: args } }) });
  const res = JSON.parse(await reply);
  if (!res?.result || res.result.isError) throw new Error("Buzz could not send the demo reply");
  return res.result;
}

function stopProcess(handle, code) {
  const p = processes.get(handle);
  if (!p) return;
  processes.delete(handle);
  p.peer?.close();
  p.onEvent.onmessage({ type: "exit", code });
}

window.isTauri = true;
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
window.__TAURI_INTERNALS__ = {
  transformCallback(cb, once = false) { const id = ++nextCb; callbacks.set(id, (v) => { if (once) callbacks.delete(id); cb?.(v); }); return id; },
  unregisterCallback(id) { callbacks.delete(id); },
  async invoke(cmd, args = {}) {
    switch (cmd) {
      case "plugin_catalog": return { status: "ready", externalPluginsPaused: false, catalog: { profile: "demo", location: "Demo profile", plugins: structuredClone(plugins) } };
      case "plugin_module": return "export function apply() {}";
      case "deep_link_take": return [];
      case "seen_merge": return [...new Set([...(args.marks ?? []), "buzz.channels/sidebar-tour-workspaces-1", "buzz.channels/sidebar-from-earlier", "buzz.channels/sidebar-grip-tip"])];
      case "app_agent_state_load":
        if (args.key !== undefined) return agentState.has(args.key) ? { [args.key]: agentState.get(args.key) } : {};
        if (args.prefix !== undefined) return Object.fromEntries([...agentState].filter(([k]) => k.startsWith(args.prefix)));
        if (Array.isArray(args.skip) && args.skip.length) return Object.fromEntries([...agentState].filter(([k]) => !args.skip.some((p) => k.startsWith(p))));
        return Object.fromEntries(agentState);
      case "app_agent_state_entry":
        return agentState.has(args.key) ? { value: agentState.get(args.key), version: agentStateVersions.get(args.key) ?? null } : null;
      case "agent_env_status": return { names: [] };
      case "app_agent_state_set":
        if (args.absent && agentState.has(args.key)) return agentState.get(args.key);
        if (args.key === recordKey && args.value !== agentState.get(recordKey)) {
          if (fixture.save === "pending") return pending;
          if (fixture.save === "failed") throw new Error("Could not save the demo agent settings");
        }
        putAgentState(args.key, args.value);
        return null;
      case "app_agent_state_set_if": {
        if (args.key === recordKey && args.value !== agentState.get(recordKey)) {
          if (fixture.save === "pending") return pending;
          if (fixture.save === "failed") throw new Error("Could not save the demo agent settings");
        }
        const current = agentState.get(args.key) ?? null;
        const held = agentStateVersions.get(args.key) ?? null;
        if (current !== (args.expected ?? null) || (args.version != null && args.version !== held)) {
          return { status: "changed", current, version: held };
        }
        putAgentState(args.key, args.value);
        return { status: "saved" };
      }
      case "app_agent_list": return created ? [identity] : [];
      case "app_agent_create": created = true; return identity;
      case "app_agent_claim": return args.pubkey === agentKey;
      case "app_agent_publish": {
        const ev = await agentRelay("publish", { pubkey: args.pubkey, event: args.event });
        if (args.event.kind === 9) receipts.publications.push({ id: ev.id, pubkey: ev.pubkey, sig: ev.sig, content: ev.content });
        return ev;
      }
      case "app_agent_query": return agentRelay("query", { filters: args.filters });
      case "plugin_host_run_command":
        if (args.id !== pluginId) return null;
        if (args.commandId === "profile") return fixture.profile === "failed" ? null : "/Users/mira/.local/state/buzz-antigravity";
        if (args.commandId === "login-shell-key") return fixture.shellKey === undefined ? "lantern-demo-key" : fixture.shellKey;
        if (args.commandId === "session-files") return (fixture.subagent || fixture.showcase) ? subagentSessionFiles(args.input) : null;
        if (args.commandId === "agy-check") return args.input === "present\n" ? (version === "checking" ? pending : version ? "/usr/local/bin/agy\n" : null) : "";
        if (args.commandId === "setup-folder") return args.input === "new\n" ? "/Users/mira/.local/state/buzz-antigravity/setup/demo\n" : "";
        if (args.commandId === "session-log") return "nosteps\n";
        if (args.commandId === "release") return `darwin_arm64\n${JSON.stringify({ version: releaseVersion, url: `https://storage.googleapis.com/antigravity-public/antigravity-cli/${releaseVersion}-1/darwin-arm/cli_mac_arm64.tar.gz`, sha512: "0".repeat(128) })}`;
        return args.commandId === "version" ? (version === "checking" ? pending : version) : null;
      case "plugin_host_resolve_directory": {
        if (args.id !== pluginId) throw new Error("Directory unavailable in preview");
        const resolved = args.path === "~" ? "/Users/mira" : args.path.replace(/^~\//, "/Users/mira/");
        if (args.probe && fixture.missingFolders?.includes(args.path)) return null;
        return resolved;
      }
      case "plugin_host_read_file": {
        const path = args.path.startsWith("/") ? args.path : `${args.cwd}/${args.path}`;
        const contents = files.get(path) ?? subagentFiles.get(path);
        if (args.id !== pluginId || contents === undefined) throw new Error("No such example file");
        return new TextEncoder().encode(contents).buffer;
      }
      case "local_skills_list": return args.roots?.includes("~/.agents/skills") ? [skill] : [];
      case "plugin_host_process_spawn": {
        if (args.id !== pluginId) throw new Error("Process unavailable in preview");
        const { onEvent } = args, handle = ++nextHandle;
        if (args.processId === "install") {
          const verb = args.args?.[0];
          if (verb === "verify") {
            const peer = {
              accept({ id, method }) {
                if (method === "initialize") onEvent.onmessage({ type: "stdout", data: `${JSON.stringify({ jsonrpc: "2.0", id, result: { protocolVersion: 1, agentInfo: { name: "Antigravity ACP Server", version: releaseVersion }, agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {} }, auth: { logout: {} } } } })}\n` });
              },
              close() {},
            };
            processes.set(handle, { onEvent, peer, stdin: "" });
            return handle;
          }
          processes.set(handle, { onEvent });
          if (verb === "stage" && fixture.install === "pending") return handle;
          queueMicrotask(() => {
            if (!processes.has(handle)) return;
            if (verb === "stage" && fixture.install === "failed") { onEvent.onmessage({ type: "stderr", data: "The demo installer could not unpack Antigravity.\n" }); stopProcess(handle, 1); }
            else if (verb === "stage") { onEvent.onmessage({ type: "stdout", data: "/Users/mira/.local/bin/.agy-install.demo01\n" }); stopProcess(handle, 0); }
            else if (verb === "activate") { if (fixture.install !== "not-found") version = releaseVersion; stopProcess(handle, 0); }
            else stopProcess(handle, 0);
          });
          return handle;
        }
        if (args.processId !== "agy" || args.args?.[0] !== "acp") throw new Error("Unknown demo process");
        receipts.envAgents.push({ secrets: args.secrets ?? [], envAgent: args.envAgent ?? null });
        let showcaseEmitted = false;
        const emitRaw = (v) => onEvent.onmessage({ type: "stdout", data: `${JSON.stringify(v)}\n` });
        const emit = (v) => {
          emitRaw(v);
          const u = v?.method === "session/update" ? v.params?.update : undefined;
          if (!fixture.showcase || showcaseEmitted || u?.sessionUpdate !== "tool_call_update" || u.status !== "completed") return;
          showcaseEmitted = true;
          const send = (update) => emitRaw({ jsonrpc: "2.0", method: "session/update", params: { sessionId: v.params.sessionId, update } });
          send({ sessionUpdate: "tool_call", toolCallId: "verify-notes", name: "run_command", title: "Run command", kind: "edit", status: "in_progress", rawInput: { CommandLine: "lantern-verify --staging", toolSummary: "Verify staging deploy" }, locations: [{ path: `${workspace}/release-notes.md` }] });
          send({ sessionUpdate: "tool_call_update", toolCallId: "verify-notes", title: "Ran command", status: "completed", content: [{ type: "diff", path: `${workspace}/release-notes.md`, oldText: "Status: pending", newText: "Status: staging verified" }] });
          send({ sessionUpdate: "tool_call", toolCallId: "sub-verify", name: "invoke_subagent", title: "Subagent", status: "completed", rawInput: { role: "Checklist verifier" }, rawOutput: "Staging verified." });
          send({ sessionUpdate: "usage_update", used: 4200, size: 128_000 });
        };
        const peer = createPeer({ emit, callTool, fixture, receipts, sessions, openSession: () => `lantern-session-${++nextSession}`, env: args.env });
        processes.set(handle, { onEvent, peer, stdin: "" });
        return handle;
      }
      case "plugin_host_process_write": {
        const p = processes.get(args.handle);
        if (!p?.peer) throw new Error("ACP process unavailable in preview");
        const lines = (p.stdin + (args.data ?? "")).split("\n");
        p.stdin = lines.pop() ?? "";
        for (const line of lines) if (line.trim()) p.peer.accept(JSON.parse(line));
        if (args.close) stopProcess(args.handle, 0);
        return;
      }
      case "plugin_host_process_bind_agent": {
        if (!processes.has(args.handle)) throw new Error("ACP process unavailable in preview");
        receipts.boundAgents.push({ pubkey: args.pubkey, relay: args.relay });
        return;
      }
      case "plugin_host_process_kill": return stopProcess(args.handle, null);
      case "plugin_host_mcp_serve": {
        if (args.id !== pluginId) throw new Error("MCP unavailable in preview");
        const handle = ++nextHandle, url = `http://127.0.0.1:1/mcp/${handle}`, token = `lantern-preview-${handle}`;
        servers.set(handle, { url, token, onEvent: args.onEvent, waiting: new Map() });
        return { handle, url, token };
      }
      case "plugin_host_mcp_reply": { const w = servers.get(args.handle)?.waiting; w?.get(args.request)?.resolve(args.body); w?.delete(args.request); return; }
      case "plugin_host_mcp_close": {
        const s = servers.get(args.handle);
        if (!s) return;
        servers.delete(args.handle); s.onEvent.onmessage({ type: "closed" });
        for (const { reject } of s.waiting.values()) reject(new Error("Buzz tools closed"));
        return;
      }
      default: return null;
    }
  },
};
