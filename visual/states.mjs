import assert from "node:assert/strict";
import creation from "./create.mjs";
import { mentionClover, openChannel, openThread, threadPanel } from "../demo/interact.mjs";
import {
  longCatalog, longChannel, longPath, longProject, longTool, prompt, reply, serverError, steered,
  subagentError, subagentRole, subagentStepText, subagentThinking, subagentToolTitle, swarmAddTitle, swarmPostTitle,
  wakeLimitDescription, wakeLimitPrompt, wakeLimitTitle, workspace,
} from "../demo/visual-data.mjs";
import { copy } from "../src/copy.ts";

const announcement = "The Lantern staging checklist is ready to review.";
const ready = copy.status.ready("1.5.12");
const { labels: label, action, status: signInStatus } = copy.signIn;
const signInLink = `buzz://settings?section=agents&provider=${encodeURIComponent("com.squareup.antigravity/antigravity")}`;
const noSessionHere = copy.activity.noSessionHere(copy.type.title);
const actionTimeout = 12_000;
const panelRoot = '[data-panel-dock]:not([hidden]) [role="tabpanel"] .agy-form';
const activityRoot = (kind) => `[data-panel-dock]:not([hidden]) [data-agy-activity="${kind}"]`;

const text = (scope, value) => scope.getByText(value, { exact: true }).waitFor({ state: "visible" });
const dock = (page) => page.locator("[data-panel-dock]:visible");
const profileForm = (page, name) => dock(page).getByRole("tabpanel", { name, exact: true }).locator(".agy-form");
const activityPanel = (page, kind = "transcript") => dock(page).locator(`[data-agy-activity="${kind}"]:visible`).first();
const showing = (value) => (scope) => scope.getByText(value, { exact: true });
const cloverAnnouncement = (page) => page.locator("[data-message-id]").filter({ hasText: announcement });
const dialogOf = (page) => page.getByRole("dialog", { name: "Antigravity", exact: true });
const button = (s, name) => s.getByRole("button", { name, exact: true });
const combobox = (s, name) => s.getByRole("combobox", { name, exact: true });
const textbox = (s, name) => s.getByRole("textbox", { name, exact: true });
const method = (s) => combobox(s, copy.signIn.method);
const project = (s) => textbox(s, copy.signIn.project.label);
const gcpLocation = (s) => textbox(s, copy.signIn.location.label);
const sections = (s) => s.locator(".agy-section").last();
const workspaceInput = (f) => textbox(f, "Workspace");
const saveButton = (f) => button(dock(f.page()), "Save");
const savingButton = (f) => button(dock(f.page()), "Saving…");
const model = (f) => combobox(f, "Model");
const refreshTranscript = (f) => button(f, "Refresh transcript");
const toolSummary = (f, value) => f.locator('[data-type="tool"] summary').filter({ hasText: value }).first();
const installButton = (d) => button(d, copy.provider.installLabel);
const signIn = (d) => button(d, action.signIn);
const connect = (d) => button(d, action.connect);
const cancel = (d) => button(d, action.cancel);
const signedOut = (id) => signInStatus.signedOut(label[id], id === "oauth-personal" || id === "oauth-business");

const missingInstall = `${copy.provider.installLabel}, attention`;
const signedOutOpening = `${copy.provider.signInLabel}, attention`;
const signedInOpening = "Antigravity, ready";
const installFailed = `${copy.status.failed} ${copy.error.installFailed(1)}`;
const installBinaryMissing = `${copy.status.failed} ${copy.status.notFoundAfterInstall}`;

