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

test("a message written offline is sent on reconnect, and pages show an offline notice", async ({ page, context }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `offline-${nonce}@example.test`;
  await createWorkspaceAs(page, { name: "Offline QA", email: testEmail, workspaceName: `Offline QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");
  await page.goto(`${base}/chat`);
  await expect(shown(page.getByLabel("Message", { exact: true }))).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), undefined, { timeout: 15_000 });

  await context.setOffline(true);
  await shown(page.getByLabel("Message", { exact: true })).fill(`written on the train ${nonce}`);
  await shown(page.getByRole("button", { name: "Send message", exact: true })).click();
  await expect(shown(page.getByText("You're offline. This message will send when you reconnect."))).toBeVisible();
  expect(await db.message.count({ where: { body: { contains: `written on the train ${nonce}` } } })).toBe(0);

  await context.setOffline(false);
  await expect.poll(() => db.message.count({ where: { body: { contains: `written on the train ${nonce}` } } }), { timeout: 15_000 }).toBe(1);
  await expect(shown(page.getByText("You're offline. This message will send when you reconnect."))).toHaveCount(0);

  await context.setOffline(true);
  await page.goto(`${base}/overview`).catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await context.setOffline(false);
});
