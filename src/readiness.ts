import type { Host } from "@buzz/author";
import { AgyError, createAcp, ProcessExited, type Spawn } from "./acp";
import { acpVersion, compareSemver, signInLabel, STORAGE_KEYS, supportedVersion, usesBrowser, withSignal, type Launch } from "./config";
import { copy } from "./copy";
import type { AccountView, Json, ProviderSnapshot, ProviderUpdateSnapshot, ReadinessView, ReleaseInfo, Store } from "./host";
import { stripAnsi } from "./provider-error";
import { cut, cutTail } from "./tools";
export type { ProviderSnapshot, ProviderUpdateSnapshot, ReleaseInfo } from "./host";

type InstallRecord = { version: string; installedAt: number };
type Installer = { version: string; exited: Promise<{ code: number | null; folder: string }>; stop(): Promise<void> };
type ValidationLaunch = (signal: AbortSignal) => Promise<Launch & { cwd: string }>;
type Sources = {
  present(): Promise<boolean>; release?(signal: AbortSignal): Promise<ReleaseInfo | undefined>;
  install(output: (chunk: string) => void, signal: AbortSignal, release?: ReleaseInfo): Promise<Installer>;
  validate(version: string, folder: string, signal: AbortSignal): Promise<string | undefined>;
  activate(folder: string): Promise<boolean>; discard(folder: string): Promise<void>;
  readRecord(): InstallRecord | undefined; writeRecord(record: InstallRecord): void;
};
type Job = { kind: "install" | "update" | "release"; controller: AbortController; task: Promise<void>; installer?: Installer };

const idle: ProviderUpdateSnapshot = Object.freeze({ status: "idle" });
const hour = 3600000;
const newer = (release: string, version: string) => !version || compareSemver(release, version) > 0;
const checkable = (update?: ProviderUpdateSnapshot) => update?.status === "idle" || update?.status === "up-to-date" || update?.status === "available";
const attentionLabels = {
  missing: copy.provider.installLabel, outdated: copy.provider.updateLabel,
  installing: copy.provider.installingLabel, failed: copy.provider.failedLabel,
};
const attention = (phase: keyof typeof attentionLabels, attentionDescription?: string): ProviderSnapshot =>
  ({ phase, readiness: "attention", attentionLabel: attentionLabels[phase], ...(attentionDescription && { attentionDescription }) });
const ready = (version: string, update: ProviderUpdateSnapshot = idle): ProviderSnapshot => ({ phase: "ready", readiness: "ready", version, update });
const checking = (): ProviderSnapshot => ({ phase: "checking", readiness: "checking" });
const installed = (snap: ProviderSnapshot) =>
  snap.phase === "ready" && !!snap.version && !supportedVersion(snap.version)
    ? { ...attention("outdated", copy.status.outdated(snap.version)), version: snap.version } : snap;
const outputLines = (stderr: string) => stripAnsi(stderr).split(/\r\n|\r|\n/).map(l => l.trim()).filter(Boolean).slice(-5);

