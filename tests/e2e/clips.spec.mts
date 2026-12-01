import { test, expect, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");

// Chromium's fake microphone stands in for a real one.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }, permissions: ["microphone", "camera"] });
let testEmail = "";
const shown = (locator: Locator) => locator.filter({ visible: true });

test.afterEach(async () => {
  const user = testEmail ? await db.user.findUnique({ where: { email: testEmail }, select: { id: true } }) : null;
  if (user) {
    const workspaces = (await db.workspace.findMany({ where: { createdById: user.id }, select: { id: true } })).map(workspace => workspace.id);
    await db.attachment.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.channel.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});

test("record an audio clip, send it, and play it in the message", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `clips-${nonce}@example.test`;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await createWorkspaceAs(page, { name: "Clips QA", email: testEmail, workspaceName: `Clips QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");
  await page.goto(`${base}/chat`);
  await expect(shown(page.getByLabel("Message", { exact: true }))).toBeVisible({ timeout: 30_000 });

  await shown(page.getByRole("button", { name: "Attach file" })).click();
  await page.getByRole("menuitem", { name: "Record an audio clip" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Recording audio clip" })).toBeVisible();
  await page.waitForTimeout(2_000);
  await page.getByRole("button", { name: "Stop and attach" }).click();
  await expect(page.getByText(/^audio-clip-.*\.webm$/)).toBeVisible({ timeout: 15_000 }); // staged under the composer

  await shown(page.getByLabel("Message", { exact: true })).fill(`Voice note ${nonce}`);
  await shown(page.getByRole("button", { name: "Send message", exact: true })).click();
  const message = shown(page.getByRole("log", { name: "Channel messages" })).locator("article").filter({ hasText: `Voice note ${nonce}` });
  const player = message.locator("audio");
  await expect(player).toBeVisible();
  const response = await page.request.get((await player.getAttribute("src"))!);
  expect(response.headers()["content-type"]).toBe("audio/webm");
  expect(response.headers()["content-disposition"]).toMatch(/^inline/);
  expect((await response.body()).length).toBeGreaterThan(1_000);
  expect(errors).toEqual([]);
});
