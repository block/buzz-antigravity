export const workspace = "/Users/mira/lantern";
export const skill = {
  name: "lantern-check",
  description: "Check the Lantern staging checklist and return its receipt.",
  path: "/Users/mira/.agents/skills/lantern-check/SKILL.md",
  displayPath: "~/.agents/skills/lantern-check/SKILL.md",
};

const checklist = `${workspace}/staging-checklist.txt`;
const receiptFile = `${workspace}/staging-receipt.txt`;
export const files = new Map([
  [checklist, "Staging checklist\n✓ Preview deploy verified\n✓ Smoke checks passed\n"],
  [skill.path, `# lantern-check\nRead ${receiptFile} and return its receipt.\n`],
  [receiptFile, "LANTERN-READY-042\n"],
]);

const options = [
  { id: "model", category: "model", name: "Model", type: "select", currentValue: "lantern-fast", options: [{ value: "lantern-fast", name: "Lantern Fast" }, { value: "lantern-pro", name: "Lantern Pro" }] },
  { id: "thinking", category: "thought_level", name: "Thinking", type: "select", currentValue: "low", options: [{ value: "low", name: "Low" }, { value: "high", name: "High" }] },
];
const efforts = [{ id: "low", label: "Low" }, { id: "high", label: "High" }];
export const catalog = { models: [{ id: "lantern-fast", label: "Lantern Fast", efforts }, { id: "lantern-pro", label: "Lantern Pro", efforts }], defaultModel: "lantern-fast" };

function selectedSkill(prompt) {
  const line = prompt.match(/<referenced-skills>\n([^\n]+)\n<\/referenced-skills>/)?.[1];
  return line?.match(/"(?:[^"\\]|\\.)*"/g)?.map((q) => JSON.parse(q)).find((p) => p === skill.path);
}

