import type { AgentType, Context, PluginUi } from "@buzz/author";
import { Account } from "./account";
import { Activity } from "./activity";
import { activityStyles, createActivityTab } from "./activity-tab";
import { ANTIGRAVITY_LOGO, DEFAULT_CONFIG, DEFAULT_MODEL_ID, TYPE_ID, config, configuredModel, createStore, effortsFor, isWorkspaceValid, readModelSettings, withSignal, type Config } from "./config";
import { copy } from "./copy";
import { ANTIGRAVITY_HOOK_EVENTS, HOOK_TIMEOUT_MS, acceptsHookOutput, nativeHookOutput, type HookContext } from "./hooks";
import type { NativeAgentsUi, NativeUi } from "./host";
import { agentViews, settingsStyles } from "./preferences";
import type { FolderHost } from "./prompt";
import { Readiness, hostSources, providerState } from "./readiness";
import { Runtime } from "./runtime";
import { ONE_DATA_FOLDER_PER_CONVERSATION } from "./state";

export const inject = ["react", "agents", "host", "navigation"];

type TabComp = NonNullable<AgentType<Config>["tabs"]>[number]["component"];
const plugin = "com.squareup.antigravity";
const FOCUS_RECHECK_MS = 60_000;
const schema = { model: "string", effort: "string", scope: ["thread", "channel"] } as const;
const synced = (from: object) => {
  const v = from as Record<string, unknown>;
  return Object.fromEntries(Object.keys(schema).filter(k => k in v).map(k => [k, v[k]]));
};

