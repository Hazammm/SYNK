import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createWorkspaceAs } from "./onboard";

// The panel itself, without calling the model: conversations with a real model are
// covered by the integration tests and the agent service's own tests.
test("Synk AI panel: opens on any screen, needs a workspace, and closes with Escape", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));

  await createWorkspaceAs(page, {
    name: "Agent QA",
    email: `agent-${nonce}@example.test`,
    workspaceName: `Agent QA ${nonce}`,
  });

  const launcher = page.getByRole("button", { name: "Synk AI", exact: true });
  await launcher.click();
  const panel = page.getByRole("complementary", { name: "Synk AI assistant" });
  await expect(panel.getByRole("textbox", { name: "Message Synk AI" })).toBeVisible();
  await panel.getByRole("button", { name: "Close Synk AI" }).click();
  await expect(panel).toHaveCount(0);

  // The same launcher is on the board, and a suggestion fills the message box without sending.
  await page.goto("/board");
  await page.getByRole("button", { name: "Synk AI", exact: true }).click();
  const box = panel.getByRole("textbox", { name: "Message Synk AI" });
  await expect(box).toBeFocused();
  await expect(panel.getByRole("button", { name: "Send message" })).toBeDisabled();
  await panel.getByRole("button", { name: "What is assigned to me?" }).click();
  await expect(box).toHaveValue("What is assigned to me?");
  await expect(panel.getByRole("button", { name: "Send message" })).toBeEnabled();
  await expect(panel.getByRole("button", { name: "History" })).toBeDisabled(); // no conversations yet

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Synk AI", exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

// The reply is faked at the network so this checks the rendering, not the model.
test("Synk AI replies are shown as Markdown, with ticket links and no raw HTML", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  await createWorkspaceAs(page, { name: "Markdown QA", email: `agent-md-${nonce}@example.test`, workspaceName: `Markdown QA ${nonce}` });
  const reply = [
    "**Done.** Here is what I found:",
    "",
    "- SYN-12 is **In Progress**",
    "- SYN-13 is finished",
    "",
    "| Key | Status |",
    "|---|---|",
    "| SYN-12 | In Progress |",
    "",
    "Run `npm test`, then read the [guide](https://example.com/guide).",
    "",
    "<script>window.hacked = true</script>",
  ].join("\n");
  const now = new Date().toISOString();
  await page.route("**/api/ai-agent/chat", route => route.fulfill({ json: {
    conversation: { id: "c1", workspaceId: "w", title: "Status", updatedAt: now },
    messages: [
      { id: "m1", role: "USER", body: "Status?", createdAt: now, actions: [], pending: null },
      { id: "m2", role: "ASSISTANT", body: reply, createdAt: now, actions: [], pending: null },
    ],
    resolved: null,
  } }));

  await page.getByRole("button", { name: "Synk AI", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Synk AI assistant" });
  await panel.getByRole("textbox", { name: "Message Synk AI" }).fill("Status?");
  await panel.getByRole("button", { name: "Send message" }).click();

  await expect(panel.locator("strong").filter({ hasText: "Done." })).toBeVisible();
  await expect(panel.getByRole("listitem").filter({ hasText: "SYN-13 is finished" })).toBeVisible();
  await expect(panel.getByRole("table").getByRole("cell", { name: "In Progress" })).toBeVisible();
  await expect(panel.locator("code").filter({ hasText: "npm test" })).toBeVisible();
  await expect(panel.getByRole("link", { name: "SYN-12" }).first()).toHaveAttribute("href", /\/tickets\/SYN-12\?workspaceId=/);
  await expect(panel.getByRole("link", { name: "guide" })).toHaveAttribute("target", "_blank");
  expect(await panel.locator("script").count()).toBe(0);
  await expect(panel.getByText("window.hacked")).toHaveCount(0); // raw HTML is dropped, not shown
  expect(await page.evaluate(() => (window as unknown as { hacked?: boolean }).hacked)).toBeUndefined();
});
