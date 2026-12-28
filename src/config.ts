import { copy } from "./copy";
import type { AgentModelResolution, AgentModelSetting, AgentModelSettings, AgentModelSettingsContext, AgentStore, Auth, Choice, Json, Offered, Store } from "./host";
export type { Auth, Choice, ModelChoice, Offered, Runtime, SessionControlAction, SessionPlace, SessionState } from "./host";

export const TYPE_ID = "antigravity";
export const DEFAULT_MODEL_ID = "agy:default";
export const isRouteModel = (model?: string) => /^route:.+/.test(model?.trim() ?? "");
export const configuredModel = (model: string) => isRouteModel(model) ? "" : model;
export const usesSavedModel = (orig: { model?: string; route?: unknown }, savedModel: string) =>
  !orig.route && !isRouteModel(savedModel) && (!orig.model || orig.model === (savedModel || DEFAULT_MODEL_ID));
export const ANTIGRAVITY_LOGO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#1f2a44"/><path d="M6 24a10 10 0 0 1 20 0" fill="none" stroke="#9db4ff" stroke-width="2.5" stroke-linecap="round"/><circle cx="16" cy="11" r="3.5" fill="#ffffff"/></svg>');
const ns = "com.squareup.antigravity", prefix = ns + ".v1/";
export const STORAGE_KEYS = {
  auth: prefix + "auth", signedIn: prefix + "signed-in", models: prefix + "models",
  efforts: prefix + "efforts", install: prefix + "install", ephemeralFolders: prefix + "ephemeral-folders",
  activity: ns + ".activity.v1",
  activityPrefix: ns + ".activity.v1/",
  memberPrefix: (member: string, group: "session" | "usage") => prefix + encodeURIComponent(member) + "/" + group + "/",
};

export function createStore(native: AgentStore, legacy?: Storage): Store {
  const pending = new Set<Promise<unknown>>(), migrating = new Map<string, Promise<boolean>>(), failedMigrate = new Set<string>();
  const warn = (action: string, error: unknown) => console.warn("Antigravity storage " + action + " failed:", error);
  const onLegacy = <T>(action: string, fn: (storage: Storage) => T) => { try { return legacy && fn(legacy); } catch (e) { warn(action, e); } };
  const readLegacy = (key: string) => onLegacy("read", s => s.getItem(key)) ?? null;
  const drop = (key: string) => onLegacy("remove", s => s.removeItem(key));
  const write = (key: string, value: string | null, action: string, absent = false) => {
    const req: Promise<unknown> = absent && value !== null ? native.add(key, value) : native.set(key, value);
    const job = req.then(
      () => { if (value !== null) drop(key); failedMigrate.delete(key); return true; },
      e => { warn(action, e); if (absent && readLegacy(key) !== null) failedMigrate.add(key); return false; },
    );
    pending.add(job);
    void job.then(() => pending.delete(job));
    return job;
  };
  return {
    get(key, migrate = true) {
      const saved = native.get(key);
      if (saved != null) return saved;
      const old = readLegacy(key);
      if (migrate && old !== null && !migrating.has(key)) {
        const job = write(key, old, "migrate", true);
        migrating.set(key, job);
        void job.then(() => { if (migrating.get(key) === job) migrating.delete(key); });
      }
      return old;
    },
    read: async (key: string) => {
      const job = migrating.get(key);
      if (job) await job;
      return await native.read(key) ?? (failedMigrate.has(key) ? readLegacy(key) : null);
    },
    scan: async (p: string) => {
      const waits = [...migrating].filter(([k]) => k.startsWith(p)).map(([, job]) => job);
      if (waits.length) await Promise.all(waits);
      const out: Record<string, string> = { ...await native.scan(p) };
      for (const k of failedMigrate) if (k.startsWith(p) && !Object.hasOwn(out, k)) {
        const v = readLegacy(k);
        if (v !== null) out[k] = v;
      }
      return out;
    },
    set: (key, value) => write(key, value, "save"),
    remove(key) { failedMigrate.delete(key); const job = write(key, null, "remove"); drop(key); return job; },
    keys(filter = "") {
      const out = new Set(native.keys().filter(k => k.startsWith(filter)));
      onLegacy("keys", s => {
        for (let i = 0; i < s.length; i++) {
          const k = s.key(i);
          if (k?.startsWith(filter)) out.add(k);
        }
      });
      return [...out];
    },
    revision: () => failedMigrate.size ? undefined : native.revision?.(),
    async flush() { await Promise.allSettled(pending); },
  };
}

