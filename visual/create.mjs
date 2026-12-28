import assert from "node:assert/strict";
import { copy } from "../src/copy.ts";

const form = '[role="dialog"] form[aria-label="New agent"]';
const root = `${form} :is(.agy-form, .agy-actions, [role="combobox"][aria-label="Model"], [role="combobox"][aria-label="Thinking"])`;
const signInRoot = '[role="dialog"] .agy-form';
const signInBoundary = '[role="dialog"]';
const createDialog = (page) => page.getByRole("dialog", { name: "Create agent", exact: true });
const button = (d, name) => d.getByRole("button", { name, exact: true });
const install = (d) => button(d, "Install Antigravity");
const signInLink = (d) => button(d, copy.model.signIn);
const signInDialog = (page) => page.getByRole("dialog", { name: copy.provider.signInLabel, exact: true });
const instructions = (d) => d.getByRole("textbox", { name: /^Instructions\b/ });
const combobox = (d, name) => d.getByRole("combobox", { name, exact: true });
const method = (d) => combobox(d, copy.signIn.method);
const text = (scope, value) => scope.getByText(value, { exact: true }).waitFor({ state: "visible" });
const center = (control) => control.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));

const draft = { name: "Lumen", instructions: "Keep answers short. Check the Lantern staging checklist before every release." };
const longInstructions = Array.from({ length: 5 }, (_, i) =>
  `Paragraph ${i + 1}. Review the Lantern staging checklist, compare it with the release notes, and report anything that still needs attention before the walkthrough. Keep every answer short and name the file you read.`).join("\n\n");

async function openCreate(page, fill = false) {
  await page.getByRole("tab", { name: "Agents", exact: true }).or(page.getByRole("button", { name: "Agents", exact: true })).filter({ visible: true }).first().click();
  await button(page, "New agent").click();
  await page.getByRole("menuitem", { name: "Create a new agent", exact: true }).click();
  const dialog = createDialog(page);
  await dialog.waitFor({ state: "visible" });
  const harness = combobox(dialog, "Harness");
  if (!(await harness.isVisible())) {
    await combobox(dialog, "AI setup").click();
    await page.getByRole("option", { name: /^Custom\b/ }).click();
  }
  await harness.click();
  await page.getByRole("option", { name: "Antigravity", exact: true }).click();
  await harness.getByText("Antigravity", { exact: true }).waitFor();
  if (fill) {
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Lumen");
    await dialog.getByRole("textbox", { name: "Workspace", exact: true }).fill("/Users/mira/lantern");
  }
  return dialog;
}

async function expectInstructions(dialog) {
  const field = instructions(dialog);
  await field.waitFor({ state: "visible" });
  assert.equal(await field.getAttribute("placeholder"), copy.instructions.placeholder);
  await dialog.getByText(copy.instructions.optional, { exact: true }).waitFor();
  assert.equal(await field.getAttribute("rows"), "4");
  return field;
}

async function openSignIn(page) {
  const dialog = await openCreate(page, true);
  await instructions(dialog).fill(draft.instructions);
  await button(dialog, copy.model.signIn).click();
  const sign = signInDialog(page);
  await sign.getByRole("heading", { name: copy.provider.connection }).waitFor({ state: "visible" });
  assert.equal(await sign.evaluate((el) => el.getAttribute("aria-modal") === "true" || el.matches("dialog[open]:modal")), true);
  return { dialog, sign };
}

const createState = (name, setup, shot) => ({ name, surface: "page", root, boundary: '[role="dialog"]', setup, beforeShot: ({ page }) => center(shot(createDialog(page))) });
const signInState = (name, setup, overrides = {}) => ({ name, surface: "page", root: signInRoot, boundary: signInBoundary, ...overrides, setup });

export default [
  createState("create-missing", async ({ page }) => {
    const dialog = await openCreate(page);
    await dialog.getByText(copy.status.missing, { exact: true }).waitFor();
    await dialog.getByText(copy.create.inlineMissing, { exact: true }).waitFor();
    await install(dialog).waitFor();
    await expectInstructions(dialog);
    assert.equal(await combobox(dialog, "Model").count(), 0);
    assert.equal(await signInLink(dialog).count(), 0);
  }, install),
  createState("create-signed-out", async ({ page }) => {
    const dialog = await openCreate(page, true);
    await dialog.getByText(copy.model.signInToLoad, { exact: true }).waitFor();
    await signInLink(dialog).waitFor();
    assert.equal(await (await expectInstructions(dialog)).inputValue(), "");
    assert.equal(await combobox(dialog, "Model").count(), 0);
  }, signInLink),
  createState("create-signed-in", async ({ page }) => {
    const dialog = await openCreate(page, true);
    await combobox(dialog, "Model").getByText(copy.defaultLabel, { exact: true }).waitFor();
    assert.equal(await (await expectInstructions(dialog)).inputValue(), "");
    assert.equal(await combobox(dialog, "Thinking").isDisabled(), false);
    assert.equal(await signInLink(dialog).count(), 0);
  }, (d) => combobox(d, "Model")),
  createState("create-instructions-long", async ({ page }) => {
    const dialog = await openCreate(page, true);
    await combobox(dialog, "Model").getByText(copy.defaultLabel, { exact: true }).waitFor();
    const field = await expectInstructions(dialog);
    await field.fill(longInstructions);
    assert.equal(await field.inputValue(), longInstructions);
    assert.equal(await field.evaluate((el) => el.scrollHeight > el.clientHeight), true);
  }, instructions),
  signInState("create-sign-in-dialog", async ({ page }) => {
    const { sign } = await openSignIn(page);
    await text(method(sign), copy.signIn.labels["gemini-api-key"]);
    await button(sign, copy.signIn.action.connect).waitFor();
    assert.equal(await page.locator('form[aria-label="New agent"] textarea[aria-label="Instructions"]').inputValue(), draft.instructions);
  }),
  signInState("create-sign-in-dialog-method-menu", async ({ page }) => {
    const { sign } = await openSignIn(page);
    await method(sign).click();
    const options = page.getByRole("listbox").getByRole("option");
    await options.first().waitFor();
    assert.deepEqual(await options.allInnerTexts(), ["oauth-personal", "oauth-business", "gemini-api-key", "agent-platform"].map((id) => copy.signIn.labels[id]));
    const last = options.last();
    assert.equal(await last.evaluate((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2)?.closest('[role="option"]') === el;
    }), true);
  }, { root: ".buzz-select-popup", boundary: undefined }),
  signInState("create-sign-in-dialog-api-key-missing", async ({ page }) => {
    const { sign } = await openSignIn(page);
    await text(method(sign), copy.signIn.labels["gemini-api-key"]);
    await button(sign, copy.signIn.action.connect).click();
    await text(sign, copy.error.apiKeyMissing);
    await button(sign, copy.signIn.action.retryConnect).waitFor();
  }),
];
