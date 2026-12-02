import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");
let testEmail = "";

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

test("switching to Urdu translates the menus and lays the page out right to left", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `urdu-${nonce}@example.test`;
  await createWorkspaceAs(page, { name: "Urdu QA", email: testEmail, workspaceName: `Urdu QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");

  await page.goto(`${base}/settings?section=appearance`);
  await page.getByRole("combobox", { name: "Language", exact: true }).selectOption("ur");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ur");
  await expect(page.getByRole("heading", { name: "ترتیبات", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Workspace navigation" }).getByText("ہوم")).toBeVisible();
  if (process.env.URDU_SCREENSHOT) await page.screenshot({ path: process.env.URDU_SCREENSHOT, fullPage: false });

  // And back to English.
  await page.getByRole("combobox", { name: "زبان", exact: true }).selectOption("en");
  await expect(page.locator("html")).not.toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
});
