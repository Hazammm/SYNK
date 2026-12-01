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
    await db.attachment.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.channel.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});

test("upload a PDF, see it straight away with a preview link, and find it in search", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  testEmail = `files-${nonce}@example.test`;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await createWorkspaceAs(page, { name: "Files QA", email: testEmail, workspaceName: `Files QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");

  await page.goto(`${base}/chat`);
  const log = page.getByRole("log", { name: "Channel messages" });
  await expect(log).toHaveAttribute("aria-busy", "false");
  const fileName = `roadmap-${nonce}.pdf`;
  await page.locator('input[type="file"]').setInputFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(page.getByText(fileName)).toBeVisible(); // staged under the composer
  await page.getByLabel("Message", { exact: true }).fill(`The roadmap ${nonce}`);
  await page.getByRole("button", { name: "Send message", exact: true }).click();

  // The sent message shows its file without a reload, with a preview link for the PDF.
  const message = log.locator("article").filter({ hasText: `The roadmap ${nonce}` });
  const preview = message.getByRole("link", { name: `Preview ${fileName}` });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("href", /\?preview=1$/);
  const response = await page.request.get((await preview.getAttribute("href"))!);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toMatch(/^inline/);

  // Workspace search lists it under Files.
  await page.goto(`${base}/search?q=${encodeURIComponent(`roadmap-${nonce}`)}`);
  await expect(page.getByRole("region", { name: "Files" }).getByRole("link", { name: fileName })).toBeVisible();

  expect(errors).toEqual([]);
});
