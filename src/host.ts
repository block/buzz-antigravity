import type { AgentType, Agents, Delivery, Host, PluginUi, RelaySnapshot, StandaloneTurn, TurnResult } from "@buzz/author";
import type { ComponentProps, ComponentType } from "react";

export type Json = Record<string, any>;
export type StepOrigin = "buzz";
export type SwarmTool = "swarm" | "post_message" | "read_board" | "swarm_wait";
export type PromptSection = { tag: string; body: string };
export type Diff = { path: string; newText: string; oldText?: string };
export type PlanEntry = { status: string; content: string };
type Author = { author?: string; authorPubkey?: string };
type Timed = { at?: number };
export type ToolStep = Timed & {
  kind: "tool"; id: string; occ?: number; name: string; status: string; toolKind?: string;
  input?: string; result?: string; outputCut?: true; paths?: string[]; diffs?: Diff[];
  subagent?: true; swarm?: true; swarmTool?: SwarmTool; mcp?: true; messageTool?: true; completedAt?: number;
};
export type Step = Timed & (
  | ({ kind: "asked"; text: string; eventId?: string; sections?: PromptSection[] } & Author)
  | { kind: "thought"; text: string }
  | { kind: "text"; text: string; messageId?: string; posted?: true }
  | { kind: "plan"; entries: PlanEntry[] }
  | { kind: "notice"; severity: "info" | "warning" | "error"; title: string; description?: string }
  | ToolStep
);
export type AgentStore = Agents["storage"];
export type Store = {
  get(key: string, migrate?: boolean): string | null; read(key: string): Promise<string | null>;
  scan(prefix: string): Promise<Record<string, string>>;
  set(key: string, value: string): Promise<boolean>; remove(key: string): Promise<boolean>;
  keys(prefix?: string): readonly string[]; revision?(): number | undefined; flush(): Promise<void>;
};
type View<C = unknown> = NonNullable<AgentType<C>["tabs"]>[number];
export type AgentViewProps<C = unknown> = View<C>["component"] extends ComponentType<infer P> ? P : never;
type Usage<C = unknown> = NonNullable<AgentType<C>["usage"]>;
export type UsageOptions = Parameters<Usage>[1];
export type SessionUsage = Awaited<ReturnType<Usage>>[number];
type ReadModels = NonNullable<AgentType["readModelSettings"]>;
export type AgentModelSettingsContext = NonNullable<Parameters<ReadModels>[1]>;
export type AgentModelSettings = ReturnType<ReadModels>;
export type AgentModelSetting = AgentModelSettings["model"];
export type AgentModelResolution = NonNullable<AgentModelSetting["resolved"]>;
type AgentsUi = NonNullable<Agents["ui"]>;
export type NativeUi = PluginUi & Required<Pick<PluginUi, "Button" | "Input" | "Field" | "Dialog" | "Select" | "SettingsGroup" | "PreferenceRow" | "RelativeTime">>;
export type NativeAgentsUi = AgentsUi & Required<Pick<AgentsUi, "Transcript" | "Subview" | "useOpenTranscript" | "SaveButton">>;
export type SaveButtonProps = ComponentProps<NativeAgentsUi["SaveButton"]>;
type TranscriptProps = ComponentProps<AgentsUi["Transcript"]>;
export type HostTranscript = NonNullable<Awaited<ReturnType<TranscriptProps["read"]>>>;
export type HostTranscriptTurn = HostTranscript["turns"][number];
export type HostTranscriptItem = HostTranscriptTurn["items"][number];
export type RelaySession = RelaySnapshot["session"];
export type ServeMcp = NonNullable<Host["serveMcp"]>;
export type AgentIdentity = Readonly<{ pubkey: string; relay: string }>;

type Observable = { subscribe(listener: () => void): () => void };
type Snapshot<T> = Observable & { snapshot(): T };
export type SignInMethod = "oauth-personal" | "oauth-business" | "gemini-api-key" | "agent-platform";
export type Auth = { method: string; project: string; location: string };
export type Choice = { id: string; label: string; description?: string };
export type ModelChoice = Choice & { efforts?: readonly Choice[] };
export type Offered = { models: readonly ModelChoice[]; defaultModel?: string };
export type AccountPhase = "signed-out" | "browser" | "verifying" | "signed-in" | "signing-out" | "failed";
export type AccountSnapshot = { auth: Auth; phase: AccountPhase; verified?: boolean; error?: string; errorUrl?: string; verification?: { readonly url?: string }; hint?: string; offered: Offered };
export type AccountChange = "credentials" | "lost";
export type AccountOperation = "idle" | "signing-in" | "signing-out";
export type ReleaseInfo = { version: string; url: string; sha512: string };
export type ProviderUpdateSnapshot =
  | { status: "idle" | "checking" }
  | { status: "up-to-date"; checkedAt: number }
  | { status: "available"; version: string }
  | { status: "updating"; version: string; output: readonly string[] }
  | { status: "failed"; version?: string; error: string; output: readonly string[] };
export type ProviderSnapshot = {
  phase: "checking" | "ready" | "outdated" | "missing" | "installing" | "failed";
  readiness: "checking" | "ready" | "attention"; attentionLabel?: string; attentionDescription?: string; blocking?: boolean;
  version?: string; failure?: string; output?: readonly string[]; update?: ProviderUpdateSnapshot;
};
export type AccountView = Snapshot<AccountSnapshot> & { setAuth(patch: Partial<Auth>): void; signIn(): void; cancel(): void; signOut(): void; refresh(): void; refreshIfStale?(agyVersion?: string): void };
export type ReadinessView = Snapshot<ProviderSnapshot> & { check(): Promise<void>; install(): Promise<void>; cancel(): Promise<void>; checkUpdate?(): Promise<void>; update?(): Promise<void> };
type Controls = NonNullable<AgentType["sessionControls"]>;
export type SessionPlace = Parameters<Controls["state"]>[1];
export type SessionState = ReturnType<Controls["state"]>;
export type SessionControlAction = Parameters<Controls["run"]>[2];
type IsolatedPlace = SessionPlace & { isolated?: boolean };
export type Runtime = Observable & {
  readChildSteps?(sessionId: string, calls: ReadonlySet<string>, signal: AbortSignal): Promise<ReadonlyMap<string, readonly Step[]>>;
  readSwarmSteps?(nativeSessionId: string, signal?: AbortSignal): Promise<readonly Step[]>;
  readFile(path: string, cwd: string, signal?: AbortSignal): Promise<Uint8Array>;
  sync(agents: readonly { key: string; name: string; config: unknown }[]): void;
  offered(): Offered; run(delivery: Delivery): Promise<void>; runOnce(turn: StandaloneTurn): Promise<TurnResult>;
  sessions(member: string): readonly { key: string; at?: number; busy?: boolean }[];
  conversations(member: string): readonly { key: string; at: number }[];
  sessionState(member: string, place: IsolatedPlace): SessionState;
  session(member: string, place: IsolatedPlace, action: SessionControlAction, agent?: Partial<AgentIdentity>): Promise<void>;
  usage(member: string, options: UsageOptions): Promise<readonly SessionUsage[]>;
  retire(member: string): Promise<void>; dispose(): void;
};