function createReadiness(sources: Sources) {
  let current = Object.freeze(checking()), automatic = false, lastCheck = 0, epoch = 0;
  let found: InstallRecord | undefined, learned: string | undefined, release: ReleaseInfo | undefined;
  let job: Job | undefined, probe: { epoch: number; task: Promise<void> } | undefined;
  const listeners = new Set<() => void>(), installedListeners = new Set<() => void>(), background = new AbortController();
  const disposed = () => background.signal.aborted;
  const isReady = () => current.phase === "ready", isUpdating = () => current.update?.status === "updating";
  const commit = (next: ProviderSnapshot) => {
    if (next === current) return;
    if (next.update) Object.freeze(next.update);
    current = Object.freeze(next);
    if (!disposed()) for (const fn of listeners) fn();
  };
  const present = async () => { try { return await sources.present(); } catch { return false; } };
  const presence = (hasBinary: boolean, prior?: ProviderSnapshot) => {
    const record = sources.readRecord();
    const version = record?.version ?? (!found && prior?.phase === "ready" ? prior.version : undefined) ?? "";
    found = record;
    if (!hasBinary) return attention("missing", copy.status.missing);
    const prev = prior?.update;
    const upd = prior?.version === version ? prev : prev?.status === "available" && newer(prev.version, version) ? prev : idle;
    if (upd === idle) release = undefined;
    return ready(version, upd);
  };
  const changeVersion = (snap: ProviderSnapshot, version: string) => {
    if (version === snap.version) return installed(snap);
    if (found) sources.writeRecord(found = { ...found, version });
    const upd = snap.update;
    if (upd?.status === "checking" || upd?.status === "available" && newer(upd.version, version)) return installed(ready(version, upd));
    release = undefined;
    return installed(ready(version));
  };
  const stop = (active: Job) => {
    active.controller.abort();
    void active.installer?.stop().catch(() => console.warn("Antigravity could not stop the installer."));
  };
  const begin = (kind: Job["kind"], task: (active: Job) => Promise<void>) => {
    if (job && !job.controller.signal.aborted) stop(job);
    epoch++;
    automatic = false;
    const active: Job = { kind, controller: new AbortController(), task: Promise.resolve() };
    job = active;
    return active.task = task(active).finally(() => { if (job === active) job = undefined; });
  };
  const checkInBackground = () => {
    if (!sources.release) return;
    automatic = true;
    void sources.release(background.signal).then(rel => {
      if (disposed() || !isReady()) return;
      if (automatic) { automatic = false; lastCheck = Date.now() + (rel ? hour : 60000); }
      const { update, version = "" } = current;
      if (!rel || !checkable(update) || !newer(rel.version, update?.status === "available" ? update.version : version)) return;
      release = rel;
      commit(ready(version, { status: "available", version: rel.version }));
    }, err => {
      if (disposed() || !automatic || !isReady()) return;
      console.warn("Antigravity could not check for a newer version in the background.", err);
      automatic = false;
      lastCheck = Date.now() + 60000;
    });
  };
  const run = (target?: ReleaseInfo) => {
    const prior = current;
    return begin(target ? "update" : "install", async active => {
      const { signal } = active.controller;
      const setProgress = (output: readonly string[]) => commit(target
        ? ready(prior.version ?? "", { status: "updating", version: target.version, output })
        : { ...attention("installing", copy.status.installing), blocking: true, ...(output.length && { output }) });
      setProgress([]);
      let log = "", lines: readonly string[] = [], folder: string | undefined, record: InstallRecord | undefined, failure: string | undefined;
      const stderr = (chunk: string) => {
        if (disposed() || signal.aborted || job !== active) return;
        const next = outputLines(log = cutTail(log + chunk, 4096));
        if (next.length !== lines.length || next.some((l, i) => l !== lines[i])) setProgress(lines = next);
      };
      try {
        const installer = active.installer = await sources.install(stderr, signal, target);
        if (signal.aborted || disposed()) await installer.stop().catch(() => undefined);
        const res = await installer.exited;
        if (res.code !== 0) throw new Error(copy.error.installFailed(res.code));
        folder = res.folder;
        if (!signal.aborted) {
          const invalid = await sources.validate(installer.version, folder, signal).catch(e => posixLaunchDiagnostic("", e) ?? copy.install.couldNotStart);
          if (invalid !== undefined) throw new Error(invalid);
        }
        if (!signal.aborted) {
          if (!await sources.activate(folder).catch(() => false)) throw new Error(copy.status.notFoundAfterInstall);
          sources.writeRecord(found = record = { version: installer.version, installedAt: Date.now() });
          if (!disposed()) for (const fn of [...installedListeners]) fn();
          if (!signal.aborted && !await present()) throw new Error(copy.status.notFoundAfterInstall);
        }
      } catch (e) { failure = e instanceof Error ? e.message : String(e); }
      if (folder !== undefined && !record) await sources.discard(folder).catch(() => undefined);
      if (signal.aborted) {
        const hasBinary = await present();
        if (!disposed() && job === active) commit(installed(presence(hasBinary, target ? ready(prior.version ?? "", { status: "available", version: target.version }) : undefined)));
        return;
      }
      if (disposed() || job !== active) return;
      if (failure !== undefined) {
        commit(target ? ready(record?.version ?? prior.version ?? "", { status: "failed", version: target.version, error: failure, output: lines })
          : { ...attention("failed", [copy.status.failed, failure].filter(Boolean).join(" ")), failure, output: lines });
        return;
      }
      const now = Date.now();
      lastCheck = now + hour;
      release = undefined;
      commit(ready(record!.version, target ? { status: "up-to-date", checkedAt: now } : idle));
    });
  };
  const check = (): Promise<void> => {
    if (disposed() || current.phase === "installing" || isUpdating()) return Promise.resolve();
    const mark = epoch;
    if (probe?.epoch === mark) return probe.task;
    if (!isReady() && current.phase !== "checking") { learned = undefined; commit(checking()); }
    const next = { epoch: mark, task: present().then(hasBinary => {
      if (mark !== epoch || disposed()) return;
      const prev = current;
      let snap = presence(hasBinary, prev.phase === "ready" ? prev : undefined);
      if (prev.phase === "checking" && snap.phase === "ready" && learned) snap = changeVersion(snap, learned);
      learned = undefined;
      snap = installed(snap);
      const auto = snap.phase === "ready" && !!found && Date.now() >= lastCheck && checkable(snap.update);
      if (auto) lastCheck = Date.now() + hour;
      commit(snap);
      if (auto) checkInBackground();
    }).finally(() => { if (probe === next) probe = undefined; }) };
    return (probe = next).task;
  };
  const checkUpdate = () => {
    if (disposed() || !isReady() || isUpdating()) return Promise.resolve();
    if (current.update?.status === "checking") return job?.task ?? Promise.resolve();
    return begin("release", async active => {
      commit(ready(current.version ?? "", { status: "checking" }));
      let rel: ReleaseInfo | undefined, error: string | undefined;
      if (!sources.release) error = copy.provider.updateCheckFailed;
      else { try { rel = await sources.release(active.controller.signal); } catch (e) { error = e instanceof Error ? e.message : copy.provider.updateCheckFailed; } }
      if (job !== active || active.controller.signal.aborted || disposed() || !isReady() || current.update?.status !== "checking") return;
      const now = Date.now(), version = current.version ?? "";
      lastCheck = now + hour;
      release = rel && newer(rel.version, version) ? rel : undefined;
      commit(ready(version, error !== undefined || !rel ? { status: "failed", error: error ?? copy.error.noRelease, output: [] }
        : release ? { status: "available", version: rel.version } : { status: "up-to-date", checkedAt: now }));
    });
  };
  const currentJob = () => job;
  const update = async () => {
    if (disposed() || !isReady()) return;
    const active = currentJob();
    if (active?.kind === "update") return active.task;
    if (active?.kind === "release") await active.task;
    if (!release) await checkUpdate();
    if (disposed() || !isReady()) return;
    const after = currentJob();
    if (after?.kind === "update") return after.task;
    if (release) return run(release);
  };
  return {
    snapshot: () => current,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    onInstalled: (fn: () => void) => { installedListeners.add(fn); return () => { installedListeners.delete(fn); }; },
    learnVersion: (value: unknown) => {
      const v = acpVersion(value);
      if (!v || disposed()) return;
      if (current.phase === "checking") { learned = v; commit(checking()); }
      else if (isReady() && !isUpdating()) commit(changeVersion(current, v));
    },
    check, refresh: check, checkUpdate, update,
    install: () => disposed() ? Promise.resolve() : isReady() ? update() : current.phase === "installing" ? job?.task ?? Promise.resolve() : run(),
    cancel: async () => {
      const active = job;
      if (!active || active.kind === "release") return;
      if (!active.controller.signal.aborted) stop(active);
      await active.task;
    },
    dispose: () => { if (!disposed()) { background.abort(); listeners.clear(); installedListeners.clear(); if (job) stop(job); } },
  };
}
export type Readiness = ReturnType<typeof createReadiness>;
export const Readiness = function Readiness(this: object, sources: Sources) {
  return Object.setPrototypeOf(createReadiness(sources), Object.getPrototypeOf(this));
} as unknown as new (sources: Sources) => Readiness;

