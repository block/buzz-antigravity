export const channelComposer = (page) => page.getByRole("textbox", { name: "Message #lantern-dev", exact: true });
export const threadPanel = (page) => page.getByRole("complementary", { name: "Thread", exact: true });

function click(target, demo) {
  return demo ? demo.click(target) : target.click();
}

export async function openChannel(page, name = "lantern-dev", { demo } = {}) {
  if (demo) await demo.openChannel(name);
  else await page.getByText(name, { exact: true }).first().click();
}

export async function openAgent(page, { demo, name = "Clover" } = {}) {
  if (demo) await demo.openPage("Agents");
  else {
    const entry = page.getByRole("tab", { name: "Agents", exact: true })
      .or(page.getByRole("button", { name: "Agents", exact: true }));
    await entry.filter({ visible: true }).first().click();
  }
  const profile = page.getByRole("region", { name: "Agent profile", exact: true });
  if (!(await profile.isVisible())) {
    await click(page.getByRole("button", { name: `Actions for ${name}`, exact: true }), demo);
    await click(page.getByRole("menuitem", { name: "Open settings", exact: true }), demo);
  }
  await profile.waitFor();
  return profile;
}

export async function mentionClover(page, text, { demo, composer = channelComposer(page), submit = true } = {}) {
  if (demo) await demo.type(composer, "@Clo");
  else {
    await composer.focus();
    await page.keyboard.type("@Clo");
  }
  await click(page.getByRole("option", { name: /^Clover\b/ }), demo);
  if (text) await page.keyboard.type(` ${text}`, { delay: demo ? 24 : 0 });
  if (submit) await page.keyboard.press("Enter");
}

export async function openThread(page, prompt, { demo, replied = true } = {}) {
  const message = page.locator("[data-message-id]").filter({ hasText: prompt }).first();
  if (replied) {
    const thread = message.getByRole("button", { name: /^View thread: \d+ repl/ });
    await click(thread, demo);
  } else {
    await message.hover();
    await click(message.getByRole("button", { name: "Reply", exact: true }), demo);
  }
  const panel = threadPanel(page);
  await panel.waitFor();
  return panel;
}
