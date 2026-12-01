import { test, expect, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs, finishProfileSetup } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");
const { createInviteToken, hashInviteToken } = await import("../../src/lib/invite-token");

// Chromium's fake camera and microphone stand in for real devices; no permission prompt is shown.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
const emails: string[] = [];
const shown = (locator: Locator) => locator.filter({ visible: true });

test.afterEach(async () => {
  const users = await db.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const workspaces = (await db.workspace.findMany({ where: { createdById: { in: users.map(user => user.id) } }, select: { id: true } })).map(workspace => workspace.id);
  await db.channel.deleteMany({ where: { workspaceId: { in: workspaces } } });
  await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
  await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
  await db.$disconnect();
});

test("two people in a huddle see each other's camera", async ({ browser }) => {
  const nonce = randomUUID().slice(0, 8);
  const adminEmail = `huddle-admin-${nonce}@example.test`, memberEmail = `huddle-member-${nonce}@example.test`;
  emails.push(adminEmail, memberEmail);
  const permissions = ["microphone", "camera"];
  const adminContext = await browser.newContext({ permissions });
  const memberContext = await browser.newContext({ permissions });
  const admin = await adminContext.newPage(), member = await memberContext.newPage();
  const errors: string[] = [];
  for (const page of [admin, member]) page.on("pageerror", error => errors.push(error.message));
  try {
    await createWorkspaceAs(admin, { name: "Huddle Admin", email: adminEmail, workspaceName: `Huddle QA ${nonce}` });
    const workspaceId = new URL(admin.url()).pathname.split("/")[2];
    const adminUser = await db.user.findFirstOrThrow({ where: { email: adminEmail }, select: { id: true } });
    const token = createInviteToken();
    await db.invite.create({ data: { workspaceId, email: memberEmail, tokenHash: hashInviteToken(token), expiresAt: new Date(Date.now() + 86_400_000), invitedById: adminUser.id } });
    await member.goto(`/join/${token}`);
    await member.getByLabel("Full name").fill("Huddle Member");
    await member.getByLabel("Password", { exact: true }).fill("QA-secret-very-long-123!");
    await member.getByRole("button", { name: "Join workspace", exact: true }).click();
    await finishProfileSetup(member);
    await expect(member).toHaveURL(/\/w\/[^/]+\/(?:overview|settings)/, { timeout: 60_000 }); // the profile setup is saved

    await member.goto(`/w/${workspaceId}/chat`);
    await shown(member.getByRole("button", { name: "Join channel" })).click(); // invited people join #general themselves
    for (const page of [admin, member]) {
      await page.goto(`/w/${workspaceId}/chat`);
      await expect(shown(page.getByLabel("Message", { exact: true }))).toBeVisible({ timeout: 30_000 }); // an empty channel has no message list yet
    }
    await shown(admin.getByRole("button", { name: "Start huddle" })).click();
    await expect(admin.getByRole("button", { name: "Leave huddle" })).toBeVisible();
    await shown(member.getByRole("button", { name: "Join huddle" })).click();
    await expect(member.getByRole("button", { name: "Leave huddle" })).toBeVisible();

    // The admin turns the camera on: a preview for them, and a live video tile for the member.
    await admin.getByRole("button", { name: "Turn camera on" }).click();
    await expect(admin.getByRole("figure").filter({ hasText: "You" })).toBeVisible();
    const remote = member.getByRole("figure").filter({ hasText: "Huddle Admin" });
    await expect(remote).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => remote.locator("video").evaluate(video => (video as HTMLVideoElement).videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);

    // Turning it off removes the tile on both sides.
    await admin.getByRole("button", { name: "Turn camera off" }).click();
    await expect(admin.getByRole("figure").filter({ hasText: "You" })).toHaveCount(0);
    await expect(remote).toHaveCount(0, { timeout: 30_000 });
    expect(errors).toEqual([]);
  } finally {
    await adminContext.close();
    await memberContext.close();
  }
});