export function identifiesAs(hello: Json, version: string) {
  const { agentInfo, agentCapabilities: cap, protocolVersion } = hello;
  return agentInfo?.name === "Antigravity ACP Server" && typeof agentInfo.version === "string"
    && agentInfo.version.replace(/^(v|agy_acp_server_)/, "") === version
    && (protocolVersion === 1 || protocolVersion === 2) && cap?.loadSession === true && !!cap.sessionCapabilities?.resume && !!cap.auth?.logout;
}
const ENOEXEC_RE = /\bENOEXEC\b|Exec format error|cannot execute binary file|Bad CPU type in executable/i;
const EPERM_RE = /\b(?:EPERM|EACCES)\b|Operation not permitted|Permission denied/i;
function posixLaunchDiagnostic(text: string, error?: unknown) {
  const seen = new Set<unknown>();
  const parts = text ? [text] : [];
  for (let cur = error; cur !== undefined && cur !== null && !seen.has(cur) && seen.size < 8; ) {
    seen.add(cur);
    if (typeof cur === "string") { parts.push(cur); break; }
    if (typeof cur !== "object") break;
    const rec = cur as { code?: unknown; message?: unknown; cause?: unknown };
    if (rec.code === "ENOEXEC") return copy.install.wrongArchitecture;
    if (rec.code === "EPERM" || rec.code === "EACCES") return copy.install.permissionDenied;
    if (typeof rec.message === "string" && rec.message) parts.push(rec.message);
    cur = rec.cause;
  }
  const combined = parts.join("\n");
  if (ENOEXEC_RE.test(combined)) return copy.install.wrongArchitecture;
  if (EPERM_RE.test(combined)) return copy.install.permissionDenied;
}
export function launchFailureMessage(stderr: string, code?: number | null, error?: unknown) {
  const out = copy.install;
  if (/\b(AF_INET6|enforce_kernel_ipv6_support)\b/.test(stderr)) return out.ipv6;
  if (/page-size\.cc|Compile-time page size does not match/.test(stderr)) return out.largePages;
  const clean = stripAnsi(stderr);
  const lib = /error while loading shared libraries:\s*([^:\r\n]+)/i.exec(clean)?.[1]?.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  if (lib) return out.missingLibrary(lib.length > 120 ? cut(lib, 119) + "…" : lib);
  const posix = posixLaunchDiagnostic(clean, error);
  if (posix) return posix;
  return typeof code === "number" && Number.isInteger(code) && code !== 0 ? out.couldNotStartWithCode(code) : out.couldNotStart;
}
async function verify(spawn: Spawn, launch: ValidationLaunch, version: string, signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
  let started = false, stderr = "", code: number | null | undefined, exited: Promise<unknown> | undefined;
  const client = createAcp(() => {}, () => {});
  try {
    const { cwd, ...options } = await withSignal(launch(deadline), deadline);
    const hello = await withSignal(client.start(async (id, props) => {
      started = true;
      const child = await spawn(id, { ...props, onStderr: chunk => { stderr = cutTail(stderr + chunk, 4096); } });
      exited = child.exited.then(v => { code = v; }, () => undefined);
      return child;
    }, cwd, options), deadline);
    if (!identifiesAs(hello, version)) return copy.install.notAntigravity;
  } catch (error) {
    signal.throwIfAborted();
    if (deadline.aborted) return copy.install.timedOut;
    if (!started) return error instanceof AgyError ? error.message : posixLaunchDiagnostic("", error) ?? copy.install.couldNotStart;
    const running = client.connected, settle = AbortSignal.any([deadline, AbortSignal.timeout(5000)]);
    const waitExit = () => withSignal(exited!, settle).catch(() => undefined);
    if (!running && exited) await waitExit();
    await withSignal(client.close(), settle).catch(() => undefined);
    if (!running && exited && code === undefined) await waitExit();
    return launchFailureMessage(stderr, running ? undefined : code ?? (error instanceof ProcessExited ? error.code : undefined), error);
  } finally { await client.close().catch(() => undefined); }
}

