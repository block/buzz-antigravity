import { AcpError, AgyError, acpErrorText, createAcp, isDiskFullError, isMcpInitFailure, isNoBrowserError, isSignInRequired, ProcessExited, SetupTimeoutError, verificationChallenge, type Acp, type Spawn } from "./acp";
import { AGENT_PLATFORM, GOOGLE_ACCOUNT, GOOGLE_ACCOUNT_MIN_VERSION, acpVersion, agyArgs, agyEnv, authIssue, compareSemver, DEFAULT_AUTH, GEMINI_API_KEY, helperProfileDir, normalizeAuth, parseProfile,
  profileSettings, resolveAcpAuthMethod, SIGN_IN_METHODS, sortModels, STORAGE_KEYS as keys, usesBrowser, withSignal } from "./config";
import { copy } from "./copy";
import type { AccountChange, AccountOperation, AccountSnapshot, Auth, Choice, Json, ModelChoice, Offered, Store } from "./host";
import { classifyProcessExit, DataFolders, dataFolderPath, isCrashLogKeyringNetworkError, isDiskFullText, isLicenseDeniedText, isPermissionDeniedError, isWrongArchError, ownedProbeFiles, profileRequest, providerFailureMessage, shouldReleaseFolder, upgradeDiskFull, withDataFolder, type DataFolder, type HeldFolder, type LaunchPlan } from "./state";
export type { AccountChange, AccountOperation, AccountSnapshot } from "./host";

export class AuthOfflineError extends AgyError { constructor() { super(copy.error.authOffline); } }
export type SignOutConfirmResult = "signed-out" | "signed-in" | "offline" | "inconclusive";
export async function upgradeAuthOffline(
  setupFolder: ((input: string) => Promise<string | null>) | undefined,
  folder: DataFolder | undefined,
  err: unknown,
  signal?: AbortSignal,
  helper = false,
) {
  if (!setupFolder || !isSignInRequired(err) || signal?.aborted) return err;
  const target = (helper ? "helper/" : "") + dataFolderPath(folder ?? { kind: "shared" });
  const timeout = AbortSignal.timeout(2000);
  const log = await withSignal(setupFolder(`crash-log\n${target}\n`).catch(() => null), signal ? AbortSignal.any([signal, timeout]) : timeout).catch(() => null);
  return isCrashLogKeyringNetworkError(log) ? new AuthOfflineError() : err;
}

type AccountHost = {
  spawn: Spawn; setupFolder?(input: string): Promise<string | null>; profile?(settings: string): Promise<string | null>;
  shellKey?(): Promise<string | null>; initialized?(version: unknown): void;
};
type FlowKind = "sign-in" | "sign-out" | "refresh";
type FlowPhase = "starting" | "initialized" | "logging-out" | "logout-failed" | "logged-out" | "authenticated";
type Flow = {
  kind: FlowKind; stop: AbortController; signal: AbortSignal; auth: Auth;
  phase: FlowPhase; startGeneration: number; verificationAtStart: number; retiredLogout: boolean; hint?: string; timer?: ReturnType<typeof setTimeout>;
};
export const SESSION_CLOSE_TIMEOUT_MS = 10000;
const MODELS_STALE_MS = 30 * 60_000;
const SETUP_INACTIVITY_MS = 90_000, SETUP_MAX_MS = 10 * 60_000;
const BG_REFRESH_BACKOFF_MS = 60_000, CONFIRM_PROBE_TIMEOUT_MS = 30_000;
const SHELL_KEY_TTL_MS = 5 * 60_000;
const empty: Offered = Object.freeze({ models: [] });
const trim = (v: unknown) => typeof v === "string" ? v.trim() : "";
const same = (a: Auth, b: Auth) => a.method === b.method && a.project === b.project && a.location === b.location;
const sameChoices = (a?: readonly Choice[], b?: readonly Choice[]) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i]!.id !== b[i]!.id || a[i]!.label !== b[i]!.label) return false;
  return true;
};
const sameOffered = (a: Offered, b: Offered) => {
  if (a === b) return true;
  if (a.defaultModel !== b.defaultModel || a.models.length !== b.models.length) return false;
  for (let i = 0; i < a.models.length; i++) {
    const x = a.models[i]!, y = b.models[i]!;
    if (x.id !== y.id || x.label !== y.label || !sameChoices(x.efforts, y.efforts)) return false;
  }
  return true;
};
const localError = (e: unknown): e is AgyError => e instanceof AgyError && !(e instanceof AcpError || e instanceof ProcessExited);
export const turnAdmission = ({ signedIn, operation }: { signedIn: boolean; operation: AccountOperation }) =>
  operation === "idle" ? signedIn ? "admit" : "signed-out" : "changing";
function browserLogoutPlan(kind: FlowKind, method: string, hello?: Json) {
  if (kind !== "sign-in" || !usesBrowser(method)) return { action: "none" as const };
  return hello?.agentCapabilities?.auth?.logout
    ? { action: "logout" as const }
    : { action: "unsupported" as const, error: copy.signIn.logoutUnsupported };
}
function classifyLogoutError(wroteLogout: boolean, err: unknown) {
  return wroteLogout && !(err instanceof AcpError) ? "uncertain" as const : "rejected" as const;
}
const parseAuth = (value: Json | null | undefined) => {
  const method = trim(value?.method);
  if (SIGN_IN_METHODS.some(m => m === method)) return normalizeAuth({ method, project: trim(value?.project), location: trim(value?.location) });
};
const valid = (list: unknown): list is readonly ModelChoice[] =>
  Array.isArray(list) && list.every(item => typeof item?.id === "string" && typeof item.label === "string");
