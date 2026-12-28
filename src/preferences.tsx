import type { PluginButtonProps, PluginSelectOption, PluginSelectProps } from "@buzz/author";
import type * as R from "react";
import { DEFAULT_CONFIG, GEMINI_API_KEY, SIGN_IN_OPTIONS, config, effortsFor, isRouteModel, isWorkspaceValid, modelFamily, normalizeAuth, signInLabel, sortModels, usesBrowser, usesCloudProject, type Config } from "./config";
import { copy } from "./copy";
import type { AccountView, AgentViewProps, Auth, Choice, NativeUi, Offered, ProviderSnapshot, ReadinessView, SaveButtonProps } from "./host";

export const settingsStyles = `.agy-form,.agy-section,.agy-field,.agy-slot{display:grid;gap:var(--space-4);grid-template-columns:minmax(0,1fr);color:var(--text-standard)}
.agy-section{gap:var(--space-2)}.agy-field,.agy-slot{gap:var(--space-1)}.agy-slot{min-width:0;max-width:100%}
.agy-note,.agy-err,.agy-out{margin:0;font-size:var(--text-body-sm);overflow-wrap:anywhere}
.agy-note{color:var(--text-subtle)}.agy-note[data-tone=danger],.agy-err{color:var(--text-danger)}
.agy-note a{color:var(--text-link);text-decoration:underline}
.agy-actions,.agy-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.agy-row{justify-content:space-between}
.agy-actions>.agy-note{flex:1 1 16rem}
.agy-out,.agy-ta{background:var(--surface-inset);color:var(--text-standard);border-radius:var(--radius-row);padding:var(--space-2)}
.agy-out{white-space:pre-wrap;font-family:var(--font-mono)}
.agy-ta{box-sizing:border-box;border:1px solid var(--border-standard);font:inherit;width:100%;resize:vertical}
.agy-save{justify-self:start}
html[data-keyboard-navigation] .agy-ta:focus-visible{outline:2px solid var(--border-focus);outline-offset:2px}`;

type Creation = { agent?: { key?: string; pubkey?: string; name?: string }; config: Config; disabled: boolean; onChange(value: Config): void; onReadyChange?(value: boolean): void };
type Settings = AgentViewProps<Config>;
type Sources = { account: AccountView; readiness: ReadinessView; openProvider(): void; SaveButton: R.ComponentType<SaveButtonProps>; ui: NativeUi };
type AccountConfirm = "switch" | "sign-in-again" | "sign-out";
const connectConfirmKind = (verified: boolean, changed: boolean): AccountConfirm | undefined =>
  verified ? (changed ? "switch" : "sign-in-again") : undefined;
const sameAuth = (a: Auth, b: Auth) => a.method === b.method && a.location === b.location && a.project === b.project;
const draftConfig = (raw: Config) => { const c = config(raw); return typeof raw?.workspace === "string" ? { ...c, workspace: raw.workspace } : c; };
const selection = (list: readonly Choice[], value: string, description: string, missing = copy.notOffered): PluginSelectOption[] => [
  { value: "", label: copy.defaultLabel, description },
  ...(value && !list.some(i => i.id === value) ? [...list, { id: value, label: missing(value) }] : list).map(({ id, ...item }) => ({ value: id, ...item })),
];
function modelSelectProps(offered: Offered, model: string): Pick<PluginSelectProps, "options" | "groups"> {
  const sorted = sortModels(offered.models);
  const missing = model && !sorted.some(i => i.id === model)
    ? [{ value: model, label: isRouteModel(model) ? `Route (${model.trim().slice(6)})` : copy.notOffered(model) }]
    : [];
  const head: PluginSelectOption[] = [{ value: "", label: copy.defaultLabel, description: copy.model.optionDescription }, ...missing];
  const byFamily = new Map<string, PluginSelectOption[]>();
  for (const { id, label, description } of sorted) {
    const family = modelFamily({ id, label });
    const list = byFamily.get(family) ?? [];
    list.push({ value: id, label, ...(description && { description }) });
    byFamily.set(family, list);
  }
  if (byFamily.size < 2) return { options: [...head, ...[...byFamily.values()].flat()] };
  const families = [...byFamily.entries()].sort(([a], [b]) =>
    a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b, undefined, { sensitivity: "base" }));
  return {
    groups: [
      { label: "", options: head },
      ...families.map(([label, options]) => ({ label, separator: true as const, options })),
    ],
  };
}
const thinkingOptions = (offered: Offered, model: string, effort: string) => selection(effortsFor(offered, model), effort, copy.thinking.optionDescription);
const selectModel = (offered: Offered, cur: Config, model: string): Config =>
  ({ ...cur, model, effort: effortsFor(offered, model).some(e => e.id === cur.effort) ? cur.effort : "" });