const versions = /^\d+\.\d+\.\d+$/;
export function parseRelease(output: string | null): ReleaseInfo | undefined {
  const [platform, ...body] = (output ?? "").split("\n");
  const match = /^(darwin|linux)_(amd64|arm64)$/.exec(platform!);
  if (!match) return;
  try {
    const { version, url, sha512 } = JSON.parse(body.join("\n")) ?? {};
    if (typeof version !== "string" || !versions.test(version) || typeof url !== "string" || typeof sha512 !== "string" || !/^[a-f0-9]{128}$/i.test(sha512)) return;
    const [, os, arch] = match, prefix = `https://storage.googleapis.com/antigravity-public/antigravity-cli/${version}-`;
    if (!url.startsWith(prefix)) return;
    const path = url.slice(prefix.length);
    const expected = `${os}${arch === "arm64" ? "-arm" : "-x64"}/cli_${os === "darwin" ? "mac" : "linux"}_${arch === "amd64" ? "x64" : arch}.tar.gz`;
    if (/^\d+\//.test(path) && path.replace(/^\d+\//, "") === expected) return { version, url, sha512: sha512.toLowerCase() };
  } catch { return; }
}
export function hostSources(host: Pick<Host, "runCommand" | "spawn">, store: Store, launch: ValidationLaunch): Sources {
  const spawn = host.spawn?.bind(host);
  const mode = async (verb: string, folder: string) => (await spawn?.("install", { args: [verb, folder] }))?.exited;
  const release = async (signal: AbortSignal) => {
    const value = await withSignal(host.runCommand("release"), signal);
    signal.throwIfAborted();
    if (value?.trim() === "musl") throw new Error(copy.install.muslUnsupported);
    return parseRelease(value);
  };
  return {
    present: async () => await host.runCommand("agy-check", "present\n") !== null,
    release,
    async install(onStderr, signal, selected) {
      if (!spawn) throw new Error(copy.error.noSpawn);
      const artifact = selected ?? await release(signal);
      if (!artifact) throw new Error(copy.error.noRelease);
      let folder = "";
      let child: Awaited<ReturnType<typeof spawn>>;
      try {
        child = await spawn("install", { args: ["stage", artifact.url, artifact.sha512], onStdout: c => { folder += c; }, onStderr });
      } catch (e) {
        const diag = posixLaunchDiagnostic("", e);
        if (diag) throw new Error(diag);
        throw e;
      }
      return { version: artifact.version, exited: child.exited.then(code => ({ code, folder: folder.trim() })), stop: () => child.kill() };
    },
    validate: (version, folder, signal) => spawn
      ? verify((_, opts) => spawn("install", { ...opts, args: ["verify", folder, ...(opts?.args ?? [])] }), launch, version, signal)
      : Promise.resolve(copy.error.noSpawn),
    activate: async folder => await mode("activate", folder) === 0,
    discard: async folder => { await mode("discard", folder); },
    readRecord() {
      try {
        const { version, installedAt } = JSON.parse(store.get(STORAGE_KEYS.install) ?? "null") ?? {};
        if (typeof version === "string" && versions.test(version) && Number.isFinite(installedAt)) return { version, installedAt };
      } catch { return; }
    },
    writeRecord(record) {
      try { store.set(STORAGE_KEYS.install, JSON.stringify(record)); }
      catch { console.warn("Antigravity could not save its install record."); }
    },
  };
}
export function providerState(
  installer: Pick<ReadinessView, "snapshot" | "subscribe">,
  account: Pick<AccountView, "snapshot" | "subscribe"> & { signedIn(): boolean },
) {
  let previous: ProviderSnapshot | undefined, signed = false, method = "", current: ProviderSnapshot;
  return {
    snapshot() {
      const install = installer.snapshot(), signedIn = account.signedIn(), authMethod = account.snapshot().auth.method;
      if (install !== previous || signed !== signedIn || method !== authMethod) {
        previous = install; signed = signedIn; method = authMethod;
        current = install.readiness === "ready" && !signedIn
          ? Object.freeze({
              ...install, readiness: "attention" as const, attentionLabel: copy.provider.signInLabel,
              attentionDescription: copy.signIn.status.signedOut(signInLabel(authMethod), usesBrowser(authMethod)),
            }) : install;
      }
      return current;
    },
    subscribe: (listener: () => void) => {
      const stops = [installer.subscribe(listener), account.subscribe(listener)];
      return () => stops.forEach(s => s());
    },
  };
}