export type Config = { readonly model: string; readonly effort: string; readonly workspace: string; readonly instructions: string; readonly scope: "thread" | "channel" };
export const DEFAULT_CONFIG: Config = Object.freeze({ model: "", effort: "", instructions: "", workspace: "~/.buzz", scope: "thread" });
const record = (v: unknown) => v && typeof v === "object" ? v as Record<string, unknown> : {};
const str = (v: unknown) => typeof v === "string" ? v : "";

export function config(value: unknown): Config {
  const raw = record(value), model = str(raw.model);
  return {
    model: model === DEFAULT_MODEL_ID ? "" : model, effort: str(raw.effort), instructions: str(raw.instructions),
    workspace: str(raw.workspace).trim() || DEFAULT_CONFIG.workspace,
    scope: raw.scope === "channel" ? "channel" : "thread",
  };
}
export function isWorkspaceValid(workspace: string) {
  const path = workspace.trim();
  return !path || /^(~([\\/]|$)|\/|[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\])/.test(path);
}
export const effortsFor = (offered: Offered, model: string) => offered.models.find(m => m.id === (configuredModel(model) || offered.defaultModel))?.efforts ?? [];
const MODEL_FAMILIES: readonly [string, RegExp][] = [
  ["Gemini", /gemini/],
  ["Claude", /claude|anthropic|sonnet|opus|haiku|fable/],
  ["OpenAI", /codex|gpt|openai|(?:^|[\s/._-])o[134](?:[\s/._-]|$)/],
  ["Kimi", /kimi|moonshot/],
  ["DeepSeek", /deepseek/],
  ["Qwen", /qwen/],
  ["Llama", /llama/],
  ["Mistral", /mistral|mixtral|codestral/],
  ["Grok", /grok/],
  ["GLM", /(?:^|[\s/._-])glm(?:[\s/._-]|\d|$)|zhipu|z[.-]ai/],
];
export function modelFamily(model: Pick<Choice, "id" | "label">) {
  const name = `${model.id} ${model.label}`.toLowerCase();
  return MODEL_FAMILIES.find(([, re]) => re.test(name))?.[0] ?? "Other";
}
export function sortModels<T extends Pick<Choice, "label">>(models: readonly T[]) {
  return [...models].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }));
}

export function readModelSettings(value: unknown, offered: Offered, context: Partial<AgentModelSettingsContext> = {}): AgentModelSettings {
  const raw = record(value), loaded = offered.models.length > 0, exec = context.execution;
  const read = (key: "model" | "effort", list: readonly Choice[], provider?: string): AgentModelSetting => {
    const saved = raw[key];
    if (saved !== undefined && typeof saved !== "string") return { source: "unavailable" };
    const val = str(saved).trim();
    const resolved: AgentModelResolution = exec === "remote" ? { unavailable: "remote" }
      : exec === "unavailable" ? { unavailable: "execution-unavailable" }
      : val ? (loaded && context.synced?.[key] && !(key === "model" && isRouteModel(val)) && !list.some(c => c.id === val) ? { unavailable: "unsupported" } : { value: val, source: "configured" })
      : provider ? { value: provider, source: "provider" } : { unavailable: loaded ? "unknown" : "not-loaded" };
    return val ? { source: "configured", value: val, resolved } : { source: "default", resolved };
  };
  return { model: read("model", offered.models, offered.defaultModel), effort: read("effort", effortsFor(offered, str(raw.model).trim())) };
}

export const GEMINI_ENTERPRISE = "oauth-business", GOOGLE_ACCOUNT = "oauth-personal", GEMINI_API_KEY = "gemini-api-key", AGENT_PLATFORM = "agent-platform";
export const SIGN_IN_METHODS = [GOOGLE_ACCOUNT, GEMINI_ENTERPRISE, GEMINI_API_KEY, AGENT_PLATFORM] as const;
export const DEFAULT_AUTH: Auth = Object.freeze({ method: GEMINI_API_KEY, project: "", location: "" });
export const signInLabel = (method: string) => copy.signIn.labels[method] ?? method;
export const SIGN_IN_OPTIONS = SIGN_IN_METHODS.map(value => ({ value, label: signInLabel(value) }));
export const usesBrowser = (method: string) => method === GOOGLE_ACCOUNT || method === GEMINI_ENTERPRISE;
export const usesCloudProject = (method: string) => method === GEMINI_ENTERPRISE || method === AGENT_PLATFORM;
export function normalizeAuth(auth: Auth) {
  const cloud = usesCloudProject(auth.method);
  return { method: auth.method, project: cloud ? auth.project.trim() : "", location: cloud ? auth.location.trim() : "" };
}
const authMethodIds = (hello?: Json) =>
  Array.isArray(hello?.authMethods) ? new Set(hello.authMethods.flatMap(entry => { const id = record(entry).id; return typeof id === "string" ? [id] : []; })) : undefined;
