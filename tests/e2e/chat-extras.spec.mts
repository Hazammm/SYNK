import { test, expect, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");
let testEmail = "";
// Next.js keeps the previous channel's page mounted but hidden, so page-level lookups must skip hidden copies.
const shown = (locator: Locator) => locator.filter({ visible: true });

test.afterEach(async () => {
  const user = testEmail ? await db.user.findUnique({ where: { email: testEmail }, select: { id: true } }) : null;
  if (user) {
    const workspaces = (await db.workspace.findMany({ where: { createdById: user.id }, select: { id: true } })).map(workspace => workspace.id);
    await db.channel.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});

test("forward a message, keep a draft, star a channel and use slash commands", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `extras-${nonce}@example.test`;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await createWorkspaceAs(page, { name: "Extras QA", email: testEmail, workspaceName: `Extras QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");
  const workspaceId = base.split("/")[2];
  const created = await page.request.post(`/api/workspaces/${workspaceId}/channels`, { data: { name: `random-${nonce}`, type: "PUBLIC" }, headers: { Origin: new URL(page.url()).origin } });
  expect(created.ok()).toBe(true);

  // Send a message in #general and forward it to the new channel.
  await page.goto(`${base}/chat`);
  const log = shown(page.getByRole("log", { name: "Channel messages" }));
  await expect(log).toHaveAttribute("aria-busy", "false");
  const composer = shown(page.getByLabel("Message", { exact: true }));
  await composer.fill(`Release notes ${nonce}`);
  await shown(page.getByRole("button", { name: "Send message", exact: true })).click();
  const message = log.locator("article").filter({ hasText: `Release notes ${nonce}` });
  await expect(message).toBeVisible();
  await message.hover();
  await message.getByRole("button", { name: "Forward message" }).click();
  const picker = page.getByRole("dialog", { name: "Forward message" });
  await picker.getByLabel("Find a conversation").fill(`random-${nonce}`);
  await picker.getByRole("button", { name: "Send" }).click();
  await expect(message.getByRole("status")).toHaveText(`Forwarded to #random-${nonce}.`);
  await shown(page.getByRole("button", { name: new RegExp(`random-${nonce}`) })).first().click();
  await expect(log.getByText("Forwarded from #general")).toBeVisible();

  // Star it: it moves to the Starred section.
  // Opening a channel briefly leaves a hidden copy of the page behind, and a click keeps waiting on the element it
  // first found. So retry the whole click: each try looks for the visible star button in #random's region again.
  const random = page.getByRole("region", { name: `Channel random-${nonce}` });
  await expect(async () => {
    await shown(random.getByRole("button", { name: "Add to Starred" })).click({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(shown(random.getByRole("button", { name: "Remove from Starred" }))).toBeVisible();
  await expect(shown(page.getByRole("button", { name: "Starred", exact: true })).first()).toBeVisible(); // the section heading

  // Leave a draft, open the Drafts view, and come back to it.
  const saved = page.waitForResponse(response => response.url().includes("/draft") && response.request().method() === "PUT");
  await composer.fill(`Unsent idea ${nonce}`);
  await saved;
  await shown(page.getByRole("button", { name: "Drafts", exact: true })).click();
  const drafts = page.getByRole("region", { name: "Drafts" });
  await expect(drafts.getByText(`Unsent idea ${nonce}`)).toBeVisible();
  await drafts.getByRole("button", { name: new RegExp(`^#random-${nonce}`) }).click();
  await expect(composer).toHaveText(`Unsent idea ${nonce}`);

  // Slash commands: set a status, then mute and unmute the channel. The composer waits for the history to load.
  await expect(log).toHaveAttribute("aria-busy", "false");
  await composer.fill("/status 🎉 Launch day");
  await composer.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Status updated." })).toBeVisible();
  await composer.fill("/mute");
  await composer.press("Enter");
  await expect(shown(random.getByRole("button", { name: "Unmute conversation" }))).toBeVisible();
  await composer.fill("/unmute");
  await composer.press("Enter");
  await expect(shown(random.getByRole("button", { name: "Mute conversation" }))).toBeVisible();

  expect(errors).toEqual([]);
});