export function apply(ctx: Context) {
  const nav = globalThis.navigator as Navigator & { userAgentData?: { platform?: string } } | undefined;
  const plat = nav?.userAgentData?.platform || nav?.platform;
  if (plat ? /^win|\bwindows\b/i.test(plat) : /\bwindows\b/i.test(nav?.userAgent ?? "")) return;
  const React = ctx.react, h = React.createElement, host = ctx.host as Context["host"] & FolderHost;
  const { agents } = ctx, harness = agents.harness;
  const rawUi = ctx.ui ?? ctx.reflect?.get("ui") as PluginUi | undefined;
  const rawAgentsUi = agents.ui;
  if (!harness || !agents.storage || !host.spawn || !host.runCommand || !host.serveMcp || !host.resolveDirectory || !host.readFile ||
    typeof agents.dispatchHook !== "function" ||
    !rawUi?.Button || !rawUi.Input || !rawUi.Field || !rawUi.Dialog ||
    !rawUi.Select || !rawUi.SettingsGroup || !rawUi.PreferenceRow || !rawUi.RelativeTime ||
    !rawAgentsUi?.Transcript || !rawAgentsUi.Subview || !rawAgentsUi.useOpenTranscript || !rawAgentsUi.SaveButton) return;
  const ui = rawUi as NativeUi, agentsUi = rawAgentsUi as NativeAgentsUi;

  const providerKey = (ctx.pluginOwner?.id ?? plugin) + "/" + TYPE_ID;
  const storage = createStore(agents.storage, globalThis.localStorage);
  const activity = new Activity(storage);
  const cmd = (name: string) => (input?: string) => host.runCommand(name, input);
  const initialized = (v: unknown) => readiness.learnVersion(v);
  const account = new Account({
    spawn: host.spawn.bind(host), initialized,
    profile: cmd("profile"), shellKey: () => host.runCommand("login-shell-key"), setupFolder: cmd("setup-folder"),
  }, storage, ONE_DATA_FOLDER_PER_CONVERSATION);
  void account.folders?.sweep();
  const readiness = new Readiness(hostSources(host, storage, account.probeLaunch));
  const wake = agents.supportsGuardedWake === true ? agents.wake.bind(agents) : undefined;
  const probeDirectory = typeof host.probeDirectory === "function" ? host.probeDirectory.bind(host) : undefined;
  const hasFolderFallback = !!probeDirectory && typeof harness.resolveConversationFolder === "function";
  const dispatchHook = (event: string, input: unknown, context: HookContext) => agents.dispatchHook(providerKey, event, input, context, {
    accepts: acceptsHookOutput, milliseconds: HOOK_TIMEOUT_MS, compose: nativeHookOutput,
  });
  const runtime = new Runtime({
    spawn: host.spawn.bind(host), serve: host.serveMcp.bind(host), resolveDirectory: host.resolveDirectory.bind(host),
    probeDirectory, wake, initialized, dispatchHook,
    repositoryFolders: host.repositoryFolders?.bind(host),
    conversationFolder: agents.conversationFolder.bind(agents),
    read: (path, cwd) => host.readFile!(path, { cwd }),
    sessionLog: cmd("session-log"), sessionFiles: cmd("session-files"), mcpWait: cmd("agy-check"),
  }, account, harness, storage, activity.record, "buzz://settings?section=agents&provider=" + encodeURIComponent(providerKey));

  const openProvider = () => { void ctx.navigation.open({ version: 1, kind: "settings", section: "agents", provider: providerKey }); };
  const views = agentViews(React, { ui, account, readiness, openProvider, SaveButton: agentsUi.SaveButton });
  const provider = providerState(readiness, account);
  const style = document.createElement("style");
  style.dataset.plugin = plugin;
  style.textContent = settingsStyles + activityStyles;
  document.head.append(style);

  const sync = () => {
    const state = agents.snapshot();
    if (state.status === "loading") return;
    if (state.status === "ready") activity.prune(k => agents.snapshot().status !== "ready" || agents.memberships(k).length > 0);
    runtime.sync(state.running.filter(a => a.type === providerKey));
  };
  const unsubscribe = agents.subscribe(sync);
  sync();
  void readiness.check();
  let unregister: unknown, lastFocusCheck = 0;
  ctx.effect(() => readiness.onInstalled(() => {
    runtime.onBinaryUpdated();
    account.refreshIfStale?.(readiness.snapshot().version);
  }));
  ctx.effect(() => host.onProcessLimit?.(() => runtime.evictIdleProcess()) ?? (() => {}));
  ctx.effect(() => {
    const onFocus = () => {
      const now = Date.now(), { phase } = readiness.snapshot();
      if (phase === "ready" && now - lastFocusCheck < FOCUS_RECHECK_MS) return;
      lastFocusCheck = now;
      void readiness.check();
    };
    globalThis.addEventListener?.("focus", onFocus);
    return () => { globalThis.removeEventListener?.("focus", onFocus); };
  });
  ctx.effect(() => () => {
    style.remove(); unsubscribe(); readiness.dispose(); runtime.dispose(); account.dispose(); activity.dispose();
    if (typeof unregister === "function") unregister();
  });

  const icon = React.forwardRef<SVGSVGElement, { size?: number | string }>(({ size = "1em", ...props }, ref) =>
    h("svg", { ref, width: size, height: size, viewBox: "0 0 32 32", xmlns: "http://www.w3.org/2000/svg", ...props },
      h("image", { href: ANTIGRAVITY_LOGO, width: "32", height: "32" })));
  const type: AgentType<Config> = {
    id: TYPE_ID, ...copy.type, icon: icon as unknown as NonNullable<AgentType["icon"]>,
    hooks: { events: ANTIGRAVITY_HOOK_EVENTS },
    skillFolders: ["~/.gemini/config/skills", "~/.gemini/antigravity-cli/skills", "~/.agents/skills"],
    conversationSections: true, notes: true, invocationRouting: true, conversationAddsAttention: true,
    timeoutMs: 120_000, resumes: true, createModelReportsReadiness: true,
    credentialsRenewed: listener => account.credentialsRenewed(listener),
    conversationFolders: true,
    ...(hasFolderFallback && { turnFolderFallback: true as const }),
    ...(wake && { supportsGuardedWake: true as const }),
    defaults: () => ({ config: { ...DEFAULT_CONFIG } }),
    settingsProposal: {},
    readModelSettings: (saved, context) => readModelSettings(saved, account.offered(), context),
    syncedSettings: { schema, withSynced: (saved, values) => ({ ...config(saved), ...synced(DEFAULT_CONFIG), ...synced(values) }) },
    importShared: ({ runtime: r, model }) => r === TYPE_ID ? { ...DEFAULT_CONFIG, model } : undefined,
    exportShared: saved => ({ runtime: TYPE_ID, model: config(saved).model }),
    Create: views.Create as NonNullable<AgentType<Config>["Create"]>,
    CreateAction: views.CreateAction, CreateConfiguration: views.CreateConfiguration,
    CreateModel: views.CreateModel as NonNullable<AgentType<Config>["CreateModel"]>,
    CreateThinking: views.CreateThinking as NonNullable<AgentType<Config>["CreateThinking"]>,
    adopt: (carry, saved) => ({
      ...saved, instructions: carry.instructions ?? saved.instructions, workspace: carry.workspace ?? saved.workspace,
      scope: carry.sessionScope === "channel" || carry.sessionScope === "thread" ? carry.sessionScope : saved.scope,
    }),
    carry(saved) {
      const { instructions, workspace, scope } = config(saved);
      return {
        ...(instructions.trim() ? { instructions } : {}),
        ...(workspace !== DEFAULT_CONFIG.workspace ? { workspace } : {}),
        ...(scope !== DEFAULT_CONFIG.scope ? { sessionScope: scope } : {}),
      };
    },
    describeMigration(saved) {
      const { model, effort, scope } = config(saved);
      return [
        { id: "model", label: copy.model.title, isOverride: !!model },
        { id: "thinking", label: copy.thinking.title, isOverride: !!effort },
        { id: "sessions", label: copy.sessions.title, isOverride: scope !== "thread", unchangedKey: scope },
      ];
    },
    summary: ({ config: raw }) => {
      const { model } = config(raw);
      return account.offered().models.find(m => m.id === model)?.label ?? (model || copy.defaultLabel);
    },
    provider: {
      ...provider, check: readiness.check, DialogBody: views.ProviderDialogBody,
      get attentionAction() {
        const { phase } = readiness.snapshot();
        if (phase === "outdated" || phase === "ready" && !account.signedIn()) return openProvider;
      },
    },
    sessions: {
      list(member) {
        const saved = runtime.conversations(member), live = new Map(runtime.sessions(member).map(r => [r.key, r]));
        const known = new Set(saved.map(r => r.key));
        return [...[...live.values()].filter(r => !known.has(r.key)), ...saved].map(({ key, at }) => {
          const [channelId = key, root] = key.split("/"), active = live.get(key);
          return { channelId, ...(root && { root }), at: at ?? Date.now(), ...(active && { status: active.busy === false ? copy.activity.idle : copy.sessions.working }) };
        });
      },
      subscribe: runtime.subscribe,
    },
    sessionControls: {
      scope: agent => config(agent.config).scope,
      state: (agent, place) => runtime.sessionState(agent.key, place),
      run: (agent, place, action) => runtime.session(agent.key, place, action, agent),
      subscribe: runtime.subscribe,
    },
    tabs: [
      { id: "settings", title: copy.tab.settings, role: "settings", splitSettings: true, reconcilesConfig: true, component: views.SettingsTab as TabComp },
      { id: "activity", title: copy.tab.activity, role: "activity", component: createActivityTab(React, activity, agents, agentsUi, ui, runtime.readChildSteps, runtime.readSwarmSteps, runtime) as TabComp },
    ],
    models(agent) {
      const { model, effort } = config(agent.config), offered = account.offered();
      const concrete = configuredModel(model), current = model || DEFAULT_MODEL_ID;
      const defaultEntry = { id: DEFAULT_MODEL_ID, label: copy.defaultLabel, efforts: effortsFor(offered, ""), ...(offered.defaultModel && { resolvedModel: offered.defaultModel }) };
      const list = concrete || !offered.models.length ? offered.models : [defaultEntry, ...offered.models];
      return { current, models: list.map(({ id, label, efforts = [], ...rest }) => ({ ...rest, id, label, efforts, ...(id === current && efforts.some(e => e.id === effort) && { effort }) })) };
    },
    run: runtime.run,
    runOnce: runtime.runOnce,
    async readFile(agent: { config: unknown }, path: string, signal: AbortSignal) {
      const { workspace } = config(agent.config);
      signal.throwIfAborted();
      if (!isWorkspaceValid(workspace)) throw new Error(copy.workspace.correct(copy.workspace.invalid));
      const cwd = await withSignal(host.resolveDirectory!(workspace), signal);
      signal.throwIfAborted();
      return withSignal(runtime.readFile(path, cwd, signal), signal);
    },
    usage: (agent, options) => runtime.usage(agent.key, options),
    retire: runtime.retire,
  };
  unregister = agents.register(type);
}