const supportsGoogleAccountVersion = (hello?: Json) => {
  const ver = acpVersion(hello?.agentInfo?.version);
  return !!ver && compareSemver(ver, GOOGLE_ACCOUNT_MIN_VERSION) >= 0;
};
export function resolveAcpAuthMethod(method: string, hello?: Json) {
  const ids = authMethodIds(hello);
  if (method === GOOGLE_ACCOUNT) {
    if (!supportsGoogleAccountVersion(hello)) return { ok: false as const, error: copy.error.googleAuthOutdated };
    return ids?.has(GOOGLE_ACCOUNT)
      ? { ok: true as const, methodId: GOOGLE_ACCOUNT }
      : { ok: false as const, error: copy.error.googleAuthUnsupported };
  }
  if (method === GEMINI_ENTERPRISE) {
    if (ids?.has(GEMINI_ENTERPRISE)) return { ok: true as const, methodId: GEMINI_ENTERPRISE };
    if (!ids?.has(GOOGLE_ACCOUNT) || !supportsGoogleAccountVersion(hello)) return { ok: false as const, error: copy.error.enterpriseAuthUnsupported };
    return { ok: true as const, methodId: GOOGLE_ACCOUNT };
  }
  return { ok: true as const, methodId: method };
}
export function authIssue(auth: Auth) {
  if (!usesCloudProject(auth.method)) return;
  if (!auth.project || !auth.location) return copy.signIn.issue[auth.method === GEMINI_ENTERPRISE ? "enterprise" : "platform"];
}
export function profileSettings(auth: Auth) {
  const { method, project, location } = normalizeAuth(auth);
  return JSON.stringify({ auth: { type: method }, gcp: project || location ? { project: project || undefined, location: location || undefined } : undefined }) + "\n";
}

export type Profile = { path: string; caBundle?: string; lcCtype?: string };
export type Launch = { args: string[]; env: Record<string, string | null> };
const isValidLcCtype = (value: string) => {
  if (!/^[A-Za-z0-9._-]+$/.test(value)) return false;
  const lang = /^(?:[ix][_-])?[^_.@-]*/i.exec(value)?.[0] ?? "";
  return lang.length > 0 && lang.length <= 11;
};
export function parseProfile(output?: string | null): Profile | undefined {
  const [path, caBundle, lcCtype, extra] = output?.split("\n") ?? [];
  if (extra !== undefined || !path?.startsWith("/") || path.includes("\r")) return;
  return {
    path,
    ...(caBundle?.startsWith("/") ? { caBundle } : {}),
    ...(lcCtype && isValidLcCtype(lcCtype) ? { lcCtype } : {}),
  };
}
export const helperProfileDir = (path: string) => path + "-helper";
export const agyArgs = (path: string, ...tail: string[]) => ["acp", "--gemini-dir", path, "--app-data-dir", "antigravity-acp", ...tail];
const cleared = "GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS GOOGLE_CLOUD_PROJECT GOOGLE_CLOUD_LOCATION GOOGLE_CLOUD_QUOTA_PROJECT GOOGLE_GENAI_USE_VERTEXAI GCLOUD_PROJECT CLOUDSDK_CORE_PROJECT AGY_ACP_CCPA_PROJECT AGY_ACP_ENABLE_OAUTH GEMINI_HOME AGY_ACP_FORCE_FILE_STORAGE AGY_CLI_FORCE_FILE_TOKEN_STORAGE AGY_CLI_DISABLE_AUTO_UPDATE BROWSER PYTHONUNBUFFERED ELECTRON_RUN_AS_NODE CHROME_CRASHPAD_PIPE_NAME BUZZ_AGY_HOOK_URL BUZZ_AGY_HOOK_TOKEN BUZZ_AGY_HOOK_SECRET".split(" ");
export function agyEnv(auth: Auth, { path, caBundle, lcCtype }: Profile, apiKey?: string) {
  const env: Record<string, string | null> = Object.fromEntries(cleared.map(k => [k, null]));
  if (auth.method === AGENT_PLATFORM) delete env.GOOGLE_APPLICATION_CREDENTIALS;
  if (auth.method === GEMINI_API_KEY && apiKey) env.GEMINI_API_KEY = apiKey;
  if (caBundle) env.SSL_CERT_FILE = caBundle;
  if (lcCtype) env.LC_CTYPE = lcCtype;
  return Object.assign(env, { GEMINI_HOME: path, AGY_ACP_FORCE_FILE_STORAGE: "1", AGY_CLI_FORCE_FILE_TOKEN_STORAGE: "1", AGY_CLI_DISABLE_AUTO_UPDATE: "true", PYTHONUNBUFFERED: "1" });
}