const choice = ({ id, label }: Choice) => ({ id, label });
export function choices(rows: Json[] = []): Choice[] {
  return rows.flatMap(g => (g.options ?? [g]).flatMap((r: Json) => typeof r.value === "string" ? [{ id: r.value, label: r.name ?? r.value }] : []));
}
export async function setupCall(
  rpc: Acp,
  method: string,
  params: Json,
  signal?: AbortSignal,
  beforeWrite?: () => Error | undefined,
  registerActivity?: (reset: () => void) => () => void,
) {
  const timeout = new AbortController();
  let inactivity: ReturnType<typeof setTimeout> | undefined;
  let maxTimer: ReturnType<typeof setTimeout> | undefined;
  const armInactivity = () => {
    clearTimeout(inactivity);
    inactivity = setTimeout(() => timeout.abort(new SetupTimeoutError()), SETUP_INACTIVITY_MS);
  };
  armInactivity();
  const unregister = registerActivity ? (maxTimer = setTimeout(() => timeout.abort(new SetupTimeoutError()), SETUP_MAX_MS), registerActivity(armInactivity)) : undefined;
  try { return await rpc.call(method, params, signal ? AbortSignal.any([timeout.signal, signal]) : timeout.signal, undefined, beforeWrite); }
  finally { clearTimeout(inactivity); clearTimeout(maxTimer); unregister?.(); }
}

const configs = (msg: Json): Json[] => Array.isArray(msg.configOptions) ? msg.configOptions : [];
const modelConfig = (opts: Json[]) => opts.find(o => o.category === "model");
const effortConfig = (opts: Json[]) => choices(opts.find(o => o.category === "thought_level")?.options);
const withEfforts = (m: Choice, efforts?: readonly Choice[]): ModelChoice => efforts?.length ? { ...m, efforts } : m;
const catalog = (models: readonly ModelChoice[], preferred: unknown): Offered => {
  const sorted = sortModels(models);
  return { models: sorted, defaultModel: sorted.find(m => m.id === preferred)?.id };
};

const ELIGIBILITY_RE = /Eligibility check failed:\s*([^\r\n]+)/i;
const acpErrors: readonly [RegExp, "subscription" | "notApproved" | "enterpriseLocation" | "enterpriseLicense"][] = [
  [/SUBSCRIPTION_REQUIRED/, "subscription"],
  [/access_denied|denied access|cancelled/i, "notApproved"],
  [/Gemini Enterprise licensing endpoints require a multi-region location/i, "enterpriseLocation"],
  [/no Gemini Enterprise license found/i, "enterpriseLicense"],
];
const SIGN_OUT_PASSTHROUGH = new Set<string>([
  copy.signIn.logoutUnsupported,
  copy.signIn.timeout.signOut,
  copy.error.googleAuthOutdated,
  copy.error.googleAuthUnsupported,
  copy.error.enterpriseAuthUnsupported,
]);
function failureFor(error: unknown, { kind, auth }: Pick<Flow, "kind" | "auth">) {
  const { failure, signOutFailed, refreshSignIn, refreshFailed } = copy.signIn;
  const fail = (message: string, url?: string, verification?: true) => ({ message, url, verification });
  if (kind === "sign-out") return fail(localError(error) && SIGN_OUT_PASSTHROUGH.has(error.message) ? error.message : signOutFailed);
  const exitFailure = error instanceof ProcessExited ? classifyProcessExit(error.code, error.stderr) : undefined;
  const wrongArch = !exitFailure && isWrongArchError(error);
  const permDenied = !exitFailure && !wrongArch && isPermissionDeniedError(error);
  const mcpInit = isMcpInitFailure(error);
  const acpText = error instanceof AcpError ? acpErrorText(error) : "";
  const eligibility = acpText ? ELIGIBILITY_RE.exec(acpText)?.[1]?.trim() : undefined;
  const licenseDenied = !exitFailure && !mcpInit && !eligibility && !!acpText && isLicenseDeniedText(acpText);
  const diskFull = !exitFailure && !mcpInit && !licenseDenied && (isDiskFullError(error) || !!acpText && isDiskFullText(acpText));
  const verification = !exitFailure && !diskFull ? verificationChallenge(error) : undefined;
  if (kind === "refresh") {
    if (verification) return fail(failure.verification, verification.url, true);
    return fail(isSignInRequired(error) ? refreshSignIn
      : mcpInit ? copy.error.mcpServerInitFailed
      : exitFailure ? exitFailure.message
      : wrongArch ? copy.error.wrongArchitecture
      : permDenied ? copy.error.permissionDenied
      : eligibility ? copy.error.eligibilityFailed(providerFailureMessage(eligibility))
      : licenseDenied ? failure.licenseDenied
      : diskFull ? copy.error.diskFull
      : localError(error) ? error.message : refreshFailed);
  }
  const browser = usesBrowser(auth.method);
  if (verification) return fail(failure.verification, verification.url, true);
  if (localError(error)) return fail(error.message);
  if (exitFailure) return fail(exitFailure.message);
  if (wrongArch) return fail(copy.error.wrongArchitecture);
  if (permDenied) return fail(copy.error.permissionDenied);
  if (error instanceof ProcessExited) return fail(failure.exited(error.code));
  if (error instanceof AcpError) {
    if (mcpInit) return fail(copy.error.mcpServerInitFailed);
    if (eligibility) return fail(copy.error.eligibilityFailed(providerFailureMessage(eligibility)));
    if (licenseDenied) return fail(failure.licenseDenied);
    if (diskFull) return fail(copy.error.diskFull);
    const text = acpText;
    const matched = acpErrors.find(([re]) => re.test(text))?.[1];
    if (matched) return fail(failure[matched]);
    if (error.method === "session/new" && error.code === -32603) return fail(failure.noSession);
    if (browser && error.method === "authenticate" && isNoBrowserError(error)) return fail(failure.noBrowser);
    if (!browser && error.code === -32602) return fail(failure.credentialsRejected);
    const detail = error.code !== -32000 ? providerFailureMessage(text) : "";
    if (detail && !/^(?:internal error|unknown error|authentication failed)$/i.test(detail))
      return fail(`${browser ? failure.browser : failure.credentials} ${detail}`);
  }
  return fail(browser ? failure.browser : failure.credentials);
}