async function openChoice(trigger) { if ((await trigger.getAttribute("aria-expanded")) === "false") await trigger.click(); }
async function profileTab(page, name) {
  await openChannel(page);
  await button(cloverAnnouncement(page), "View Clover profile").click();
  await dock(page).getByRole("tab", { name, exact: true }).click();
  const root = name === "Activity" ? activityPanel(page, "overview") : profileForm(page, name);
  await root.waitFor({ state: "visible" });
  return root;
}
async function activityFromMessage(page, kind = "overview") {
  await openChannel(page);
  const msg = cloverAnnouncement(page);
  await msg.hover();
  await button(msg, "More message actions").press("Enter");
  await page.getByRole("menuitem", { name: "View activity", exact: true }).click();
  const root = activityPanel(page, kind);
  await root.waitFor({ state: "visible" });
  return root;
}
async function openFirstTranscript(page, panel) {
  await panel.getByRole("button", { name: /^View transcript/ }).first().click();
  const view = activityPanel(page, "transcript");
  await view.waitFor({ state: "visible" });
  return view;
}
async function providerDialog(page, openingName) {
  await button(page, "Your profile").click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await button(settings, "Agent setup").click();
  await button(settings, openingName).click();
  const dialog = dialogOf(page);
  await dialog.getByRole("heading", { name: "Connection" }).waitFor({ state: "visible" });
  return dialog;
}
async function editWorkspace(form) {
  await text(form, ready);
  await workspaceInput(form).fill(`${workspace}/preview`);
  await saveButton(form).waitFor({ state: "visible" });
}
async function failsWith(dialog, message, retry) {
  await text(dialog, message);
  await button(dialog, retry).waitFor();
  assert.equal(await dialog.getByRole("alert").filter({ hasText: message }).count(), 1);
}
async function confirmSignOut(dialog, submit = false) {
  await button(dialog, action.signOut).click();
  await text(dialog, signInStatus.confirmSignOut);
  if (submit) await button(dialog, action.signOut).click();
}

const provider = (name, opening, verify, target) => ({
  name, surface: "page", root: '[role="dialog"] .agy-form', boundary: '[role="dialog"]',
  setup: async ({ page }) => { await verify(await providerDialog(page, opening)); },
  ...(target && { beforeShot: async ({ page }) => { await target(dialogOf(page)).scrollIntoViewIfNeeded(); } }),
});
const connectFails = (name, message) => provider(name, signedOutOpening, async (d) => {
  await connect(d).click();
  await failsWith(d, message, action.retryConnect);
}, sections);
const settings = (name, tab, verify, { target, beforeShot } = {}) => ({
  name, surface: "panel", root: panelRoot,
  setup: async ({ page }) => { await verify(await profileTab(page, tab)); },
  ...((target || beforeShot) && {
    beforeShot: async ({ page }) => { const form = profileForm(page, tab); if (target) await target(form).scrollIntoViewIfNeeded(); await beforeShot?.({ page, form }); },
  }),
});
const settingsRuntime = (name, verify, opts) => settings(name, "Settings", verify, opts);
const settingsMenu = (name, tab, trigger, verify) => ({
  name, surface: "page", root: ".buzz-select-popup",
  setup: async ({ page }) => { const form = await profileTab(page, tab); await openChoice(trigger(form)); await verify({ page, form }); },
  beforeShot: async ({ page }) => { const c = trigger(profileForm(page, tab)); await c.scrollIntoViewIfNeeded(); await openChoice(c); },
});
const providerMenu = (name, opening, verify) => ({
  name, surface: "page", root: ".buzz-select-popup",
  setup: async ({ page }) => { await openChoice(method(await providerDialog(page, opening))); await verify(page); },
  beforeShot: async ({ page }) => { const c = method(dialogOf(page)); await c.scrollIntoViewIfNeeded(); await openChoice(c); },
});
const activity = (name, verify, opts = {}) => {
  const show = opts.transcript !== false, kind = show ? "transcript" : "overview";
  return {
    name, surface: "panel", root: activityRoot(kind),
    setup: async ({ page }) => {
      let panel = await (opts.open ?? ((p) => profileTab(p, "Activity")))(page);
      if (show) { panel = await openFirstTranscript(page, panel); await refreshTranscript(panel).waitFor({ state: "visible" }); }
      await verify(panel);
    },
    ...(opts.target && { beforeShot: async ({ page }) => { await opts.target(activityPanel(page, kind)).scrollIntoViewIfNeeded(); } }),
  };
};
const threadState = (name, published, visible = showing(published)) => ({
  name, surface: "page", root: 'aside[aria-label="Thread"] [data-message-id] [data-highlight-surface]', boundary: "[data-message-id]",
  setup: async ({ page }) => {
    await openChannel(page);
    await mentionClover(page, prompt);
    await page.waitForFunction((body) => {
      const { agentKey, receipts } = globalThis.__AGY_DEMO__;
      return receipts.publications.some((e) => e.content === body && e.pubkey === agentKey && /^[a-f0-9]{128}$/.test(e.sig));
    }, published, { timeout: actionTimeout });
    await openThread(page, prompt);
    await visible(threadPanel(page)).waitFor({ state: "visible" });
  },
  beforeShot: async ({ page }) => { await visible(threadPanel(page)).scrollIntoViewIfNeeded(); },
});

