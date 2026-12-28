import { copy } from "../src/copy.ts";
import { mentionClover, openAgent, openChannel, openThread } from "./interact.mjs";

const checklistReply = "Lantern checks passed. The staging checklist is ready.";
const skillReply = "Lantern check complete. Receipt: LANTERN-READY-042.";
const btn = (s, name) => s.getByRole("button", { name, exact: true });
const cb = (s, name) => s.getByRole("combobox", { name, exact: true });
const opt = (page, name) => page.getByRole("option", { name, exact: true });

export default async function ({ page, demo }) {
  await demo.captionPosition("top");
  await demo.title("Antigravity in Buzz", "First-class local coding agent for your conversations", 1000);

  demo.chapter("Create & sign in once");
  await demo.openPage("Agents");
  await demo.click(page.getByText("Create your first agent", { exact: true }));
  const create = page.getByRole("dialog", { name: "Create agent", exact: true });
  await create.waitFor();
  const harness = cb(create, "Harness");
  if (!(await harness.isVisible())) {
    await demo.click(cb(create, "AI setup"));
    await demo.click(page.getByRole("option", { name: /^Custom\b/ }));
  }
  await demo.click(harness);
  await demo.click(opt(page, "Antigravity"));
  await demo.type(create.getByRole("textbox", { name: "Name", exact: true }), "Clover");
  await demo.type(create.getByRole("textbox", { name: /^Instructions\b/ }), "Check the Lantern staging checklist and keep answers short.");
  await demo.click(create.getByRole("textbox", { name: "Workspace", exact: true }), { after: 120 });
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("/Users/mira/lantern", { delay: 18 });
  await demo.click(btn(create, copy.model.signIn));
  const signIn = page.getByRole("dialog", { name: copy.provider.signInLabel, exact: true });
  await signIn.waitFor();
  await page.evaluate(() => document.documentElement.style.setProperty("--caption-top", "56px"));
  await demo.caption("Sign in once. Every Antigravity agent shares credentials and models.", 0);
  await demo.click(cb(signIn, copy.signIn.method));
  await demo.click(opt(page, copy.signIn.labels["gemini-api-key"]));
  await demo.click(btn(signIn, copy.signIn.action.connect));
  await signIn.waitFor({ state: "detached" });
  await demo.hideCaption();
  await demo.captionPosition("top");
  await demo.click(cb(create, "Model")); await demo.click(opt(page, "Lantern Pro"));
  await demo.click(cb(create, "Thinking")); await demo.click(opt(page, "High"));
  await demo.click(btn(create, "Create agent"));
  await create.waitFor({ state: "hidden" });

  demo.chapter("Mention Clover & run a skill");
  await openChannel(page, "lantern-dev", { demo });
  const prompt = "Check the Lantern staging checklist.";
  await mentionClover(page, prompt, { demo });
  const thread = await openThread(page, prompt, { demo });
  await thread.getByText(checklistReply, { exact: true }).waitFor();
  await demo.caption("Simulated Antigravity output. Clover checks the workspace, runs a subagent, and replies.", 1100);
  await demo.hideCaption();

  const reply = thread.getByRole("textbox", { name: "Reply to thread", exact: true });
  if (/@\s*Clover\b/.test(await reply.innerText())) { await demo.click(reply, { after: 120 }); await page.keyboard.press("End"); }
  else await mentionClover(page, "", { demo, composer: reply, submit: false });
  await page.keyboard.type(" /lantern", { delay: 28 });
  const skill = opt(page, "lantern-check");
  await skill.waitFor();
  await demo.caption("Type / to pick a skill from Antigravity's skill folders.", 900);
  await demo.click(skill);
  const receiptRequest = "Return the staging receipt.";
  await page.keyboard.type(` ${receiptRequest}`, { delay: 18 });
  await demo.press("Enter", 250);
  const sent = thread.locator("[data-message-id]").filter({ hasText: receiptRequest });
  await sent.waitFor();
  if (await sent.locator('[data-mention-kind="agent"]').filter({ hasText: /^Clover$/ }).count() !== 1) throw new Error("The skill request must mention Clover once");
  await thread.getByText(skillReply, { exact: true }).waitFor();
  await demo.caption("Clover reads the selected skill and returns the receipt.", 1000);
  await demo.hideCaption();

  demo.chapter("Inspect native Activity & updates");
  const agent = await openAgent(page, { demo });
  await demo.click(agent.getByRole("tab", { name: "Activity", exact: true }));
  const overview = agent.locator('[data-agy-activity="overview"]').first();
  await overview.waitFor({ state: "visible" });
  await demo.click(overview.getByRole("button", { name: /^View transcript/ }).first());
  const activity = agent.locator('[data-agy-activity="transcript"]:visible').first();
  await btn(activity, "Refresh transcript").waitFor();

  const closedClusters = activity.locator('details[data-type="cluster"]:not([open]) > summary');
  while (await closedClusters.count() > 0) await demo.click(closedClusters.first());
  for (const label of [/(?:lantern-verify --staging|release-notes\.md)/, "Subagent: Checklist verifier"]) {
    const sum = activity.locator('[data-type="tool"] summary').filter({ hasText: label }).first();
    await sum.waitFor(); await demo.click(sum);
  }
  for (const label of ["Check preview health", copy.activity.compaction, copy.activity.systemMessage]) {
    await activity.getByText(label).first().waitFor({ state: "visible" });
  }
  const receiptSum = activity.locator("summary").filter({ hasText: /(?:Lantern check receipt|staging-receipt\.txt)/ }).first();
  await receiptSum.waitFor(); await demo.click(receiptSum);
  const receipt = activity.locator("details[open] pre").filter({ hasText: "LANTERN-READY-042" });
  await receipt.scrollIntoViewIfNeeded();
  if (!(await receipt.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }))) throw new Error("The expanded receipt must be in view");
  await demo.pause(200);
  demo.poster();
  await demo.caption("Activity shows diffs, tool summaries, subagent steps, and receipts.", 1800);
  await demo.hideCaption();

  await demo.click(btn(page, "Your profile"));
  await demo.click(page.getByRole("menuitem", { name: "Settings", exact: true }));
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await demo.click(btn(settings, "Agent setup"));
  await demo.click(btn(settings, "Antigravity, ready"));
  const provider = page.getByRole("dialog", { name: "Antigravity", exact: true });
  await demo.click(btn(provider, copy.provider.checkForUpdates));
  await btn(provider, copy.provider.updateTo("1.5.15")).waitFor();
  await demo.caption("Check for Antigravity updates in-app without interrupting sign-in.", 1500);
  await demo.hideCaption();

  const missing = await page.evaluate((replies) => {
    const { agentKey, receipts, skill } = globalThis.__AGY_DEMO__;
    const allowed = receipts.permissions.some(({ title, outcome }) => title === "Read staging checklist" && outcome?.outcome === "selected" && ["read-once", "read-always"].includes(outcome.optionId));
    const published = replies.every((r) => receipts.publications.some(({ pubkey, sig, content }) => pubkey === agentKey && sig?.length === 128 && content === r));
    return [
      ["Gemini API key authentication", receipts.authenticated.includes("gemini-api-key")],
      ["automatically approved staging read", allowed],
      ["skill chip in the ACP prompt", receipts.skillPaths.includes(skill.path)],
      ["Clover's two signed replies", published],
    ].filter(([, ok]) => !ok).map(([n]) => n);
  }, [checklistReply, skillReply]);
  if (missing.length) throw new Error(`Missing demo evidence: ${missing.join(", ")}`);
}