export type Semver = readonly [number, number, number];
export const MINIMUM_VERSION: Semver = [1, 5, 1];
export const POST_PROMPT_STREAM_VERSION: Semver = [1, 5, 10];
export const GOOGLE_ACCOUNT_MIN_VERSION: Semver = [1, 5, 28];
const ADC_REFRESH_FIX_VERSION: Semver = [1, 6, 2];
const version = (text: string, re: RegExp) => {
  const parts = text.match(re)?.slice(1).map(Number);
  return parts?.every(Number.isSafeInteger) ? parts as [number, number, number] : undefined;
};
export const parseSemver = (text = "") => version(text, /(\d+)\.(\d+)\.(\d+)/);
export const acpVersion = (value: unknown) => version(str(value).trim(), /^(?:v|agy_acp_server_)?(\d+)\.(\d+)\.(\d+)/)?.join(".");
export function compareSemver(a: Semver | string, b: Semver | string) {
  const l = typeof a === "string" ? parseSemver(a) : a, r = typeof b === "string" ? parseSemver(b) : b;
  return l && r ? Math.sign(l[0] - r[0] || l[1] - r[1] || l[2] - r[2]) : NaN;
}
export const supportedVersion = (text: string) => compareSemver(text, MINIMUM_VERSION) >= 0;
export const outdatedAcpVersion = (text?: string) => compareSemver(acpVersion(text) ?? "", MINIMUM_VERSION) < 0;
export const supportsPostPromptStream = (text?: string) => compareSemver(text ?? "", POST_PROMPT_STREAM_VERSION) >= 0;
export const needsAdcAgeRecycle = (version?: string) => !(compareSemver(version ?? "", ADC_REFRESH_FIX_VERSION) >= 0);

export function withSignal<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return task;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    const settle = <A>(fn: (arg: A) => void) => (arg: A) => { signal.removeEventListener("abort", abort); fn(arg); };
    task.then(settle(resolve), settle(reject));
  });
}

const BYPASS_ID = /bypass/i;
const BYPASS_LABEL = /bypass\s+(?:all\s+)?(?:permissions?|approvals?)/i;
const BROAD_ALLOW = /(?:^|[\s_-])(?:all|everything|every|session|workspace|folder|project|forever|permanently|global|unrestricted|yolo)(?:$|[\s_-])/i;
const isBypassOption = (opt: Record<string, unknown>) =>
  BYPASS_ID.test(str(opt.optionId)) || BYPASS_LABEL.test(str(opt.name)) || BYPASS_LABEL.test(str(opt.label));
const isBroadOption = (opt: Record<string, unknown>) =>
  BROAD_ALLOW.test(str(opt.optionId)) || BROAD_ALLOW.test(str(opt.name)) || BROAD_ALLOW.test(str(opt.label));

export function allow(params: Record<string, unknown>, signal?: AbortSignal) {
  const opts = !signal?.aborted && !str(record(params.toolCall).toolCallId).startsWith("interaction_") && Array.isArray(params.options)
    ? params.options.map(record).filter(item => typeof item.optionId === "string" && !isBypassOption(item))
    : [];
  const pick = (kind: string) => {
    const matching = opts.filter(item => item.kind === kind);
    return matching.find(item => !isBroadOption(item)) ?? matching[0];
  };
  const option = pick("allow_once") ?? pick("allow_always");
  return typeof option?.optionId === "string" ? { outcome: "selected" as const, optionId: option.optionId } : { outcome: "cancelled" as const };
}

export function slots(capacity: number) {
  const queue = new Set<() => void>();
  let free = capacity;
  const release = () => { const next = queue.values().next().value; if (next) next(); else free++; };
  const run = <T>(task: () => Promise<T>, signal?: AbortSignal) => {
    let done = false;
    const freeOnce = () => { if (!done) { done = true; release(); } };
    if (signal?.aborted) { freeOnce(); return Promise.reject(signal.reason); }
    try { return withSignal(task(), signal).finally(freeOnce); }
    catch (e) { freeOnce(); return Promise.reject(e); }
  };
  return <T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (free > 0) { free--; return run(task, signal); }
    return new Promise<void>((resolve, reject) => {
      const cancel = () => { queue.delete(admit); reject(signal?.reason); };
      const admit = () => { queue.delete(admit); signal?.removeEventListener("abort", cancel); resolve(); };
      queue.add(admit);
      signal?.addEventListener("abort", cancel, { once: true });
    }).then(() => run(task, signal));
  };
}