export default [
  ...creation,
  settingsRuntime("settings-checking", (f) => text(f, copy.status.checking), { target: showing(copy.status.checking) }),
  provider("settings-missing", missingInstall, async (d) => { await text(d, copy.status.missing); await installButton(d).waitFor(); await text(d, copy.provider.keys); assert.equal(await method(d).count(), 0); }, showing(copy.status.missing)),
  provider("settings-installing", missingInstall, async (d) => { await installButton(d).click(); await text(d, copy.status.installing); await button(d, copy.provider.cancel).waitFor(); }, showing(copy.status.installing)),
  provider("settings-install-failed", missingInstall, async (d) => { await installButton(d).click(); await text(d, installFailed); await text(d, "The demo installer could not unpack Antigravity."); await button(d, copy.provider.tryAgain).waitFor(); }, showing("The demo installer could not unpack Antigravity.")),
  provider("settings-install-binary-missing", missingInstall, async (d) => { await installButton(d).click(); await text(d, installBinaryMissing); await button(d, copy.provider.tryAgain).waitFor(); }, showing(installBinaryMissing)),
  provider("settings-install-succeeded", missingInstall, async (d) => { await installButton(d).click(); await text(d, ready); await text(d, signedOut("gemini-api-key")); assert.equal(await installButton(d).count(), 0); }, sections),
  provider("settings-outdated", `${copy.provider.updateLabel}, attention`, async (d) => { await text(d, copy.status.outdated("1.5.0")); await button(d, copy.provider.updateLabel).waitFor(); assert.equal(await method(d).count(), 0); }, showing(copy.status.outdated("1.5.0"))),
  provider("update-available", signedInOpening, async (d) => {
    await text(d, ready);
    assert.equal(await button(d, copy.provider.checkAgain).count(), 0);
    await button(d, copy.provider.checkForUpdates).click();
    await text(d, copy.provider.updateAvailable("1.5.15"));
    await text(d, copy.provider.updateLocation);
    await button(d, copy.provider.updateTo("1.5.15")).waitFor();
    assert.equal(await button(d, copy.provider.checkAgain).count(), 0);
    await text(d, signInStatus.signedIn(label["gemini-api-key"]));
  }, showing(copy.provider.updateAvailable("1.5.15"))),
  provider("provider-ready", signedInOpening, async (d) => { await text(d, ready); await text(d, signInStatus.signedIn(label["gemini-api-key"])); }, sections),

  providerMenu("account-method-menu", signedOutOpening, async (page) => {
    const opts = page.getByRole("listbox").getByRole("option");
    await opts.first().waitFor();
    assert.deepEqual(await opts.allInnerTexts(), ["oauth-personal", "oauth-business", "gemini-api-key", "agent-platform"].map((id) => label[id]));
  }),
  provider("account-signed-out-google", signedOutOpening, async (d) => { await text(d, signedOut("oauth-personal")); await text(method(d), label["oauth-personal"]); await signIn(d).waitFor(); assert.equal(await project(d).count(), 0); }, sections),
  provider("account-signed-out-api-key", signedOutOpening, async (d) => { await text(d, signedOut("gemini-api-key")); await text(method(d), label["gemini-api-key"]); await connect(d).waitFor(); assert.equal(await project(d).count(), 0); }, sections),
  provider("account-signed-out-platform", signedOutOpening, async (d) => { await text(d, signedOut("agent-platform")); await text(method(d), label["agent-platform"]); assert.equal(await project(d).inputValue(), "lantern-demo"); assert.equal(await gcpLocation(d).inputValue(), "us-central1"); await connect(d).waitFor(); }, sections),
  provider("account-signed-out-enterprise", signedOutOpening, async (d) => { await text(d, signedOut("oauth-business")); assert.equal(await project(d).inputValue(), "lantern-demo"); await signIn(d).waitFor(); }, sections),
  provider("account-platform-needs-project", signedOutOpening, async (d) => { await connect(d).click(); await failsWith(d, copy.signIn.issue.platform, action.retryConnect); assert.equal(await project(d).getAttribute("aria-invalid"), "true"); assert.equal(await gcpLocation(d).getAttribute("aria-invalid"), "true"); }, sections),
  provider("account-enterprise-needs-project", signedOutOpening, async (d) => { await signIn(d).click(); await failsWith(d, copy.signIn.issue.enterprise, action.retrySignIn); }, sections),
  provider("account-browser", signedOutOpening, async (d) => { await signIn(d).click(); await text(d, signInStatus.browser); await cancel(d).waitFor(); assert.equal(await project(d).isDisabled(), true); }, sections),
  provider("account-browser-google", signedOutOpening, async (d) => { await signIn(d).click(); await text(d, signInStatus.browser); await cancel(d).waitFor(); assert.equal(await project(d).count(), 0); }, sections),
  provider("account-verifying", signedOutOpening, async (d) => { await connect(d).click(); await text(d, signInStatus.verifying); await cancel(d).waitFor(); }, sections),
  provider("account-refreshing", signedInOpening, async (d) => { await button(d, action.refresh).click(); await text(d, signInStatus.verifying); await cancel(d).waitFor(); }, sections),
  connectFails("account-api-key-missing", copy.error.apiKeyMissing),
  connectFails("account-shell-read-failed", copy.error.apiKeyShellFailed),
  connectFails("account-credentials-rejected", copy.signIn.failure.credentialsRejected),
  provider("account-verification-required", signedOutOpening, async (d) => {
    await signIn(d).click();
    await failsWith(d, `${copy.signIn.failure.verificationLabel}${copy.signIn.failure.verificationSuffix}`, action.retrySignIn);
    assert.equal(await d.getByRole("link", { name: copy.signIn.failure.verificationLabel, exact: true }).getAttribute("href"), "https://accounts.google.com/signin/continue?sarp=1&scc=1");
  }, sections),
  connectFails("account-no-models", copy.signIn.noModels),
  connectFails("account-profile-failed", copy.error.profileFailed),
  provider("account-signed-in", signedInOpening, async (d) => { await text(d, signInStatus.signedIn(label["gemini-api-key"])); await button(d, action.refresh).waitFor(); await button(d, action.signOut).waitFor(); assert.equal(await connect(d).count() + (await signIn(d).count()) + (await button(d, action.signInAgain).count()), 0); }, sections),
  provider("account-signed-in-google", signedInOpening, async (d) => { await text(d, signInStatus.signedIn(label["oauth-personal"])); await button(d, action.refresh).waitFor(); await button(d, action.signInAgain).waitFor(); await button(d, action.signOut).waitFor(); assert.equal(await project(d).count(), 0); }, sections),
  provider("account-signed-in-enterprise", signedInOpening, async (d) => { await text(d, signInStatus.signedIn(label["oauth-business"])); await button(d, action.refresh).waitFor(); await button(d, action.signInAgain).waitFor(); await button(d, action.signOut).waitFor(); }, sections),
  provider("account-signed-in-platform", signedInOpening, async (d) => { await text(d, signInStatus.signedIn(label["agent-platform"])); assert.equal(await project(d).inputValue(), "lantern-demo"); await button(d, action.signOut).waitFor(); }, sections),
  provider("account-long-project", signedInOpening, async (d) => { assert.equal(await project(d).inputValue(), longProject); await text(d, signInStatus.signedIn(label["agent-platform"])); }, sections),
  provider("account-sign-out-confirm", signedInOpening, async (d) => { await confirmSignOut(d); await cancel(d).waitFor(); assert.equal(await button(d, action.refresh).count(), 0); }, sections),
  provider("account-signing-out", signedInOpening, async (d) => { await confirmSignOut(d, true); await text(d, signInStatus.signingOut); assert.equal(await cancel(d).count(), 0); }, sections),
  provider("account-logout-unsupported", signedInOpening, async (d) => { await confirmSignOut(d, true); await failsWith(d, copy.signIn.logoutUnsupported, action.retryConnect); }, sections),
  provider("account-signed-out-after-sign-out", signedInOpening, async (d) => { await confirmSignOut(d, true); await text(d, signedOut("gemini-api-key")); await connect(d).waitFor(); }, sections),
  {
    name: "account-from-agent-settings", surface: "page", root: '[role="dialog"] .agy-form', boundary: '[role="dialog"]',
    setup: async ({ page }) => {
      await button(await profileTab(page, "Identity"), copy.model.signIn).click();
      const d = dialogOf(page);
      await d.getByRole("heading", { name: copy.provider.connection }).waitFor({ state: "visible" });
      await text(d, signedOut("gemini-api-key"));
    },
    beforeShot: async ({ page }) => { await sections(dialogOf(page)).scrollIntoViewIfNeeded(); },
  },

  settings("settings-models-signed-in", "Identity", async (f) => { await text(f, copy.model.offered); await text(model(f), copy.defaultLabel); await combobox(f, copy.thinking.title).waitFor(); assert.equal(await button(f, copy.model.signIn).count(), 0); }, { target: model }),
  settings("settings-models-signed-out", "Identity", async (f) => { await text(f, copy.model.signInToLoad); await button(f, copy.model.signIn).waitFor(); await text(model(f), copy.defaultLabel); assert.equal(await combobox(f, copy.thinking.title).count(), 0); }, { target: (f) => button(f, copy.model.signIn) }),
  settings("settings-models-empty", "Identity", async (f) => { await text(model(f), copy.defaultLabel); assert.equal(await combobox(f, copy.thinking.title).count(), 0); assert.equal(await button(f, copy.model.signIn).count(), 0); }, { target: model }),
  settings("settings-models-long", "Identity", async (f) => { await text(f, copy.model.offered); await model(f).click(); await f.page().getByRole("listbox").getByRole("option").filter({ hasText: longCatalog.models[0].label }).click(); await model(f).getByText(longCatalog.models[0].label).waitFor(); }, { target: model }),
  settingsMenu("settings-models-long-open", "Identity", model, async ({ page }) => {
    const list = page.getByRole("listbox");
    await list.waitFor();
    assert.equal(await list.getByRole("option").count(), 41);
    const names = await list.getByRole("option").allInnerTexts();
    assert.ok(names.findIndex((n) => n.startsWith("Lantern Preview 2")) < names.findIndex((n) => n.startsWith("Lantern Preview 10")));
    await page.keyboard.press("End");
    await list.getByRole("option", { name: longCatalog.models[0].label, exact: true }).and(page.locator(":focus")).waitFor({ state: "visible" });
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
  }),
  settingsMenu("settings-models-grouped-open", "Identity", model, async ({ page }) => {
    const list = page.getByRole("listbox");
    await list.waitFor();
    for (const heading of ["Claude", "Gemini", "OpenAI"]) await list.getByText(heading, { exact: true }).waitFor({ state: "visible" });
    const opts = await list.getByRole("option").allInnerTexts();
    assert.ok(opts.findIndex((n) => n.includes("Gemini 2.5 Pro")) < opts.findIndex((n) => n.includes("Gemini 3 Pro")));
    assert.ok(opts.findIndex((n) => n.includes("Gemini 3 Pro")) < opts.findIndex((n) => n.includes("Gemini 10 Preview")));
  }),
  settings("settings-model-unavailable", "Identity", async (f) => { await text(model(f), "lantern-classic (unavailable)"); await text(combobox(f, "Thinking"), "retired (unavailable)"); }, { target: model }),
  settingsRuntime("settings-workspace-invalid", async (f) => { await workspaceInput(f).fill("lantern/relative"); await text(f, "Enter an absolute or ~/… workspace path."); assert.equal(await workspaceInput(f).getAttribute("aria-invalid"), "true"); }, { target: showing("Enter an absolute or ~/… workspace path.") }),
  settingsRuntime("settings-dirty", editWorkspace, { target: saveButton }),
  settingsRuntime("settings-saving", async (f) => { await editWorkspace(f); await saveButton(f).click(); const s = savingButton(f); await s.waitFor({ state: "visible" }); assert.equal(await s.isDisabled(), true); }, { target: savingButton }),
  settingsRuntime("settings-save-failed", async (f) => { await editWorkspace(f); await saveButton(f).click(); await text(f, "Could not save the demo agent settings"); await f.getByRole("alert").waitFor(); assert.equal(await saveButton(f).isEnabled(), true); }, { target: showing("Could not save the demo agent settings") }),
  settingsRuntime("settings-keyboard-focus", async (f) => { await text(f, ready); await workspaceInput(f).waitFor({ state: "visible" }); }, {
    beforeShot: async ({ page, form }) => {
      await workspaceInput(form).focus();
      await page.keyboard.press("Tab");
      assert.equal(await combobox(form, copy.sessions.title).evaluate((el) => document.activeElement === el), true);
    },
  }),

  activity("activity-empty", async (p) => { await text(p, noSessionHere); await text(p, copy.activity.emptyRecent); assert.equal(await p.getByRole("combobox", { name: "Conversation" }).count(), 0); }, { transcript: false }),
  activity("activity-overview", async (p) => {
    await text(p, "This channel"); await text(p, copy.activity.recentConversations);
    await p.getByText("lantern-dev", { exact: true }).first().waitFor({ state: "visible" });
    await p.getByText("release-ops", { exact: true }).first().waitFor({ state: "visible" });
    assert.equal(await p.getByText("#lantern-dev", { exact: true }).count(), 0);
    assert.equal(await p.getByText("#release-ops", { exact: true }).count(), 0);
    await p.getByText(longChannel, { exact: true }).first().waitFor({ state: "visible" });
    assert.equal(await p.getByRole("button", { name: /^View transcript/ }).count(), 4);
    assert.equal(await p.getByRole("combobox", { name: "Conversation" }).count(), 0);
  }, { transcript: false }),
  activity("activity-one", async (f) => {
    await f.locator('header[data-status="completed"]').first().waitFor({ state: "visible" });
    assert.equal(await f.getByRole("article").count(), 1);
    await f.getByText("Mira Solano", { exact: true }).first().waitFor({ state: "visible" });
    await text(f, "I’ll compare the staging checks with the release checklist.");
    const closedClusters = f.locator('details[data-type="cluster"]:not([open]) > summary');
    while (await closedClusters.count() > 0) await closedClusters.first().click();
    await toolSummary(f, /(?:release notes|release-notes\.md)/).click();
    await f.getByText("Status: staging verified").first().waitFor({ state: "visible" });
    await toolSummary(f, /(?:staging checklist|staging-checklist\.txt)/).click();
    await f.locator("pre").getByText(`${workspace}/staging-checklist.txt`, { exact: true }).waitFor({ state: "visible" });
    await f.getByText("Preview deploy verified. Smoke checks passed.").first().waitFor({ state: "visible" });
    const closedPosted = f.locator('details[data-type="message"]:not([open]) > summary').filter({ hasText: "Posted" }).first();
    if (await closedPosted.count() > 0) await closedPosted.click();
    await f.getByText(reply, { exact: true }).last().waitFor({ state: "visible" });
  }, { target: (f) => f.getByText("Preview deploy verified. Smoke checks passed.").first() }),
  activity("activity-forty", async (f) => { await f.getByText("Staging item 40 passed.").first().waitFor({ state: "visible" }); assert.equal(await f.getByRole("article").count(), 40); }, { target: (f) => f.getByText("Staging item 40 passed.").first() }),
  activity("activity-forty-oldest", async (f) => { await f.getByText(prompt).first().waitFor({ state: "visible" }); assert.equal(await f.getByRole("article").count(), 40); }, { target: (f) => f.getByText(prompt).first() }),
  activity("activity-long", async (f) => { await toolSummary(f, longTool).click(); await text(f, longPath); await text(f, `Checked ${longPath}`); }, { target: showing(`Checked ${longPath}`) }),
  activity("activity-steered", async (f) => {
    assert.equal(await f.getByRole("article").count(), 1);
    const closedSteer = f.locator("details:not([open]) > summary").filter({ hasText: steered }).first();
    if (await closedSteer.count() > 0) await closedSteer.click();
    await f.getByText(steered).last().waitFor({ state: "visible" });
    await f.getByText(reply).first().waitFor({ state: "visible" });
  }, { target: (f) => f.getByText(steered).last() }),
  {
    name: "activity-working", surface: "panel", root: activityRoot("transcript"),
    setup: async ({ page }) => {
      await openChannel(page); await mentionClover(page, prompt);
      const overview = await profileTab(page, "Activity");
      await overview.getByText(/Working/).first().waitFor({ state: "visible" });
      const f = await openFirstTranscript(page, overview);
      await refreshTranscript(f).waitFor({ state: "visible" });
      await f.getByText(/Working/).first().waitFor({ state: "visible" });
      await toolSummary(f, /(?:staging checklist|staging-checklist\.txt)/).click();
      await text(f, "Input");
    },
    beforeShot: async ({ page }) => { await toolSummary(activityPanel(page, "transcript"), /(?:staging checklist|staging-checklist\.txt)/).scrollIntoViewIfNeeded(); },
  },
  activity("activity-stopped", async (f) => { await text(f, "Stopped"); await f.getByText(prompt).first().waitFor({ state: "visible" }); }, { target: showing("Stopped") }),
  activity("activity-failed", async (f) => {
    await f.locator("header").getByText("Failed", { exact: true }).waitFor({ state: "visible" });
    const closedTool = f.locator('details[data-type="tool"]:not([open]) > summary').filter({ hasText: /(?:staging checklist|staging-checklist\.txt)/ }).first();
    if (await closedTool.count() > 0) await closedTool.click();
    await f.getByText("The staging checklist could not be read.", { exact: true }).last().waitFor({ state: "visible" });
  }, { target: (f) => f.getByText("The staging checklist could not be read.", { exact: true }).last() }),
  activity("activity-error", async (f) => { await f.locator("header").getByText("Failed", { exact: true }).waitFor({ state: "visible" }); await text(f, serverError); }, { target: showing(serverError) }),
  activity("activity-subagent", async (f) => {
    const parent = toolSummary(f, `Subagent: ${subagentRole}`);
    await parent.waitFor({ state: "visible" }); await parent.click();
    await f.locator('[data-type="tool"] details[data-status="terminated"] > summary').filter({ hasText: subagentToolTitle }).first().click();
    for (const s of [subagentStepText, subagentThinking, subagentError, copy.activity.compaction, copy.activity.systemMessage]) await f.getByText(s).first().waitFor({ state: "visible" });
  }, { target: (f) => f.getByText(subagentError).first() }),
  activity("activity-swarm-long", async (f) => { await toolSummary(f, swarmAddTitle).waitFor({ state: "visible" }); await toolSummary(f, swarmPostTitle).waitFor({ state: "visible" }); }, { target: (f) => f.getByText(swarmAddTitle).first() }),
  activity("activity-wake-cap", async (f) => {
    await f.getByText(wakeLimitPrompt).first().waitFor({ state: "visible" });
    const closedPlan = f.locator("details:not([open]) > summary").filter({ hasText: "Plan" }).first();
    if (await closedPlan.count() > 0) await closedPlan.click();
    const closedNotice = f.locator("details:not([open]) > summary").filter({ hasText: wakeLimitTitle }).first();
    if (await closedNotice.count() > 0) await closedNotice.click();
    await f.getByText(wakeLimitDescription).first().waitFor({ state: "visible" });
  }, { target: (f) => f.getByText(wakeLimitDescription).first() }),
  activity("activity-reloaded", (f) => text(f, "Status unknown"), { target: showing("Status unknown") }),
  activity("activity-missing", async (p) => { await text(p, noSessionHere); await p.getByText("Earlier Lantern checklist").first().waitFor({ state: "visible" }); assert.equal(await p.getByRole("article").count(), 0); }, { open: activityFromMessage, transcript: false, target: showing(noSessionHere) }),
  threadState("thread-reply", reply),
  threadState("thread-sign-in-required", copy.error.withSettingsLink(copy.error.signInRequired, signInLink), (p) => p.getByText(copy.provider.signInLabel, { exact: true })),
].map((state) => ({ ...state, setup: async (ctx) => { ctx.page.setDefaultTimeout(actionTimeout); await state.setup(ctx); } }));
