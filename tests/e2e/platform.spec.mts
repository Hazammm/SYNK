import { test, expect, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");
let testEmail = "";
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

test("an admin creates an API token on the Apps page and posts with it", async ({ page, playwright }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `platform-${nonce}@example.test`;
  await createWorkspaceAs(page, { name: "Platform QA", email: testEmail, workspaceName: `Platform QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");

  await page.goto(`${base}/apps`);
  await expect(page.getByRole("list", { name: "App directory" })).toBeVisible();
  await page.getByLabel("Token name").fill("Deploy bot");
  await page.getByRole("button", { name: "Create token" }).click();
  const token = (await page.locator("code").filter({ hasText: /^synk_/ }).textContent())!.trim();
  await expect(page.getByRole("list", { name: "API tokens" }).getByText("Deploy bot")).toBeVisible();

  // A script outside the browser, with only the token.
  const script = await playwright.request.newContext({ baseURL: new URL(page.url()).origin });
  const channels = await (await script.get("/api/v1/channels", { headers: { Authorization: `Bearer ${token}` } })).json();
  const general = channels.channels.find((channel: { name: string }) => channel.name === "general");
  const posted = await script.post("/api/v1/messages", { headers: { Authorization: `Bearer ${token}` }, data: { channelId: general.id, text: `Deployed ${nonce}` } });
  expect(posted.status()).toBe(201);
  await script.dispose();

  // A workflow rule: when #general says "incident", post a note in #general.
  const rules = page.locator("form").filter({ has: page.getByRole("button", { name: "Add rule" }) });
  await rules.getByLabel("Name").fill("Incident note");
  await rules.getByLabel("Channel to watch").selectOption({ label: "#general" });
  await rules.getByLabel("contains the word").fill("incident");
  await rules.getByLabel("Channel to post in").selectOption({ label: "#general" });
  await rules.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByRole("list", { name: "Workflow rules" }).getByText("Incident note")).toBeVisible();

  await page.goto(`${base}/chat`);
  const log = shown(page.getByRole("log", { name: "Channel messages" }));
  const message = log.locator("article").filter({ hasText: `Deployed ${nonce}` });
  await expect(message.getByText("via Deploy bot")).toBeVisible();
  await shown(page.getByLabel("Message", { exact: true })).fill(`incident on staging ${nonce}`);
  await shown(page.getByRole("button", { name: "Send message", exact: true })).click();
  await expect(log.locator("article").filter({ hasText: `Platform QA said: incident on staging ${nonce}` }).getByText("via Workflow")).toBeVisible({ timeout: 15_000 });
});
