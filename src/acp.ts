import type { Host } from "@buzz/author";
import { allow, withSignal } from "./config";
import { copy } from "./copy";
import type { AgentIdentity, Json } from "./host";
import { AUTH_GRANT_RE, classifyProcessExit, createLineRedactor, isDiskFullText, isLicenseDeniedText, safeAuthReason, verificationUrl } from "./provider-error";
export { AUTH_GRANT_RE };

export type Spawn = NonNullable<Host["spawn"]>;
type Child = Awaited<ReturnType<Spawn>>;
export const EXIT_GRACE_MS = 250;
export const CLOSE_EXIT_TIMEOUT_MS = 5000;
export class AgyError extends Error {}
export class SetupTimeoutError extends AgyError { constructor() { super(copy.error.setupTimeout); } }
export class DiskFullError extends AgyError { constructor() { super(copy.error.diskFull); } }
export class ProcessExited extends AgyError {
  constructor(readonly code: number | null, readonly stderr?: string) {
    super(code !== null && code !== 0 ? copy.error.processDisconnectedWithCode(code) : copy.error.processDisconnected);
  }
}
export class SignInRequired extends AgyError {
  readonly detail: string;
  constructor(detail?: string) {
    const clean = safeAuthReason(detail);
    super(clean ? `${copy.error.signInRequired} ${clean}` : copy.error.signInRequired);
    this.detail = clean;
  }
}
export class AccountVerificationRequired extends AgyError {
  constructor(readonly url?: string) { super(copy.error.accountVerification); }
}
export class ModelUnavailableError extends AgyError {
  constructor(readonly model: string, message: string = copy.error.settingNotOffered) { super(message); }
}
export class AcpError extends AgyError {
  constructor(readonly code: number, readonly method: string, readonly detail = "", readonly data?: unknown) {
    super(code === -32000 ? copy.error.signInRequired : method === "authenticate" ? copy.error.authFailed : copy.error.acpRejected(method, code));
  }
}
const disconnectedError = () => new AgyError(copy.error.processDisconnected);
const DATA_KEYS = ["details", "detail", "error", "error_subtype", "error_description", "message"] as const;
const GENERIC_ACP_RE = /^(?:invalid params|internal error|unknown error|authentication failed)$/i;
const MAX_STRAY_LINES = 100;
const MAX_STDERR_CHARS = 2048, MAX_STDERR_LINES = 10, MAX_STDERR_LINE_CHARS = 512;
const OMITTED_STDERR_LINE = "[omitted long stderr line]";
const WRITE_CHUNK_CHARS = 262_144;
async function* frameChunks(line: string, signal: AbortSignal, submitted?: () => void) {
  for (let off = 0; off < line.length;) {
    signal.throwIfAborted();
    let end = Math.min(off + WRITE_CHUNK_CHARS, line.length);
    if (end < line.length && (line.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
    if (end === line.length) submitted?.();
    yield line.slice(off, end);
    off = end;
  }
}
export function acpErrorText(error: AcpError): string {
  const parts: string[] = [], seen = new Set<string>();
  const add = (v: unknown) => { const s = typeof v === "string" ? v.trim() : ""; if (s && !seen.has(s)) { seen.add(s); parts.push(s); } };
  const data = error.data;
  if (typeof data === "string") add(data);
  else if (data && typeof data === "object" && !Array.isArray(data)) {
    const rec = data as Record<string, unknown>;
    for (const k of DATA_KEYS) {
      const v = rec[k];
      if (typeof v === "string") add(v);
      else if (k === "error" && v && typeof v === "object" && !Array.isArray(v)) {
        const err = v as Record<string, unknown>;
        if (typeof err.status === "string" && typeof err.code === "number")
          add(`${err.status} (code ${err.code}): ${typeof err.message === "string" && err.message.trim() ? err.message.trim() : err.status}`);
        else add(err.message);
        if (Array.isArray(err.details)) try { add(JSON.stringify({ error: err })); } catch {}
      }
    }
  }
  const detail = error.detail.trim();
  if (detail && (!parts.length || !GENERIC_ACP_RE.test(detail)) && !seen.has(detail)) parts.unshift(detail);
  return parts.join("\n");
}
export const isNoBrowserError = (e: unknown) => e instanceof AcpError && e.code === -32603 && e.detail.startsWith("No browser is available here");
export function verificationChallenge(error: unknown): AccountVerificationRequired | undefined {
  if (error instanceof AccountVerificationRequired) return error;
  if (!(error instanceof AcpError)) return;
  const text = acpErrorText(error);
  if (!text || isDiskFullText(text) || isMcpInitFailure(error) || isLicenseDeniedText(text)) return;
  const ver = verificationUrl(text);
  if (ver) return new AccountVerificationRequired(ver.url);
}
export const isSignInRequired = (e: unknown) =>
  e instanceof SignInRequired || isNoBrowserError(e) ||
  e instanceof AcpError && e.method !== "logout" && !verificationChallenge(e) && (e.code === -32000 || AUTH_GRANT_RE.test(acpErrorText(e)));
export const isDiskFullError = (e: unknown) =>
  e instanceof DiskFullError
  || (e instanceof ProcessExited ? !!classifyProcessExit(e.code, e.stderr)
    : e instanceof AcpError ? isDiskFullText(acpErrorText(e))
    : isDiskFullText(e instanceof Error ? e.message : ""));
const UNEXPECTED_EXIT_RE = /exited unexpectedly/i;
export function isCrashLogCandidate(e: unknown) {
  return !isDiskFullError(e) && (
    e instanceof ProcessExited && e.code !== 0
    || e instanceof AcpError && e.code === -32603 && UNEXPECTED_EXIT_RE.test(acpErrorText(e))
  );
}
export const isMcpInitFailure = (e: unknown) =>
  e instanceof AcpError && e.code === -32603 && /\bMCP\s+\S[^\r\n]*\s+initialize failed\b/i.test(acpErrorText(e));
export const isMissingSessionError = (e: unknown) =>
  !isDiskFullError(e) && !isMcpInitFailure(e) &&
  e instanceof AcpError && (e.code === -32002 || e.code === -32603 && /^Failed to read session\b/.test(e.detail));
export const isResumeConnectionLoss = (error: unknown, reason: unknown) => error !== undefined && error === reason && !(error instanceof SetupTimeoutError);
const BLOCKED_RE = /waiting for a permission or question answer|send session\/cancel/i;
export function isPromptBlockedError(error: unknown) {
  if (!(error instanceof AcpError)) return BLOCKED_RE.test(error instanceof Error ? error.message : String(error));
  if (BLOCKED_RE.test(error.detail)) return true;
  try { return BLOCKED_RE.test(typeof error.data === "string" ? error.data : JSON.stringify(error.data) ?? ""); }
  catch { return false; }
}
export function signInDetail(error: unknown) {
  if (error instanceof SignInRequired) return error.detail;
  if (error instanceof AcpError) return safeAuthReason(acpErrorText(error));
  return "";
}
export function authFailure(error: unknown) {
  const verification = verificationChallenge(error);
  if (verification) return verification;
  if (isSignInRequired(error)) return error instanceof SignInRequired ? error : new SignInRequired(error instanceof AcpError ? acpErrorText(error) : undefined);
  if (!(error instanceof AcpError)) return error;
  if (error.code === -32602) return new AgyError(copy.error.credentialsRejected);
  const detail = safeAuthReason(acpErrorText(error));
  return new AgyError(detail ? `${copy.error.authFailed} ${detail}` : copy.error.authFailed);
}
type AcpPhase = "idle" | "spawning" | "binding_credential" | "initializing" | "connected" | "exiting_grace" | "closing" | "closed";
type Request = { resolve(result: Json): void; reject(error: unknown): void; acknowledge(): void };

export function createAcp(
  update: (params: Json) => void,
  disconnected: (reason?: Error) => void,
  requestChanged?: (sessionId: string, closed: boolean) => void,
) {
  const life = new AbortController(), requests = new Map<number, Request>();
  const permitted = new Map<string, AbortSignal>(), holds = new Map<string, () => Promise<boolean>>(), open = new Map<string, number>();
  let id = 0, launch: Promise<Child> | undefined, child: Child | undefined, phase: AcpPhase = "idle";
  const isClosing = () => phase === "closing" || phase === "closed";
  const isStopping = () => phase === "exiting_grace" || isClosing();
  let ended = false, watchFailed = false, exitedPromise: Promise<void> | undefined;
  let exiting: Promise<Error> | undefined, exitFallback: Error | undefined, releaseGrace: (() => void) | undefined;
  let closing: Promise<void> | undefined, writeQueue = Promise.resolve(), partial: string[] = [], stray = 0;
  let stderrLines: string[] = [], stderrChars = 0, stderrPending = "", stderrOverflow = false, stderrOverflowTail = "", preAbortStderr = "";
  const stderrRedactor = createLineRedactor();
  function pushStderrLine(line: string) {
    if (!line) return;
    if (!preAbortStderr && /^SIGABRT: abort\b/.test(line) && stderrLines.length) preAbortStderr = stderrLines.join("\n");
    const stored = line.length > MAX_STDERR_CHARS ? OMITTED_STDERR_LINE : line;
    stderrLines.push(stored);
    stderrChars += stored.length;
    while (stderrLines.length > MAX_STDERR_LINES || stderrChars + Math.max(0, stderrLines.length - 1) > MAX_STDERR_CHARS) {
      const dropped = stderrLines.shift();
      if (dropped === undefined) break;
      stderrChars -= dropped.length;
    }
  }
  function commitPendingStderr() {
    if (stderrOverflow) {
      const tail = stderrOverflowTail;
      stderrPending = ""; stderrOverflow = false; stderrOverflowTail = "";
      stderrRedactor.observeOmitted(tail);
      pushStderrLine(OMITTED_STDERR_LINE);
      return;
    }
    if (!stderrPending) return;
    const line = stderrRedactor.redactLine(stderrPending);
    stderrPending = "";
    pushStderrLine(line);
  }
  function resetStderr() { stderrLines = []; stderrChars = 0; stderrPending = ""; stderrOverflow = false; stderrOverflowTail = ""; preAbortStderr = ""; stderrRedactor.reset(); }
  function drainStderrTail() {
    commitPendingStderr();
    const tail = stderrLines.join("\n");
    const diag = preAbortStderr ? `${preAbortStderr}\nSIGABRT: abort` : tail;
    resetStderr();
    return { tail, diag };
  }
  function appendStderrPiece(piece: string) {
    if (!piece) return;
    if (stderrOverflow) {
      stderrOverflowTail = piece.length >= 96 ? piece.slice(-96) : stderrOverflowTail.slice(-(96 - piece.length)) + piece;
      return;
    }
    if (stderrPending.length + piece.length > MAX_STDERR_LINE_CHARS) {
      stderrOverflowTail = piece.length >= 96 ? piece.slice(-96) : stderrPending.slice(-(96 - piece.length)) + piece;
      stderrPending = "";
      stderrOverflow = true;
    } else stderrPending += piece;
  }
  function stderr(chunk: string) {
    if (!chunk || phase === "closed") return;
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk.charCodeAt(i);
      if (ch === 10 || ch === 13) {
        if (i > start) appendStderrPiece(chunk.slice(start, i));
        commitPendingStderr();
        start = i + 1;
      }
    }
    if (start < chunk.length) appendStderrPiece(chunk.slice(start));
  }
  function trackExit(proc: Child) {
    if (exitedPromise) return exitedPromise;
    exitedPromise = proc.exited.then(() => { ended = true; }, () => { watchFailed = true; });
    return exitedPromise;
  }

  function settle(reason: Error) {
    if (!life.signal.aborted) life.abort(reason);
    for (const r of requests.values()) r.reject(reason);
    requests.clear(); permitted.clear(); holds.clear(); open.clear(); partial.length = 0; stray = 0;
  }
  function finish(reason: Error) {
    if (phase === "closed") return;
    phase = "closed"; child = undefined; resetStderr();
    disconnected(reason);
  }
  function close(reason?: Error): Promise<void> {
    if (phase === "closed") return Promise.resolve();
    if (closing) return closing;
    phase = "closing";
    const failure = life.signal.reason ?? reason ?? exitFallback ?? disconnectedError();
    settle(failure);
    releaseGrace?.();
    closing = Promise.resolve().then(async () => {
      const proc = child ?? await launch?.catch(() => undefined);
      if (proc && !ended) {
        const waitExit = trackExit(proc);
        try { await proc.kill(); } catch (err) { if (!ended) throw err; }
        if (!ended && !watchFailed) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const timedOut = await Promise.race([
            waitExit.then(() => false),
            new Promise<true>(resolve => { timer = setTimeout(() => resolve(true), CLOSE_EXIT_TIMEOUT_MS); }),
          ]);
          clearTimeout(timer);
          if (timedOut) watchFailed = true;
        }
      }
      finish(failure);
    }).finally(() => { closing = undefined; });
    return closing;
  }
  const closeQuietly = (ctx: string, reason?: Error) => { void close(reason).catch(() => console.warn(`Antigravity could not close ${ctx}.`)); };
  function awaitExit(error: Error) {
    if (!exiting) {
      if (phase !== "closing" && phase !== "closed") phase = "exiting_grace";
      exitFallback = error;
      exiting = new Promise<Error>(resolve => {
        const done = () => { clearTimeout(timer); releaseGrace = undefined; resolve(life.signal.reason ?? error); };
        const fail = () => { closeQuietly("after a connection failure", error); done(); };
        const timer = setTimeout(fail, EXIT_GRACE_MS);
        releaseGrace = done;
        if (!child || ended || watchFailed) fail();
      });
    }
    return exiting;
  }
  function write(frame: () => Json | undefined, signal?: AbortSignal, submitted?: () => void) {
    const task = writeQueue.then(async () => {
      if (exiting) throw await exiting;
      life.signal.throwIfAborted();
      signal?.throwIfAborted();
      if (!child) throw disconnectedError();
      const proc = child, combined = signal ? AbortSignal.any([signal, life.signal]) : life.signal;
      try {
        const msg = frame();
        if (msg === undefined) return;
        const line = JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n";
        if (proc.writeStream) await withSignal(proc.writeStream(frameChunks(line, combined, submitted)), combined);
        else if (line.length <= WRITE_CHUNK_CHARS) {
          combined.throwIfAborted();
          submitted?.();
          await withSignal(proc.write(line), combined);
        } else for await (const chunk of frameChunks(line, combined, submitted)) await withSignal(proc.write(chunk), combined);
      } catch (err) {
        if (life.signal.aborted) throw life.signal.reason;
        if (signal?.aborted) { closeQuietly("after an aborted write"); throw err; }
        throw await awaitExit(err instanceof Error ? err : disconnectedError());
      }
    });
    writeQueue = task.catch(() => undefined);
    return task;
  }
  function dispatch(frame: Json) {
    const { method, id: frameId, params = {} } = frame;
    if (typeof method === "string") {
      if (frameId == null) { if (method === "session/update") update(params ?? {}); return; }
      if (method !== "session/request_permission") {
        void write(() => ({ id: frameId, error: { code: -32601, message: "Unsupported client method" } }))
          .catch(() => closeQuietly("after unsupported method reply"));
        return;
      }
      const sid = params?.sessionId, current = permitted.get(sid), hold = !current ? holds.get(sid) : undefined;
      open.set(sid, (open.get(sid) ?? 0) + 1);
      requestChanged?.(sid, false);
      const answer = async () => {
        const turn = hold ? await hold() ? permitted.get(sid) : undefined : current;
        return write(() => ({ id: frameId, result: { outcome: turn && permitted.get(sid) === turn ? allow(params, turn) : { outcome: "cancelled" } } }));
      };
      void answer().finally(() => {
        const count = open.get(sid);
        if (!count) return;
        if (count === 1) open.delete(sid); else open.set(sid, count - 1);
        requestChanged?.(sid, true);
      }).catch(() => closeQuietly("after a permission reply failed"));
      return;
    }
    const req = requests.get(frameId);
    if (!req) return;
    requests.delete(frameId);
    if (!frame.error && (!frame.result || typeof frame.result !== "object")) return req.reject(new Error("Antigravity returned an invalid response."));
    try { req.acknowledge(); } catch (err) { return req.reject(err); }
    if (frame.error) req.reject(frame.error); else req.resolve(frame.result);
  }
  function stdout(chunk: string) {
    if (life.signal.aborted || isStopping()) return;
    let start = 0;
    for (let nl = chunk.indexOf("\n"); nl >= 0; nl = chunk.indexOf("\n", start)) {
      let line: string;
      if (partial.length === 0) {
        line = chunk.slice(start, nl);
      } else {
        partial.push(chunk.slice(start, nl));
        line = partial.join("");
        partial.length = 0;
      }
      start = nl + 1;
      if (!line || line.charCodeAt(0) !== 123 && !line.trim()) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(line); } catch { parsed = undefined; }
      const msg = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Json : undefined;
      if (!msg || typeof msg.method !== "string" && !("id" in msg)) {
        console.warn("Antigravity skipped a non-ACP stdout line.");
        if (++stray > MAX_STRAY_LINES) { void awaitExit(new Error("Antigravity sent an invalid ACP message.")); return; }
        continue;
      }
      stray = 0;
      dispatch(msg);
      if (life.signal.aborted || isStopping()) return;
    }
    if (start < chunk.length) partial.push(chunk.slice(start));
  }
  async function call(method: string, params: Json, signal?: AbortSignal, onWritten?: () => void, beforeWrite?: () => Error | undefined) {
    life.signal.throwIfAborted();
    signal?.throwIfAborted();
    if (exiting) throw await withSignal(exiting, signal);
    const frameId = ++id, checkpoint = Boolean(onWritten);
    let began = false, submitted = false, req!: Request;
    const acknowledge = () => { if (!submitted) return; const cb = onWritten; onWritten = undefined; cb?.(); };
    const response = new Promise<Json>((resolve, reject) => { req = { resolve, reject, acknowledge }; });
    const cancel = () => { requests.delete(frameId); req.reject(signal?.reason); };
    requests.set(frameId, req);
    signal?.addEventListener("abort", cancel, { once: true });
    const written = write(() => {
      const declined = beforeWrite?.();
      if (declined) { requests.delete(frameId); req.reject(declined); return; }
      began = true;
      return { id: frameId, method, params };
    }, signal, () => { submitted = true; }).then(acknowledge);
    void written.catch(err => {
      requests.get(frameId)?.reject(err);
      if (!signal?.aborted || began) closeQuietly("after write failure");
    });
    try {
      const res = await response;
      if (checkpoint && began) await written;
      return res;
    } catch (err) {
      if (checkpoint && began) await written.catch(() => undefined);
      const remote = err as Json | undefined;
      if (!(err instanceof Error) && typeof remote?.code === "number")
        throw new AcpError(remote.code, method, typeof remote.message === "string" ? remote.message : "", remote.data);
      throw err;
    } finally {
      requests.delete(frameId);
      signal?.removeEventListener("abort", cancel);
    }
  }
  async function start(
    spawn: Spawn, cwd: string, { args, env }: { args: readonly string[]; env: Record<string, string | null> },
    agent?: AgentIdentity, makeRoom?: Readonly<{ signal: AbortSignal }>,
  ) {
    life.signal.throwIfAborted();
    if (phase !== "idle") throw disconnectedError();
    phase = "spawning";
    launch = spawn("agy", {
      args, env, cwd,
      ...(agent && { agentCredential: true, secrets: ["agent-env"] as const, envAgent: agent.pubkey }),
      ...(makeRoom && { makeRoom }),
      onStdout: stdout, onStderr: stderr,
    });
    try { child = await launch; }
    catch (err) {
      const reason = err instanceof Error ? err : disconnectedError();
      settle(reason);
      if (!isClosing()) finish(reason);
      throw err;
    }
    trackExit(child);
    void child.exited.then(code => {
      ended = true;
      const unexpected = !isClosing();
      const { tail, diag } = unexpected ? drainStderrTail() : { tail: "", diag: "" };
      const reason = life.signal.reason ?? new ProcessExited(code, diag || undefined);
      settle(reason); releaseGrace?.();
      if (unexpected) {
        console.warn("[antigravity] agy exited unexpectedly", { code, ...(tail && { stderr: tail }) });
      }
      resetStderr();
      if (!isClosing()) finish(reason);
    }, () => { watchFailed = true; closeQuietly("after exit watch failure"); });
    life.signal.throwIfAborted();
    if (agent) {
      phase = "binding_credential";
      if (typeof child.actAs !== "function") {
        const reason = new AgyError(copy.error.credentialBindFailed);
        await close(reason).catch(() => console.warn("Antigravity could not close after missing actAs."));
        throw reason;
      }
      try {
        await withSignal(child.actAs(agent), life.signal);
      } catch (err) {
        const reason = err instanceof Error ? err : disconnectedError();
        await close(reason).catch(() => console.warn("Antigravity could not close after actAs failure."));
        throw err;
      }
      life.signal.throwIfAborted();
    }
    phase = "initializing";
    const hello = await call("initialize", {
      protocolVersion: 2, clientInfo: { name: "buzz", version: "1" },
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, session: { notices: {}, compaction: {} } },
    });
    if (phase === "initializing" && !life.signal.aborted) phase = "connected";
    return hello;
  }
  return {
    start, close, call,
    get connected() { return !isStopping() && !life.signal.aborted; },
    get gone() { return life.signal; },
    get childExited() { return ended; },
    get pendingExit() { return ended ? undefined : exitedPromise; },
    hasOpenAgentRequests: (sid: string) => open.has(sid),
    allowWhile(sid: string, signal: AbortSignal) { permitted.set(sid, signal); return () => { if (permitted.get(sid) === signal) permitted.delete(sid); }; },
    disallow(sid: string) { permitted.delete(sid); holds.delete(sid); },
    holdPermissions(sid: string, hold?: () => Promise<boolean>) { if (hold) holds.set(sid, hold); else holds.delete(sid); },
    notify: (method: string, params: Json) => write(() => ({ method, params })),
  };
}
export type Acp = ReturnType<typeof createAcp>;