const sessionOptions = (["thread", "channel"] as const).map(value => ({ value, ...copy.sessions[value] }));
const link = (href: string) => ({ href, target: "_blank", rel: "noreferrer" });
const onVal = (fn: (v: string) => void) => (e: R.ChangeEvent<HTMLTextAreaElement>) => fn(e.target.value);
function restoreFocusTo(root: HTMLElement | null) {
  if (!root) return false;
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement && active !== root) return false;
  const target = root.querySelector<HTMLElement>("button:not(:disabled), select:not(:disabled), [tabindex='0']");
  if (target) target.focus(); else root.focus();
  return true;
}

export function agentViews(React: typeof R, { account, readiness, ui, SaveButton, openProvider }: Sources) {
  const h = React.createElement, frag = (...c: R.ReactNode[]) => h(React.Fragment, null, ...c);
  const div = (className: string, ...c: R.ReactNode[]) => h("div", { className }, ...c);
  const alert = (text: string) => h("p", { role: "alert", className: "agy-err" }, text);
  const accountState = () => React.useSyncExternalStore(account.subscribe, account.snapshot);
  const installState = () => React.useSyncExternalStore(readiness.subscribe, readiness.snapshot);
  const note = (content: R.ReactNode, danger = false) => h("p", { className: "agy-note", ...(danger && { role: "alert", "data-tone": "danger" }) }, content);
  const actions = (...c: R.ReactNode[]) => div("agy-actions", ...c);
  const button = (label: string, props: PluginButtonProps = {}) => {
    const { type = "button", variant = "subtle", size = "md", ...rest } = props;
    return h(ui.Button, { type, variant, size, ...rest }, label);
  };
  const group = (...c: R.ReactNode[]) => h(ui.SettingsGroup, { layout: "rows" }, ...c);
  const row = (title: string, trailing: R.ReactNode, subtitle?: R.ReactNode) => h(ui.PreferenceRow, { title, trailing, subtitle });
  const field = (label: string, child: R.ReactNode, opts: { description?: R.ReactNode; error?: string; optional?: boolean } = {}) =>
    h(ui.Field, { label, ...opts }, child);
  const select = (props: PluginSelectProps) => h(ui.Select, props);
  const input = (label: string, value: string, onValueChange: (v: string) => void, meta: { description?: string; error?: string; placeholder?: string; disabled?: boolean }) => {
    const { error, description, ...props } = meta;
    return field(label, h(ui.Input, { value, onValueChange, ...props }), { description, error });
  };
  const instructions = (value: string, change: (v: string) => void, disabled?: boolean, creation?: boolean) =>
    field(copy.instructions.label, h("textarea", { className: "agy-ta", "aria-label": copy.instructions.label, value, disabled, rows: creation ? 4 : 8,
      placeholder: copy.instructions.placeholder, onChange: onVal(change) }), creation ? { optional: true } : { description: copy.instructions.description });
  const workspace = (value: string, change: (v: string) => void, disabled?: boolean) =>
    input(copy.workspace.label, value, change, { description: copy.workspace.description, error: isWorkspaceValid(value) ? undefined : copy.workspace.invalid, disabled });
  const statusText = ({ phase, version, failure }: ProviderSnapshot) =>
    phase === "ready" || phase === "outdated" ? copy.status[phase](version ?? "")
      : phase === "failed" ? [copy.status.failed, failure].filter(Boolean).join(" ") : copy.status[phase];

  function Status({ setup }: { setup?: boolean }) {
    const state = installState(), upgrade = state.phase === "ready" && state.update?.status === "available" ? state.update.version : undefined;
    const msg = note(statusText(state) + (upgrade ? " " + copy.provider.updateAvailable(upgrade) : ""), state.readiness === "attention" && state.phase !== "missing");
    return setup && (upgrade || state.phase === "missing" || state.phase === "outdated" || state.phase === "failed")
      ? actions(msg, button(copy.provider.openSetup, { onClick: openProvider, size: "sm" })) : msg;
  }
  function useFocusGuard<T extends HTMLElement>(ref: R.RefObject<T | null>, deps: readonly unknown[], suspendBlur = false) {
    const owned = React.useRef(false);
    const claim = () => { owned.current = true; };
    const release = () => { owned.current = false; };
    const handlers = {
      onFocusCapture: () => { owned.current = true; },
      onBlurCapture: (e: R.FocusEvent) => {
        if (!suspendBlur && e.relatedTarget instanceof Node && !ref.current?.contains(e.relatedTarget)) owned.current = false;
      },
    };
    React.useLayoutEffect(() => {
      if (!owned.current) return;
      const root = ref.current;
      if (!root) { owned.current = false; return; }
      const active = document.activeElement;
      if (active && root.contains(active) && active !== root) return;
      if (!restoreFocusTo(root)) owned.current = false;
    }, deps);
    return { claim, release, handlers };
  }

  function SetupActions({ onAction }: { onAction?(): void }) {
    const { phase, update } = installState(), l = copy.provider;
    const ref = React.useRef<HTMLDivElement>(null);
    const focus = useFocusGuard(ref, [phase, update?.status]);
    const run = (fn?: () => void) => () => { focus.claim(); onAction?.(); fn?.(); };
    if (phase === "installing" || phase === "ready" && update?.status === "updating") {
      return h("div", { ref, tabIndex: -1, className: "agy-actions", ...focus.handlers }, button(l.cancel, { onClick: run(readiness.cancel) }));
    }
    const installLabel = phase === "missing" ? l.installLabel : phase === "outdated" ? l.updateLabel : phase === "failed" ? l.tryAgain : undefined;
    const upgrade = phase === "ready" && (update?.status === "available" || update?.status === "failed") ? update.version : undefined;
    const checkUpdate = phase === "ready" && readiness.checkUpdate;
    return h("div", { ref, tabIndex: -1, className: "agy-actions", ...focus.handlers },
      installLabel && button(installLabel, { onClick: run(readiness.install), variant: "prominent" }),
      upgrade && readiness.update && button(l.updateTo(upgrade), { onClick: run(readiness.update), variant: "prominent" }),
      checkUpdate ? button(update?.status === "checking" ? l.checkingUpdates : l.checkForUpdates, { onClick: run(checkUpdate), disabled: update?.status === "checking" })
        : button(phase === "checking" ? l.checking : l.checkAgain, { onClick: run(readiness.check), disabled: phase === "checking" }),
    );
  }

  function AccountSection() {
    const snap = accountState(), { auth, phase } = snap, l = copy.signIn, { action, status: st } = l;
    const [lastAuth, setLastAuth] = React.useState(auth), [draft, setDraft] = React.useState(auth);
    const [confirm, setConfirm] = React.useState<AccountConfirm | undefined>(), [validated, setValidated] = React.useState(false);
    const actionsRef = React.useRef<HTMLDivElement>(null);
    const signedIn = phase === "signed-in", busy = phase === "browser" || phase === "verifying" || phase === "signing-out";
    const hasVerified = snap.verified ?? signedIn;
    const unconfirm = () => setConfirm(undefined);
    if (!sameAuth(lastAuth, auth)) { setLastAuth(auth); setDraft(auth); unconfirm(); setValidated(false); }
    else if (confirm && (!hasVerified || busy)) unconfirm();
    const next = normalizeAuth(draft), changed = !sameAuth(auth, next);
    const retry = phase === "failed" && !changed;
    const start = usesBrowser(draft.method) ? (retry ? action.retrySignIn : action.signIn) : (retry ? action.retryConnect : action.connect);
    const method = signedIn || !changed ? auth.method : draft.method;
    const verificationNotice = hasVerified && !changed ? snap.verification : undefined;
    const status = phase === "signed-in" ? st.signedIn(signInLabel(method))
      : retry ? (snap.errorUrl ? frag(h("a", link(snap.errorUrl), l.failure.verificationLabel), l.failure.verificationSuffix) : snap.error ?? l.failed)
      : phase === "signed-out" || phase === "failed" ? st.signedOut(signInLabel(method), usesBrowser(method))
      : phase === "signing-out" ? st.signingOut : st[phase];
    const edit = (patch: Partial<Auth>) => { setDraft(p => ({ ...p, ...patch })); unconfirm(); if (patch.method !== undefined && patch.method !== draft.method) setValidated(false); };
    const focus = useFocusGuard(actionsRef, [confirm, phase, changed]);
    const run = (fn: () => void) => () => { focus.claim(); fn(); };
    const connect = () => { setValidated(true); unconfirm(); if (changed) { setLastAuth(next); setDraft(next); account.setAuth(next); } account.signIn(); };
    const requestConnect = () => { const kind = connectConfirmKind(hasVerified, changed); if (kind) setConfirm(kind); else connect(); };
    const methods = SIGN_IN_OPTIONS.some(i => i.value === draft.method) ? SIGN_IN_OPTIONS : [...SIGN_IN_OPTIONS, { value: draft.method, label: signInLabel(draft.method) }];
    return h("section", { className: "agy-section", "aria-labelledby": "agy-account" },
      h("h3", { id: "agy-account" }, l.title),
      select({ label: l.method, description: l.description, variant: "field", value: draft.method, options: methods, disabled: busy, onValueChange: v => edit({ method: v }) }),
      usesCloudProject(draft.method) && (["project", "location"] as const).map(key =>
        h(React.Fragment, { key }, input(l[key].label, draft[key], v => edit({ [key]: v }), {
          description: l[key].description, placeholder: l[key].placeholder, disabled: busy, error: validated && !next[key] ? l[key].description : undefined,
        }))),
      draft.method === GEMINI_API_KEY && (!signedIn || changed) && note(frag(l.keyGuide.prompt, " ", h("a", link(l.keyGuide.url), l.keyGuide.link))),
      note(snap.hint ?? status, retry),
      verificationNotice && note(
        verificationNotice.url ? frag(h("a", link(verificationNotice.url), l.failure.verificationLabel), l.failure.verificationSuffix) : l.failure.verification,
        true,
      ),
      h("div", { ref: actionsRef, tabIndex: -1, className: "agy-section", ...focus.handlers },
        actions(
          (phase === "signed-out" || phase === "failed") && !confirm && button(start, { onClick: run(requestConnect), variant: "prominent" }),
          busy && phase !== "signing-out" && button(action.cancel, { onClick: run(account.cancel) }),
          signedIn && !confirm && (changed
            ? frag(button(start, { onClick: run(requestConnect), variant: "prominent" }), button(action.cancel, { onClick: run(() => setDraft(auth)) }))
            : frag(
              button(action.refresh, { onClick: run(account.refresh) }),
              usesBrowser(auth.method) && button(action.signInAgain, { onClick: run(requestConnect) }),
              button(action.signOut, { onClick: run(() => setConfirm("sign-out")) }),
            )),
        ),
        confirm && frag(
          note(confirm === "switch" ? st.confirmSwitch : confirm === "sign-in-again" ? st.confirmSignInAgain(usesBrowser(auth.method)) : st.confirmSignOut),
          actions(
            confirm === "switch" ? button(start, { onClick: run(connect), variant: "prominent" })
              : confirm === "sign-in-again" ? button(retry ? start : action.signInAgain, { onClick: run(connect), variant: "prominent" })
              : button(action.signOut, { onClick: run(() => { unconfirm(); account.signOut(); }), variant: "destructive" }),
            button(action.cancel, { onClick: run(unconfirm) }),
          )),
      ),
    );
  }

  function ProviderDialogBody(_props: { onClose(): void }) {
    const state = installState(), { phase } = state, upd = phase === "ready" ? state.update : undefined, l = copy.provider;
    const updateStatus = !upd || upd.status === "idle" ? undefined : upd.status === "available" ? frag(note(l.updateAvailable(upd.version)), note(l.updateLocation))
      : upd.status === "checking" ? note(l.checkingUpdates) : upd.status === "up-to-date" ? note(l.upToDate)
      : upd.status === "updating" ? note(l.updatingTo(upd.version)) : upd.status === "failed" ? note(upd.error, true) : undefined;
    const live = phase === "installing" ? state.output?.at(-1) : upd?.status === "updating" ? upd.output.at(-1) : undefined;
    const failed = phase === "failed" ? state.output : upd?.status === "failed" ? upd.output : undefined;
    const section = (id: string, title: string, ...body: R.ReactNode[]) => h("section", { className: "agy-section", "aria-labelledby": id }, h("h3", { id }, title), ...body);
    return div("agy-form",
      section("agy-connection", l.connection, note(statusText(state), phase === "failed"), updateStatus,
        live && h("p", { className: "agy-out", role: "status", "aria-label": l.outputLabel }, live),
        failed?.length ? h("pre", { className: "agy-out", "aria-label": l.outputLabel }, failed.join("\n")) : null),
      phase === "ready" && h(AccountSection),
      phase !== "ready" && phase !== "checking" && section("agy-setup", l.setup, note(frag(l.manual, " ", h("a", link(l.guideUrl), l.guide), ".")), note(l.keys)),
      h(SetupActions, {}));
  }
  function SignInDialog({ onClose }: { onClose(): void }) {
    const keyDown = (e: R.KeyboardEvent) => {
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
    };
    return h(ui.Dialog, { title: copy.provider.signInLabel, open: true, onOpenChange: open => { if (!open) onClose(); } },
      h("div", { onKeyDown: keyDown }, h(ProviderDialogBody, { onClose })));
  }
  function useSignIn(agent?: Creation["agent"], onDismiss?: () => void) {
    const snapshot = accountState(), [open, setOpen] = React.useState(false), signedIn = snapshot.phase === "signed-in";
    if (signedIn && open) setOpen(false);
    return {
      snapshot, signedIn, isOpen: open, open: agent ? openProvider : () => setOpen(true),
      modal: open && h(SignInDialog, { onClose: () => { setOpen(false); onDismiss?.(); } }),
    };
  }
  function useCreation({ config: raw, onReadyChange }: Creation) {
    const current = draftConfig(raw), snapshot = installState(), { phase, offered } = accountState();
    const modelUnavailable = phase === "signed-in" && offered.models.length > 0 && !!current.model &&
      !isRouteModel(current.model) && !offered.models.some(m => m.id === current.model);
    const ready = snapshot.readiness === "ready" && isWorkspaceValid(current.workspace) && !modelUnavailable;
    React.useEffect(() => { onReadyChange?.(ready); }, [ready, onReadyChange]);
    return { current, snapshot, modelUnavailable };
  }
  const ModelState = ({ onSignIn = openProvider }: { onSignIn?(): void }) =>
    accountState().phase === "signed-in" ? null : actions(note(copy.model.signInToLoad), button(copy.model.signIn, { onClick: onSignIn }));
  function CreateModel(props: Creation) {
    const { current, snapshot, modelUnavailable } = useCreation(props);
    React.useEffect(() => {
      if (snapshot.phase === "ready") account.refreshIfStale?.(snapshot.version);
    }, [snapshot.phase, snapshot.version]);
    const slotRef = React.useRef<HTMLDivElement>(null);
    let releaseFocus = () => {};
    const signIn = useSignIn(props.agent, () => releaseFocus());
    const focus = useFocusGuard(slotRef, [snapshot.readiness, snapshot.phase, signIn.signedIn], signIn.isOpen);
    releaseFocus = focus.release;
    const { offered } = signIn.snapshot;
    const modelProps = React.useMemo(() => modelSelectProps(offered, current.model), [offered, current.model]);
    const modelSelect = select({
      label: copy.model.title, variant: "compact", value: current.model,
      ...modelProps, disabled: props.disabled,
      onValueChange: m => props.onChange(selectModel(offered, current, m)),
    });
    const ctrl = snapshot.readiness === "checking" ? h(Status, {})
      : snapshot.readiness !== "ready" ? frag(h(Status, {}), snapshot.phase === "missing" && note(copy.create.inlineMissing), h(SetupActions, { onAction: focus.claim }))
      : !signIn.signedIn ? h(ModelState, { onSignIn: () => { focus.claim(); signIn.open(); } })
      : modelUnavailable ? frag(modelSelect, alert(copy.model.unavailableHint))
      : modelSelect;
    return frag(h("div", { ref: slotRef, tabIndex: -1, className: snapshot.readiness !== "ready" ? "agy-form" : "agy-slot", ...focus.handlers }, ctrl), signIn.modal);
  }
  function CreateThinking(props: Creation) {
    const cur = draftConfig(props.config), { offered } = accountState();
    const options = React.useMemo(() => thinkingOptions(offered, cur.model, cur.effort), [offered, cur.model, cur.effort]);
    return select({ label: copy.thinking.title, variant: "compact", value: cur.effort, options, disabled: props.disabled || isRouteModel(cur.model) || options.length < 2, onValueChange: effort => props.onChange({ ...cur, effort }) });
  }
  function CreateAction({ agent, disabled }: Pick<Creation, "agent" | "disabled">) {
    const signIn = useSignIn(agent);
    return installState().readiness === "ready" && !signIn.signedIn ? actions(button(copy.model.signIn, { disabled, onClick: signIn.open, size: "sm" }), signIn.modal) : null;
  }
  function CreateConfiguration({ harnessControl, rowsOnly, onReadyChange, ...props }: Creation & { harnessControl: R.ReactNode; rowsOnly?: boolean }) {
    const { snapshot } = useCreation({ ...props, onReadyChange }), locked = accountState().phase !== "signed-in" && snapshot.readiness === "ready";
    const rows = [harnessControl, row(copy.model.title, locked ? note(copy.model.signInToLoad) : h(CreateModel, props)), row(copy.thinking.title, h(CreateThinking, props))];
    return rowsOnly ? frag(...rows) : group(...rows);
  }
  function Create({ config: raw, disabled, onChange }: Creation) {
    const cur = draftConfig(raw);
    return div("agy-form", instructions(cur.instructions, v => onChange({ ...cur, instructions: v }), disabled, true),
      workspace(cur.workspace, v => onChange({ ...cur, workspace: v }), disabled), accountState().phase !== "signed-in" && note(copy.create.models));
  }

  function SettingsTab({ agent, save, settingsHost, settingsSection }: Settings) {
    const id = React.useId(), saved = config(agent.config), { offered } = accountState(), install = installState();
    React.useEffect(() => {
      if (install.phase === "ready") account.refreshIfStale?.(install.version);
    }, [install.phase, install.version]);
    const [edits, setEdits] = React.useState<Partial<Config>>({}), [awaiting, setAwaiting] = React.useState<Partial<Config>>({});
    const [busy, setBusy] = React.useState(false), [error, setError] = React.useState({ text: "", seq: 0 });
    const saveErrorRef = React.useRef<HTMLParagraphElement>(null);
    React.useEffect(() => { if (error.text) saveErrorRef.current?.focus(); }, [error]);
    const entries = Object.entries, from = Object.fromEntries;
    const differs = ([k, v]: [string, string]) => v !== saved[k as keyof Config];
    const awaitingEntries = entries(awaiting), unsettled = awaitingEntries.filter(differs);
    const editEntries = entries(edits);
    const currentEdits = editEntries.filter(e => differs(e) || unsettled.some(([k]) => k === e[0]));
    const awaitingTrimmed = unsettled.length !== awaitingEntries.length;
    const editsTrimmed = currentEdits.length !== editEntries.length;
    if (awaitingTrimmed) setAwaiting(from(unsettled));
    const trimmedEdits = editsTrimmed ? from(currentEdits) : edits;
    if (editsTrimmed) setEdits(trimmedEdits);
    const current = { ...saved, ...trimmedEdits }, dirty = currentEdits.some(differs);
    const changed = dirty || !!settingsHost?.pendingSave, unavailable = !!agent.configProblem && !settingsHost?.pendingSave;
    const edit = (patch: Partial<Config>) => setEdits(p => ({ ...p, ...patch }));
    const submit = async (e: R.FormEvent) => {
      e.preventDefault();
      if (busy || !changed || unavailable) return;
      setBusy(true); setError({ text: "", seq: 0 });
      try {
        const next = { ...current, workspace: current.workspace.trim() || DEFAULT_CONFIG.workspace };
        if (!isWorkspaceValid(next.workspace)) throw new Error(copy.workspace.invalid);
        if (settingsHost?.proposedModelOrEffort && (next.model && !isRouteModel(next.model) && !offered.models.some(m => m.id === next.model) || next.effort && !effortsFor(offered, next.model).some(i => i.id === next.effort))) {
          throw new Error(copy.error.settingNotOffered);
        }
        setAwaiting(from([...unsettled, ...entries(next).filter(differs)]));
        if (settingsHost?.pendingSave) await settingsHost.pendingSave(next);
        else if (agent.configBase !== undefined) await save(next, { base: agent.configBase });
        else await save(next);
        setEdits(p => from(entries(p).filter(([k, v]) => v !== current[k as keyof Config])));
      } catch (err) {
        setAwaiting(from(unsettled));
        setError(prev => ({ text: err instanceof Error ? err.message : String(err), seq: prev.seq + 1 }));
      } finally { setBusy(false); }
    };
    const modelProps = React.useMemo(() => modelSelectProps(offered, current.model), [offered, current.model]);
    const effort = React.useMemo(() => thinkingOptions(offered, current.model, current.effort), [offered, current.model, current.effort]);
    const disabled = busy || !changed || unavailable;
    return h("form", { id, className: "agy-form", onSubmit: submit },
      unavailable && note("Your edits stay in this form. You can save them when configuration is available again."),
      error.text && h("p", { ref: saveErrorRef, tabIndex: -1, role: "alert", className: "agy-err" }, error.text),
      settingsSection !== "runtime" && frag(
        group(settingsHost?.typeControl?.(dirty),
          select({ label: copy.model.title, description: offered.models.length ? copy.model.offered : undefined, variant: "preference", value: current.model,
            ...modelProps, onValueChange: m => { const u = selectModel(offered, current, m); edit({ model: u.model, effort: u.effort }); } }),
          !isRouteModel(current.model) && effort.length > 1 && select({ label: copy.thinking.title, variant: "preference", value: current.effort, options: effort, onValueChange: effort => edit({ effort }) })),
        h(ModelState, {}), instructions(current.instructions, v => edit({ instructions: v }))),
      settingsSection !== "identity" && frag(workspace(current.workspace, v => edit({ workspace: v })),
        group(select({ label: copy.sessions.title, description: copy.sessions.subtitle, variant: "preference", value: current.scope, options: sessionOptions,
          onValueChange: v => edit({ scope: v === "channel" ? "channel" : "thread" }) })), h(Status, { setup: true })),
      settingsHost?.proposedModelOrEffort && (current.model || current.effort) && div("agy-save",
        button("Clear model and thinking overrides", { disabled: busy, onClick: () => edit({ model: "", effort: "" }) })),
      h(SaveButton, { form: id, saving: busy, dirty: changed, disabled }));
  }
  return { Create, CreateModel, CreateThinking, CreateAction, CreateConfiguration, SettingsTab, ProviderDialogBody };
}
