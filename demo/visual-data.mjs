export const workspace = "/Users/mira/lantern";
export const prompt = "Check the Lantern staging checklist.";
export const reply = "Lantern checks passed. The staging checklist is ready.";
export const steered = "Also check that the release notes link to the preview.";
export const longProject = `lantern-${"staging-".repeat(10)}project`;
export const longTool = `Read${"L".repeat(76)}`;
export const longChannel = `lantern-${"release-candidate-".repeat(6)}review`;
export const longPath = `${workspace}/release-candidates/${"lantern-staging-".repeat(12)}checklist.txt`;
export const serverError = "Antigravity hit a temporary server error (HTTP 502). Try again in a moment.";
export const subagentSessionId = "lantern-subagent-parent";
export const subagentChildId = "lantern-subagent-child";
export const subagentRole = "Checklist verifier";
export const subagentStepText = "Verified staging checklist and preview URL.";
export const subagentThinking = "I’ll check the preview health before reporting back.";
export const subagentError = "The staging checklist could not be opened.";
export const subagentToolTitle = "Check preview health";
export const swarmWorkers = 24;
export const swarmAddTitle = `Add ${swarmWorkers} swarm workers (@${longChannel}-1..${swarmWorkers})`;
export const swarmPostTitle = `Post to #${longChannel}`;
export const wakeLimitPrompt = "Background wake (8 of 8)";
export const wakeLimitTitle = "Background session closed";
export const wakeLimitDescription = "Paused background work reached the 8-wake limit. Send a message to continue.";

const recent = Date.UTC(2026, 5, 6, 15);
const efforts = [{ id: "low", label: "Low" }, { id: "high", label: "High" }];
export const visualCatalog = { defaultModel: "lantern-fast", models: [{ id: "lantern-fast", label: "Lantern Fast", efforts }, { id: "lantern-pro", label: "Lantern Pro", efforts: efforts.slice(1) }] };
export const groupedCatalog = {
  defaultModel: "gemini-3-pro",
  models: [
    { id: "gemini-10-preview", label: "Gemini 10 Preview", efforts },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", efforts },
    { id: "gemini-3-pro", label: "Gemini 3 Pro", efforts },
    { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", efforts },
    { id: "gpt-5.4", label: "GPT-5.4", efforts: efforts.slice(1) },
  ],
};
export const longCatalog = {
  defaultModel: "model-1",
  models: Array.from({ length: 40 }, (_, i) => ({
    id: `model-${i + 1}`,
    label: i === 0 ? `Lantern${"Model".repeat(15)}` : `Lantern Preview ${i + 1}`,
    description: "Use this model to check the staging checklist and summarize what still needs attention.",
    ...(i === 0 && { efforts }),
  })),
};

export const turn = (n, outcome = "done", details = {}) => ({
  id: `lantern-turn-${n}`, at: recent + n * 60_000, ...(outcome !== "working" && { endedAt: recent + n * 60_000 + 4_200 }),
  asked: n === 1 ? prompt : `Check staging item ${n}.`,
  steps: [
    { kind: "thought", text: "I’ll compare the staging checks with the release checklist." },
    ...(n === 1 ? [
      { kind: "notice", severity: "warning", title: "Skill skipped: lantern-release has invalid metadata.", description: "Fix the frontmatter in its SKILL.md to load it." },
      { kind: "tool", id: "compaction:lantern-1", name: "Compact context", status: "completed", result: "Kept the staging checklist and the open release items." },
      { kind: "tool", id: "edit-notes-1", name: "Edit release notes", toolKind: "edit", status: "completed", paths: [`${workspace}/release-notes.md`], diffs: [{ path: `${workspace}/release-notes.md`, oldText: "Status: pending", newText: "Status: staging verified" }] },
    ] : []),
    { kind: "tool", id: `checklist-${n}`, name: "Read staging checklist", toolKind: "read", status: "completed", paths: [`${workspace}/staging-checklist.txt`], input: `${workspace}/staging-checklist.txt`, result: "Preview deploy verified. Smoke checks passed." },
    { kind: "text", text: n === 1 ? reply : `Staging item ${n} passed.`, ...(n === 1 && { posted: true }) },
  ],
  outcome, ...details,
});
export const fortyTurns = Array.from({ length: 40 }, (_, i) => turn(i + 1));

export const activityFixtures = {
  "activity-overview": {
    turns: [turn(1)],
    recent: [
      { sameChannel: true, root: "a1b2c3d4e5f60718", where: "#lantern-dev", turns: [turn(2, "done", { at: recent - 15 * 60_000, endedAt: recent - 15 * 60_000 + 3_000 })] },
      { key: "release-ops-channel", where: "#release-ops", turns: [turn(3, "done", { at: recent - 90 * 60_000, endedAt: recent - 90 * 60_000 + 2_500 })] },
      { key: "long-channel", where: `#${longChannel}`, turns: [turn(4, "done", { at: recent - 180 * 60_000, endedAt: recent - 180 * 60_000 + 2_000 })] },
    ],
  },
  "activity-one": { turns: [turn(1)] },
  "activity-forty": { turns: fortyTurns },
  "activity-forty-oldest": { turns: fortyTurns },
  "activity-long": { turns: [turn(1, "done", { steps: [{ kind: "tool", id: "long-path", name: longTool, status: "completed", input: longPath, result: `Checked ${longPath}` }] })] },
  "activity-steered": { turns: [turn(1, "done", { steps: [{ kind: "text", text: "Reading the staging checklist." }, { kind: "asked", text: steered }, { kind: "text", text: reply }] })] },
  "activity-stopped": { turns: [turn(1, "stopped", { steps: [] })] },
  "activity-failed": { turns: [turn(1, "failed", { steps: [{ kind: "tool", id: "read", name: "Read staging checklist", status: "failed", result: "The staging checklist could not be read." }] })] },
  "activity-error": { turns: [turn(1, "failed", { error: serverError, steps: [{ kind: "tool", id: "health", name: "Check staging health", toolKind: "execute", status: "failed", result: "HTTP 502 Bad Gateway" }] })] },
  "activity-subagent": { turns: [turn(1, "done", { nativeSessionId: subagentSessionId, context: { used: 4200, size: 128_000 }, steps: [{ kind: "tool", id: "sub-verify", name: "Subagent", toolKind: "other", subagent: true, status: "completed", input: JSON.stringify({ role: subagentRole }, null, 2), result: "Staging verified." }, { kind: "text", text: reply, posted: true }] })] },
  "activity-swarm-long": { turns: [turn(1, "done", { steps: [{ kind: "tool", id: "swarm-add", name: "Swarm", toolKind: "other", swarm: true, status: "completed", input: JSON.stringify({ action: "add", name: longChannel, n: swarmWorkers }, null, 2) }, { kind: "tool", id: "swarm-post", name: swarmPostTitle, toolKind: "other", status: "completed", input: JSON.stringify({ channel: `#${longChannel}`, text: "Check your staging slice." }, null, 2) }, { kind: "text", text: reply, posted: true }] })] },
  "activity-wake-cap": { turns: [turn(1, "done", { asked: wakeLimitPrompt, noAuthor: true, steps: [{ kind: "plan", entries: [{ content: "Poll staging deploy status", status: "completed" }, { content: "Summarize final check", status: "completed" }] }, { kind: "text", text: reply, posted: true }, { kind: "notice", severity: "warning", title: wakeLimitTitle, description: wakeLimitDescription }] })] },
  "activity-reloaded": { turns: [turn(1, "working", { steps: [] })] },
  "activity-missing": { turns: [turn(1)], anotherConversation: true },
};