function createAccount(host: AccountHost, store: Store, dataFolders = false) {
  const folders = dataFolders && host.setupFolder ? new DataFolders(input => host.setupFolder!(input), store) : undefined;
  const listeners = new Set<() => void>(), recoveryListeners = new Set<() => void>(), efforts = new Map<string, readonly Choice[]>(), inFlight = new Set<Promise<void>>();
  const unconfirmedExits = new Map<string, Set<symbol>>(), activeClients = new Map<string, Set<Acp>>();
  const folderKey = (plan?: LaunchPlan, helper = false) => plan ? dataFolderPath(plan.folder) : helper ? "helper" : "antigravity-acp";
  const hasUnconfirmedExit = (path: string) => (unconfirmedExits.get(path)?.size ?? 0) > 0;
  const dropReservation = (path: string, token: symbol) => {
    const set = unconfirmedExits.get(path);
    if (!set) return;
    set.delete(token);
    if (!set.size) unconfirmedExits.delete(path);
  };
  const reserveExit = (path: string, client: Pick<Acp, "childExited" | "pendingExit">, onConfirmed?: () => void, surviveDispose = false) => {
    if (client.childExited || !client.pendingExit) {
      onConfirmed?.();
      return false;
    }
    const token = Symbol();
    const set = unconfirmedExits.get(path) ?? new Set<symbol>();
    set.add(token);
    unconfirmedExits.set(path, set);
    void client.pendingExit.then(() => {
      if (!client.childExited) return;
      dropReservation(path, token);
      if (!disposed || surviveDispose) onConfirmed?.();
    });
    return true;
  };
  type ShellKeyRead = { readonly promise: Promise<string | null>; readonly waiters: Set<symbol> };
  type BgRefreshState = { kind: "idle"; nextRetryAt: number } | { kind: "running"; controller: AbortController; done: Promise<void> };
  type ConfirmProbeState = { kind: "idle" } | { kind: "probing"; generation: number; controller: AbortController; waiters: number; promise: Promise<SignOutConfirmResult> };
  let flow: Flow | undefined, fsOp: Promise<void> = Promise.resolve(), keyRead: ShellKeyRead | undefined, disposed = false, changes = 0, change: AccountChange = "credentials";
  let bgRefresh: BgRefreshState = { kind: "idle", nextRetryAt: 0 };
  let confirmProbe: ConfirmProbeState = { kind: "idle" };
  let verificationSeq = 0, pendingVerification: { readonly seq: number; readonly url?: string } | undefined;
  let cachedShellKey: { value: string; expiresAt: number } | undefined, shellKeyEpoch = 0;
  let renewals = 0, handoffSeq = 0, ackedHandoffSeq = 0;
  const clearShellKeyCache = () => { cachedShellKey = undefined; shellKeyEpoch++; };
  const notifyRecovery = () => { for (const fn of [...recoveryListeners]) fn(); };
  const drainOrphanHandoff = (seqAtSignIn: number) => {
    let p = Promise.resolve();
    for (let i = 0; i < 5; i++) p = p.then(() => undefined);
    void p.then(() => {
      if (!disposed && verified && !recoveryListeners.size && ackedHandoffSeq < seqAtSignIn) {
        ackedHandoffSeq = Math.min(seqAtSignIn, handoffSeq);
      }
    });
  };
  const read = (key: string): Json | undefined => { try { return JSON.parse(store.get(key) ?? "null") ?? undefined; } catch { return; } };
  const save = (key: string, value?: unknown) => {
    try { if (value === undefined) store.remove(key); else store.set(key, JSON.stringify(value)); }
    catch { console.warn(value === undefined ? "Antigravity could not clear its sign-in state." : "Antigravity could not save its sign-in state."); }
  };
  const recordEfforts = (models: readonly ModelChoice[]) => { for (const m of models) if (m.efforts?.length) efforts.set(m.id, m.efforts); else efforts.delete(m.id); };
  const persistEfforts = (auth: Auth) => save(keys.efforts, efforts.size ? { auth, efforts: Object.fromEntries(efforts) } : undefined);

  const current = parseAuth(read(keys.auth)) ?? DEFAULT_AUTH, saved = parseAuth(read(keys.signedIn));
  let verified = !!saved && same(saved, current);
  const scoped = (key: string) => { const v = read(key), owner = parseAuth(v?.auth); return owner && same(owner, current) ? v : undefined; };
  const storedEfforts = scoped(keys.efforts)?.efforts;
  if (storedEfforts && typeof storedEfforts === "object" && !Array.isArray(storedEfforts)) {
    for (const [m, rows] of Object.entries(storedEfforts)) if (valid(rows) && rows.length) efforts.set(m, rows.map(choice));
  }
  const cached = scoped(keys.models);
  let modelsRefreshedAt = typeof cached?.refreshedAt === "number" && Number.isFinite(cached.refreshedAt) ? cached.refreshedAt : 0;
  let modelsVersion: string | undefined = typeof cached?.version === "string" && cached.version.trim() ? cached.version.trim() : undefined;
  const saveModels = (auth: Auth, offered: Offered) => save(keys.models, {
    auth, ...offered,
    ...(modelsRefreshedAt > 0 && { refreshedAt: modelsRefreshedAt }),
    ...(modelsVersion && { version: modelsVersion }),
  });
  const initialOffered = valid(cached?.models) && cached.models.length
    ? catalog(cached.models.map((m: ModelChoice) => withEfforts(choice(m), valid(m.efforts) ? m.efforts : undefined)), cached.defaultModel) : empty;
  recordEfforts(initialOffered.models);
  let state: AccountSnapshot = { auth: current, phase: verified ? "signed-in" : "signed-out", verified, offered: initialOffered };

  const commit = (update: Partial<AccountSnapshot>) => {
    if (disposed) return;
    const next: AccountSnapshot = { ...state, ...update, verified, hint: flow?.hint };
    if (next.phase !== "failed") { next.error = undefined; next.errorUrl = undefined; }
    else if ("error" in update && !("errorUrl" in update)) next.errorUrl = undefined;
    next.verification = verified && (next.phase === "signed-in" || next.phase === "failed") && pendingVerification
      ? (pendingVerification.url ? { url: pendingVerification.url } : {}) : undefined;
    state = next;
    for (const fn of listeners) fn();
  };
  const bump = (kind: AccountChange) => { changes++; change = kind; };
  const retireAfterLogout = (active: Flow, forceCommit = false) => {
    if (active.retiredLogout || !same(active.auth, state.auth)) return;
    active.retiredLogout = true;
    clearShellKeyCache();
    pendingVerification = undefined;
    verified = false;
    save(keys.signedIn);
    if (active.kind !== "sign-out" && changes === active.startGeneration) bump("credentials");
    if (forceCommit) commit(state.phase === "signed-in" ? { phase: "signed-out" } : {});
  };
  const reset = () => { pendingVerification = undefined; verified = false; modelsRefreshedAt = 0; modelsVersion = undefined; efforts.clear(); for (const k of [keys.signedIn, keys.models, keys.efforts]) save(k); };
  const stopBgRefresh = () => {
    if (bgRefresh.kind === "running") bgRefresh.controller.abort();
    bgRefresh = { kind: "idle", nextRetryAt: 0 };
  };
  const stopConfirmProbe = () => {
    if (confirmProbe.kind === "probing") confirmProbe.controller.abort();
    confirmProbe = { kind: "idle" };
  };
  const stop = (retireLogout = true) => {
    stopBgRefresh();
    stopConfirmProbe();
    const prev = flow;
    flow = undefined;
    if (retireLogout && prev?.phase === "logging-out") retireAfterLogout(prev, false);
    prev?.stop.abort();
  };
  const serialize = <T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const prev = fsOp;
    let done!: () => void;
    const gate = new Promise<void>(r => { done = r; });
    fsOp = prev.then(() => gate);
    const run = prev.then(async () => {
      try { signal?.throwIfAborted(); return await fn(); }
      finally { done(); }
    });
    return signal ? withSignal(run, signal) : run;
  };
  const runProfile = async (auth: Auth, plan?: LaunchPlan, helper = false) => {
    if (hasUnconfirmedExit(folderKey(plan, helper))) throw new AgyError(copy.error.profileFailed);
    const path = parseProfile(await host.profile?.(profileSettings(auth) + (helper ? "helper\n" : "") + profileRequest(plan)).catch(() => null));
    if (!path) throw new AgyError(copy.error.profileFailed);
    return path;
  };
  const profile = (auth: Auth, plan?: LaunchPlan, helper = false, signal?: AbortSignal) => serialize(() => runProfile(auth, plan, helper), signal);
  const callShellKey = async () => {
    try {
      const raw = await host.shellKey!();
      return typeof raw === "string" ? raw.trim() : raw;
    } catch { return null; }
  };
  const readShellKey = async (signal: AbortSignal) => {
    signal.throwIfAborted();
    if (!host.shellKey) return "";
    if (cachedShellKey && Date.now() < cachedShellKey.expiresAt) return cachedShellKey.value;
    const waiter = Symbol();
    let current = keyRead;
    if (!current) {
      const waiters = new Set<symbol>([waiter]), epoch = shellKeyEpoch;
      let entry!: ShellKeyRead;
      const promise = (async () => {
        try {
          const first = await callShellKey();
          const result = first !== null || disposed || !waiters.size ? first : await callShellKey();
          if (typeof result === "string" && result && !disposed && epoch === shellKeyEpoch) {
            cachedShellKey = { value: result, expiresAt: Date.now() + SHELL_KEY_TTL_MS };
          }
          return result;
        } finally {
          if (keyRead === entry) keyRead = undefined;
        }
      })();
      entry = { waiters, promise };
      keyRead = current = entry;
    } else {
      current.waiters.add(waiter);
    }
    const drop = () => { current.waiters.delete(waiter); };
    signal.addEventListener("abort", drop, { once: true });
    try {
      return await withSignal(current.promise, signal);
    } finally {
      signal.removeEventListener("abort", drop);
      drop();
    }
  };
  const launch = async (auth: Auth, signal: AbortSignal, options: { key?: boolean; extra?: string[]; plan?: LaunchPlan; helper?: boolean; serialized?: boolean } = {}) => {
    const issue = authIssue(auth);
    if (issue) throw new AgyError(issue);
    if (hasUnconfirmedExit(folderKey(options.plan, options.helper))) throw new AgyError(copy.error.profileFailed);
    const profTask = options.serialized ? withSignal(runProfile(auth, options.plan, options.helper), signal) : profile(auth, options.plan, options.helper, signal);
    let key: string | undefined, cfg: Awaited<typeof profTask>;
    if (auth.method === GEMINI_API_KEY && options.key !== false) {
      const [keyRes, profRes] = await Promise.allSettled([
        (async () => {
          const value = await readShellKey(signal);
          if (!value) throw new AgyError(value === null ? copy.error.apiKeyShellFailed : copy.error.apiKeyMissing);
          return value;
        })(),
        profTask,
      ]);
      if (keyRes.status === "rejected") throw keyRes.reason;
      if (profRes.status === "rejected") throw profRes.reason;
      key = keyRes.value; cfg = profRes.value;
    } else {
      cfg = await profTask;
    }
    const prof = options.helper ? { ...cfg, path: helperProfileDir(cfg.path) } : cfg;
    return { profile: prof.path, args: withDataFolder(agyArgs(prof.path, ...(options.extra ?? [])), options.plan?.folder), env: agyEnv(auth, prof, key) };
  };
  const bind = (held: HeldFolder, sessionId: string, signal?: AbortSignal) =>
    folders ? serialize(() => folders.bind(held, sessionId), signal) : Promise.resolve();
  const release = (held?: HeldFolder) =>
    folders && shouldReleaseFolder(held)
      ? serialize(() => folders.release(held)) : Promise.resolve();
  const hint = (active: Flow) => {
    clearTimeout(active.timer);
    if (active.hint !== undefined) { active.hint = undefined; if (flow === active) commit({}); }
    if (active.kind !== "sign-in" || active.phase === "authenticated") return;
    active.timer = setTimeout(() => {
      active.hint = active.phase === "starting" ? copy.signIn.hint.notStarted : usesBrowser(active.auth.method) ? undefined : copy.signIn.hint.noResponse;
      if (flow === active) commit({});
    }, active.phase === "starting" ? 90000 : 30000);
  };
  async function rpc<T>(
    active: Flow, use: (client: Acp, hello: Json) => Promise<T>, cwd = "~", key = true, serialized = false,
    onCleanup?: () => Promise<void> | void, onDeferCleanup?: () => void,
  ) {
    const client = createAcp(() => {}, () => {}), { signal, kind, auth } = active;
    const plan = folders?.account(kind, auth.method), helper = kind === "refresh" || kind === "sign-in" && !usesBrowser(auth.method);
    const path = folderKey(plan, helper);
    const held = plan && !serialized ? { folder: plan.folder, bound: new Set(plan.bound) } : undefined;
    const abort = () => { void client.close().catch(() => console.warn("Antigravity could not close setup connection.")); };
    signal.addEventListener("abort", abort, { once: true });
    let tracked = false;
    const addActive = () => {
      const set = activeClients.get(path) ?? new Set<Acp>();
      set.add(client);
      activeClients.set(path, set);
      tracked = true;
    };
    const dropActive = () => {
      if (!tracked) return;
      tracked = false;
      const set = activeClients.get(path);
      if (!set) return;
      set.delete(client);
      if (!set.size) activeClients.delete(path);
    };
    try {
      const existing = [...(activeClients.get(path) ?? [])];
      if (existing.length) await withSignal(Promise.all(existing.map(c => c.close().catch(() => undefined))), signal);
      if (hasUnconfirmedExit(path) || (activeClients.get(path)?.size ?? 0) > 0) throw new AgyError(copy.error.profileFailed);
      const cfg = await launch(auth, signal, { plan, helper, key, serialized });
      if (hasUnconfirmedExit(path) || (activeClients.get(path)?.size ?? 0) > 0) throw new AgyError(copy.error.profileFailed);
      addActive();
      const hello = await withSignal(client.start(host.spawn, cwd, cfg), signal);
      active.phase = "initialized";
      hint(active);
      host.initialized?.(hello.agentInfo?.version);
      return await use(client, hello);
    } catch (e) {
      const offline = kind !== "sign-out" ? await upgradeAuthOffline(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, signal, helper) : e;
      if (offline !== e) throw offline;
      throw await upgradeDiskFull(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, signal, helper);
    } finally {
      signal.removeEventListener("abort", abort);
      await client.close().catch(() => undefined);
      dropActive();
      if (!client.childExited && client.pendingExit) {
        onDeferCleanup?.();
        reserveExit(path, client, () => {
          if (held) void release(held);
          void onCleanup?.();
        }, shouldReleaseFolder(held));
      } else {
        if (held) await release(held);
        if (onCleanup) await onCleanup();
      }
    }
  }
  async function performLogout(active: Flow, client: Acp) {
    const { signal } = active;
    try {
      await setupCall(client, "logout", {}, signal, () => {
        if (signal.aborted || flow !== active) return signal.reason ?? new DOMException("Stopped", "AbortError");
        active.phase = "logging-out";
        return undefined;
      });
      active.phase = "logged-out";
      retireAfterLogout(active, active.kind !== "sign-out");
      signal.throwIfAborted();
    } catch (err) {
      const wrote = active.phase === "logging-out";
      if (wrote) active.phase = "logout-failed";
      if (classifyLogoutError(wrote, err) === "uncertain") retireAfterLogout(active, true);
      throw err;
    }
  }
  async function fetchModels(active: Flow, silent = false) {
    const cmd = host.setupFolder?.bind(host), folder = (await cmd?.("new\n").catch(() => null))?.replace(/\n$/, "");
    if (!cmd || !folder?.startsWith("/") || folder.includes("\n")) throw new AgyError(copy.error.setupFolderFailed);
    let sid: string | undefined, cleaned = false, delegated = false;
    const cleanup = async () => {
      if (cleaned) return;
      cleaned = true;
      const files = sid ? ownedProbeFiles(await cmd(`list\n${sid}\n`).catch(() => null), sid, folder) : [];
      await cmd(["remove", folder, ...(files.length && sid ? [sid, ...files] : []), ""].join("\n")).catch(() => null);
    };
    const { signal, auth } = active;
    try {
      return await rpc(active, async (client, hello) => {
        const resolved = resolveAcpAuthMethod(auth.method, hello);
        if (!resolved.ok) throw new AgyError(resolved.error);
        const logoutPlan = browserLogoutPlan(active.kind, auth.method, hello);
        if (logoutPlan.action === "unsupported") throw new AgyError(logoutPlan.error);
        if (logoutPlan.action === "logout") await performLogout(active, client);
        await client.call("authenticate", { methodId: resolved.methodId }, signal);
        active.phase = "authenticated";
        hint(active);
        signal.throwIfAborted();
        if (!silent) commit({ phase: "verifying" });
        const opened = await setupCall(client, "session/new", { cwd: folder, mcpServers: [] }, signal);
        sid = typeof opened.sessionId === "string" ? opened.sessionId : undefined;
        try {
          const opts = configs(opened), model = modelConfig(opts), preferred = model?.currentValue, list = choices(model?.options);
          if (!list.length) throw new AgyError(auth.method === AGENT_PLATFORM ? copy.signIn.noModelsAgentPlatform : copy.signIn.noModels);
          const map = new Map<string, readonly Choice[]>([[preferred, effortConfig(opts)]]);
          for (const o of list) {
            if (!sid || !model || map.has(o.id)) continue;
            const next = configs(await setupCall(client, "session/set_config_option", { sessionId: sid, configId: model.id, value: o.id }, signal));
            if (modelConfig(next)?.currentValue === o.id) map.set(o.id, effortConfig(next));
          }
          const rawVer = hello.agentInfo?.version;
          const version = acpVersion(rawVer) ?? (typeof rawVer === "string" && rawVer.trim() ? rawVer.trim() : undefined);
          return { offered: catalog(list.map(o => withEfforts(o, map.get(o.id))), preferred), version };
        } finally {
          if (sid && hello.agentCapabilities?.sessionCapabilities?.close) {
            await client.call("session/close", { sessionId: sid }, AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS)).catch(() => undefined);
          }
        }
      }, folder, true, false, cleanup, () => { delegated = true; });
    } finally {
      if (!delegated) await cleanup();
    }
  }
  async function execute(active: Flow, prior: readonly Promise<void>[]) {
    const { auth, signal, kind } = active;
    signal.throwIfAborted();
    if (kind === "sign-out") {
      commit({ phase: "signing-out", error: undefined });
      if (prior.length) await withSignal(Promise.all(prior), signal);
      return serialize(() => rpc(active, async (client, hello) => {
        if (auth.method === GOOGLE_ACCOUNT) {
          const ver = acpVersion(hello.agentInfo?.version);
          if (!ver || compareSemver(ver, GOOGLE_ACCOUNT_MIN_VERSION) < 0) throw new AgyError(copy.error.googleAuthOutdated);
        }
        if (!hello.agentCapabilities?.auth?.logout) throw new AgyError(copy.signIn.logoutUnsupported);
        await performLogout(active, client);
        reset();
        if (flow === active) { active.hint = undefined; flow = undefined; }
        commit({ phase: "signed-out", offered: empty });
      }, "~", false, true), signal);
    }
    commit({ phase: usesBrowser(auth.method) ? "browser" : "verifying", error: undefined });
    try {
      const { offered, version } = await fetchModels(active);
      signal.throwIfAborted();
      const wasVerified = verified;
      if (kind === "sign-in") { bump("credentials"); pendingVerification = undefined; }
      else if (pendingVerification && pendingVerification.seq <= active.verificationAtStart) pendingVerification = undefined;
      verified = true;
      modelsRefreshedAt = Date.now();
      if (version) modelsVersion = version;
      if (kind === "sign-in" || !wasVerified) renewals++;
      save(keys.signedIn, auth);
      recordEfforts(offered.models);
      persistEfforts(auth);
      saveModels(auth, offered);
      if (flow === active) { active.hint = undefined; flow = undefined; }
      commit({ phase: "signed-in", offered });
      if (kind === "sign-in" || !wasVerified) {
        notifyRecovery();
        if (handoffSeq > ackedHandoffSeq && !recoveryListeners.size) drainOrphanHandoff(handoffSeq);
      }
    } catch (e) {
      if (!signal.aborted && same(auth, state.auth) && isSignInRequired(e)) {
        clearShellKeyCache();
        pendingVerification = undefined;
        if (verified) { verified = false; save(keys.signedIn); bump("lost"); }
        else save(keys.signedIn);
      }
      throw e;
    }
  }
  function refreshIfStale(agyVersion?: string) {
    if (disposed || !verified || state.phase !== "signed-in" || flow || bgRefresh.kind === "running") return;
    const ver = typeof agyVersion === "string" ? (acpVersion(agyVersion) ?? agyVersion.trim()) || undefined : undefined;
    const now = Date.now();
    const versionChanged = !!ver && ver !== modelsVersion;
    const stale = !modelsRefreshedAt || now - modelsRefreshedAt >= MODELS_STALE_MS || versionChanged;
    if (!stale || !versionChanged && now < bgRefresh.nextRetryAt) return;
    const controller = new AbortController(), deadline = new AbortController();
    const auth = state.auth, startGen = changes;
    const bgFlow: Flow = { kind: "refresh", auth, stop: controller, signal: AbortSignal.any([controller.signal, deadline.signal]), phase: "starting", startGeneration: startGen, verificationAtStart: verificationSeq, retiredLogout: false };
    const timer = setTimeout(() => deadline.abort(new AgyError(copy.signIn.timeout.refresh)), 90000);
    let failedBg = false;
    const finishBgRefresh = () => {
      clearTimeout(timer);
      if (bgRefresh.kind === "running" && bgRefresh.controller === controller) {
        bgRefresh = { kind: "idle", nextRetryAt: failedBg ? Date.now() + BG_REFRESH_BACKOFF_MS : 0 };
      }
    };
    const done = (async () => {
      try {
        const { offered, version } = await fetchModels(bgFlow, true);
        if (disposed || bgFlow.signal.aborted || !verified || state.phase !== "signed-in" || !same(auth, state.auth) || changes !== startGen) return;
        modelsRefreshedAt = Date.now();
        if (version ?? ver) modelsVersion = version ?? ver;
        recordEfforts(offered.models);
        persistEfforts(auth);
        saveModels(auth, offered);
        if (!sameOffered(offered, state.offered)) commit({ offered });
      } catch {
        failedBg = true;
      } finally {
        finishBgRefresh();
      }
    })();
    bgRefresh = { kind: "running", controller, done };
    inFlight.add(done);
    void done.finally(() => inFlight.delete(done));
  }
  async function confirmSignedOut(gen: number, signal?: AbortSignal): Promise<SignOutConfirmResult> {
    if (disposed || !verified || gen !== changes || flow?.kind === "sign-in" || flow?.kind === "sign-out" || signal?.aborted) return "inconclusive";
    let entry: Extract<ConfirmProbeState, { kind: "probing" }>;
    if (confirmProbe.kind === "probing" && confirmProbe.generation === gen) {
      entry = confirmProbe;
      entry.waiters++;
    } else {
      stopConfirmProbe();
      const controller = new AbortController(), deadline = new AbortController();
      const probeSignal = AbortSignal.any([controller.signal, deadline.signal]);
      const auth = state.auth;
      const timer = setTimeout(() => deadline.abort(new SetupTimeoutError()), CONFIRM_PROBE_TIMEOUT_MS);
      const promise = (async (): Promise<SignOutConfirmResult> => {
        const client = createAcp(() => {}, () => {});
        const plan = folders?.account("refresh", auth.method);
        const path = folderKey(plan, true);
        const held = plan ? { folder: plan.folder, bound: new Set(plan.bound) } : undefined;
        const onAbort = () => { void client.close().catch(() => console.warn("Antigravity could not close sign-out confirmation connection.")); };
        probeSignal.addEventListener("abort", onAbort, { once: true });
        try {
          const cfg = await launch(auth, probeSignal, { plan, helper: true });
          const hello = await withSignal(client.start(host.spawn, "~", cfg), probeSignal);
          host.initialized?.(hello.agentInfo?.version);
          const resolved = resolveAcpAuthMethod(auth.method, hello);
          if (!resolved.ok) return "inconclusive";
          await setupCall(client, "authenticate", { methodId: resolved.methodId }, probeSignal);
          return "signed-in";
        } catch (e) {
          if (probeSignal.aborted || disposed || gen !== changes) return "inconclusive";
          const offline = await upgradeAuthOffline(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, probeSignal, true);
          if (offline instanceof AuthOfflineError) return "offline";
          return isSignInRequired(e) ? "signed-out" : "inconclusive";
        } finally {
          clearTimeout(timer);
          probeSignal.removeEventListener("abort", onAbort);
          await client.close().catch(() => undefined);
          if (!client.childExited && client.pendingExit) {
            reserveExit(path, client, () => { if (held) void release(held); }, shouldReleaseFolder(held));
          } else if (held) {
            await release(held);
          }
          if (confirmProbe.kind === "probing" && confirmProbe.controller === controller) confirmProbe = { kind: "idle" };
        }
      })();
      entry = { kind: "probing", generation: gen, controller, waiters: 1, promise };
      confirmProbe = entry;
      const settled = promise.then(() => undefined, () => undefined);
      inFlight.add(settled);
      void settled.finally(() => inFlight.delete(settled));
    }
    let dropped = false;
    const drop = () => {
      if (dropped) return;
      dropped = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0) entry.controller.abort();
    };
    signal?.addEventListener("abort", drop, { once: true });
    try {
      return signal ? await withSignal(entry.promise, signal).catch(() => "inconclusive" as const) : await entry.promise;
    } finally {
      signal?.removeEventListener("abort", drop);
      drop();
    }
  }
  async function begin(kind: FlowKind): Promise<string | undefined> {
    const prior = [...inFlight];
    stop();
    const abort = new AbortController(), deadline = new AbortController();
    const active: Flow = { kind, auth: state.auth, stop: abort, signal: AbortSignal.any([abort.signal, deadline.signal]), phase: "starting", startGeneration: changes, verificationAtStart: verificationSeq, retiredLogout: false };
    if (disposed) return failureFor(undefined, active).message;
    flow = active;
    const t = copy.signIn.timeout;
    const timer = setTimeout(() => deadline.abort(new AgyError(
      kind === "sign-out" ? t.signOut : kind === "refresh" ? t.refresh
        : active.phase === "starting" ? t.notResponding : active.phase === "authenticated" ? t.authenticated
        : usesBrowser(active.auth.method) ? t.expired : t.unreachable)), kind === "sign-in" ? 300000 : 90000);
    hint(active);
    const task = execute(active, prior), settled = task.then(() => undefined, () => undefined);
    inFlight.add(settled);
    void settled.finally(() => inFlight.delete(settled));
    try { await withSignal(task, deadline.signal); }
    catch (e) {
      const err = deadline.signal.reason ?? e;
      if (active.phase === "logging-out" && classifyLogoutError(true, err) === "uncertain") {
        active.phase = "logout-failed";
        retireAfterLogout(active, false);
      }
      const failure = failureFor(err, active);
      if (flow === active) {
        flow = undefined;
        if (verified && failure.verification) {
          pendingVerification = { seq: ++verificationSeq, ...(failure.url && { url: failure.url }) };
          commit({ phase: "signed-in" });
        } else {
          commit({ phase: "failed", error: failure.message, errorUrl: failure.url });
        }
        if (verified) notifyRecovery();
      }
      return failure.message;
    } finally {
      clearTimeout(timer); clearTimeout(active.timer);
      if (flow === active) { if (active.hint) { active.hint = undefined; commit({}); } flow = undefined; }
    }
  }
  return {
    get generation() { return changes; },
    get lastChange() { return change; },
    get renewals() { return renewals; },
    get verificationSeq() { return verificationSeq; },
    noteSignedOutHandoff: (renewalAtStart: number) => {
      clearShellKeyCache();
      if (disposed || verified && renewals <= renewalAtStart) return;
      const seq = ++handoffSeq;
      if (verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out") {
        queueMicrotask(() => {
          if (!disposed && verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out" && ackedHandoffSeq < seq) notifyRecovery();
        });
      }
    },
    credentialsRenewed: (listener: () => void) => {
      let stopped = false, seenRenewals = renewals, queuedTarget = 0, queuedRenewal = 0;
      const canFire = () => !stopped && !disposed && verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out";
      const fire = (ackSeq: number) => {
        if (!canFire()) return;
        seenRenewals = renewals;
        if (ackSeq > ackedHandoffSeq) ackedHandoffSeq = Math.min(ackSeq, handoffSeq);
        listener();
      };
      const schedule = (targetSeq: number, renTarget = 0) => {
        if (stopped || disposed) return;
        const needSeq = targetSeq > Math.max(ackedHandoffSeq, queuedTarget);
        const needRen = renTarget > Math.max(seenRenewals, queuedRenewal);
        if (!needSeq && !needRen) return;
        if (targetSeq > queuedTarget) queuedTarget = targetSeq;
        if (renTarget > queuedRenewal) queuedRenewal = renTarget;
        const mySeq = targetSeq, myRen = renTarget;
        queueMicrotask(() => {
          if (queuedTarget === mySeq) queuedTarget = 0;
          if (queuedRenewal === myRen) queuedRenewal = 0;
          if (myRen > seenRenewals || mySeq > ackedHandoffSeq) fire(mySeq);
        });
      };
      if (canFire() && handoffSeq > ackedHandoffSeq) schedule(handoffSeq);
      const onRecovery = () => {
        if (stopped || disposed) return;
        if (renewals > seenRenewals) schedule(handoffSeq, renewals);
        else if (handoffSeq > ackedHandoffSeq) schedule(handoffSeq);
      };
      recoveryListeners.add(onRecovery);
      return () => { stopped = true; recoveryListeners.delete(onRecovery); };
    },
    folders, setupFolder: host.setupFolder?.bind(host), snapshot: () => state, offered: () => state.offered, signedIn: () => verified,
    operation: (): AccountOperation => flow?.kind === "sign-in" ? "signing-in" : flow?.kind === "sign-out" ? "signing-out" : "idle",
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setAuth: (patch: Partial<Auth>) => {
      const next = normalizeAuth({ ...state.auth, ...patch });
      if (same(next, state.auth)) return;
      clearShellKeyCache(); stop(false); reset(); save(keys.auth, next); bump("credentials");
      commit({ auth: next, phase: "signed-out", offered: empty, error: undefined });
    },
    invalidate: (gen: number) => {
      if (gen !== changes || !verified) return false;
      stopBgRefresh(); stopConfirmProbe();
      clearShellKeyCache(); pendingVerification = undefined; verified = false; save(keys.signedIn); bump("lost");
      commit(state.phase === "signed-in" ? { phase: "signed-out", error: undefined } : {});
      return true;
    },
    confirmSignedOut,
    refreshIfStale,
    noteVerification: (gen: number, url?: string) => {
      if (disposed || gen !== changes || !verified) return;
      const next = url ? { url } : {};
      const visibleChanged = !state.verification || state.verification.url !== next.url;
      pendingVerification = { seq: ++verificationSeq, ...next };
      if (visibleChanged) commit({});
    },
    clearVerification: (gen: number, seenSeq: number) => {
      if (!pendingVerification || gen !== changes || pendingVerification.seq > seenSeq) return;
      pendingVerification = undefined;
      commit({});
    },
    learn: (auth: Auth, options: Json[], fallback?: string) => {
      if (!same(state.auth, auth)) return;
      const model = modelConfig(options), list = choices(model?.options);
      if (!list.length) return;
      const found = effortConfig(options), cur = model?.currentValue, prev = state.offered;
      let updated = false;
      if (typeof cur === "string" && found.length && !sameChoices(found, efforts.get(cur))) {
        efforts.set(cur, found);
        updated = true;
      }
      const prevById = new Map<string, ModelChoice>();
      for (const p of prev.models) prevById.set(p.id, p);
      const nextModels = list.map(o => {
        const preserved = prevById.get(o.id)?.efforts ?? efforts.get(o.id);
        return withEfforts(o, o.id === cur && found.length ? found : preserved);
      });
      const offered = catalog(nextModels, fallback ?? prev.defaultModel);
      const changed = !sameOffered(offered, prev);
      if (updated || changed) persistEfforts(auth);
      if (changed) { saveModels(auth, offered); commit({ offered }); }
    },
    launch, bind, release, reserveExit, hasUnconfirmedExit,
    probeLaunch: async (signal: AbortSignal) => {
      const auth = state.auth, prof = await profile(auth, undefined, true, signal), cwd = helperProfileDir(prof.path);
      return { cwd, args: agyArgs(cwd), env: agyEnv(auth, { ...prof, path: cwd }) };
    },
    signIn: () => {
      clearShellKeyCache();
      const issue = authIssue(state.auth);
      if (issue) { stop(); commit({ phase: "failed", error: issue }); }
      else void begin("sign-in");
    },
    signOut: () => { clearShellKeyCache(); bump("credentials"); return begin("sign-out"); },
    refresh: () => { clearShellKeyCache(); void begin("refresh"); },
    cancel: () => {
      if (!flow || state.phase === "signing-out") return;
      stop();
      commit({ phase: verified ? "signed-in" : "signed-out" });
      if (verified) notifyRecovery();
    },
    dispose: () => { disposed = true; clearShellKeyCache(); pendingVerification = undefined; keyRead = undefined; ackedHandoffSeq = handoffSeq; stop(false); listeners.clear(); recoveryListeners.clear(); activeClients.clear(); unconfirmedExits.clear(); },
  };
}
export type Account = ReturnType<typeof createAccount>;
export const Account = function Account(this: object, host: AccountHost, store: Store, dataFolders = false) {
  return Object.setPrototypeOf(createAccount(host, store, dataFolders), Object.getPrototypeOf(this));
} as unknown as new (host: AccountHost, store: Store, dataFolders?: boolean) => Account;