export function createPeer({ emit, callTool, fixture, receipts, openSession, sessions, env }) {
  let signedIn = false, stopped = false, seq = 0;
  const permissions = new Map(), active = new Map();
  const out = (msg) => { if (!stopped) emit({ jsonrpc: "2.0", ...msg }); };
  const ok = (id, result) => out({ id, result });
  const err = (id, code, message) => out({ id, error: { code, message } });
  const upd = (sessionId, update) => out({ method: "session/update", params: { sessionId, update } });

  async function read(sessionId, title, path, signal) {
    const toolCall = { toolCallId: `read-${++seq}`, title, kind: "read", status: "pending", rawInput: { path } };
    const pid = `permission-${++seq}`;
    const outcome = await new Promise((resolve) => {
      const cancel = () => resolve(undefined);
      signal.addEventListener("abort", cancel, { once: true });
      permissions.set(pid, (v) => { signal.removeEventListener("abort", cancel); resolve(v); });
      out({ id: pid, method: "session/request_permission", params: { sessionId, toolCall, options: [
        { optionId: "read-once", name: "Allow once", kind: "allow_once" },
        { optionId: "read-always", name: "Always allow", kind: "allow_always" },
        { optionId: "reject", name: "Reject", kind: "reject_once" },
      ] } });
    });
    permissions.delete(pid);
    signal.throwIfAborted();
    receipts.permissions.push({ sessionId, title, outcome });
    if (outcome?.outcome !== "selected" || !["read-once", "read-always"].includes(outcome.optionId)) throw new Error("The example file read was not authorized");
    upd(sessionId, { sessionUpdate: "tool_call", ...toolCall, status: "in_progress" });
    if (fixture.prompt === "working") await new Promise((r) => signal.addEventListener("abort", r, { once: true }));
    signal.throwIfAborted();
    const contents = files.get(path);
    if (contents === undefined) throw new Error("No such example file");
    receipts.tools.push({ sessionId, title, path, result: contents });
    upd(sessionId, { sessionUpdate: "tool_call_update", toolCallId: toolCall.toolCallId, status: "completed", rawOutput: contents });
    return contents;
  }

  async function run(id, params, session, stop) {
    const { sessionId } = params, { signal } = stop;
    const prompt = params.prompt.filter((b) => b.type === "text").map((b) => b.text).join("");
    const path = selectedSkill(prompt), turn = receipts.turns.length + 1;
    receipts.turns.push({ sessionId, skillPath: path ?? null });
    let reply;
    if (path) {
      receipts.skillPaths.push(path);
      const dest = (await read(sessionId, "Read lantern-check skill", path, signal)).match(/^Read (\S+) and return its receipt\.$/m)?.[1];
      reply = `Lantern check complete. Receipt: ${(await read(sessionId, "Read Lantern check receipt", dest, signal)).trim()}.`;
    } else {
      if (turn > 1) throw new Error("Select lantern-check in the composer before sending another request");
      await read(sessionId, "Read staging checklist", checklist, signal);
      reply = "Lantern checks passed. The staging checklist is ready.";
    }
    signal.throwIfAborted();
    await callTool(session.server, "send", { text: reply, audience: "everyone" });
    signal.throwIfAborted();
    upd(sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: reply } });
    ok(id, { stopReason: "end_turn", usage: { inputTokens: 125, outputTokens: 26 } });
  }

  return {
    accept({ id, method, params = {}, result }) {
      if (!method) { permissions.get(id)?.(result?.outcome); return; }
      const session = sessions.get(params.sessionId);
      switch (method) {
        case "initialize":
          return ok(id, {
            protocolVersion: 1,
            agentInfo: { name: "Antigravity ACP Server", version: fixture.account?.auth?.method === "oauth-personal" ? "1.5.28" : (fixture.version && fixture.version !== "checking" ? fixture.version : "1.5.12") },
            authMethods: [{ id: "oauth-personal" }, { id: "oauth-business" }, { id: "gemini-api-key" }, { id: "agent-platform" }],
            agentCapabilities: { mcpCapabilities: { http: true }, sessionCapabilities: { resume: {}, close: {} }, ...(fixture.logout !== "unsupported" && { auth: { logout: {} } }), _meta: { antigravity: { systemPrompt: { append: true } } } },
          });
        case "authenticate":
          if (fixture.authenticate === "pending") return;
          if (fixture.authenticate === "verification") {
            return err(id, -32000, JSON.stringify({ error: { code: 403, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", domain: "cloudcode-pa.googleapis.com", reason: "VALIDATION_REQUIRED", metadata: { validation_url: "https://accounts.google.com/signin/continue?sarp=1&scc=1" } }] } }));
          }
          if (fixture.authenticate === "rejected" || (params.methodId === "gemini-api-key" && !env?.GEMINI_API_KEY)) return err(id, -32602, "The credentials were rejected");
          if (fixture.prompt === "expired") return err(id, -32000, "Sign-in expired");
          signedIn = true; receipts.authenticated.push(params.methodId); return ok(id, {});
        case "logout":
          if (fixture.logout === "pending") return;
          signedIn = false; return ok(id, {});
        case "session/new": case "session/resume": {
          const probe = !params.mcpServers?.length;
          if (!signedIn || fixture.prompt === "expired") return err(id, -32000, "Sign-in expired");
          if (!probe && ((method === "session/resume" && !session) || !params._meta?.antigravity?.systemPrompt?.append)) return err(id, -32602, "The demo session is not available");
          const sessionId = session ? params.sessionId : openSession();
          const cur = session ?? { configOptions: probe && fixture.models === "none" ? [] : structuredClone(options) };
          cur.server = params.mcpServers.find(({ name }) => name === "buzz");
          sessions.set(sessionId, cur);
          return ok(id, { sessionId, configOptions: cur.configOptions });
        }
        case "session/set_config_option": {
          const opt = session?.configOptions.find((o) => o.id === params.configId);
          if (!opt?.options.some((o) => o.value === params.value)) return err(id, -32602, "Unknown demo config option");
          opt.currentValue = params.value; return ok(id, { configOptions: session.configOptions });
        }
        case "session/prompt": {
          if (!session) return err(id, -32602, "No open demo session");
          const stop = new AbortController();
          active.set(params.sessionId, stop);
          void run(id, params, session, stop).catch((f) => {
            if (stop.signal.aborted) ok(id, { stopReason: "cancelled" });
            else { receipts.failures.push(f.message); err(id, -32603, f.message); }
          }).finally(() => active.delete(params.sessionId));
          return;
        }
        case "session/cancel": active.get(params.sessionId)?.abort(); return;
        case "session/close": return ok(id, {});
        default: if (id !== undefined) err(id, -32601, "Unknown demo ACP method");
      }
    },
    close() { stopped = true; for (const s of active.values()) s.abort(); },
  };
}
