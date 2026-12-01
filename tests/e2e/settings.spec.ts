import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createWorkspaceAs } from "./onboard";

test("profile menu and settings: details, rename, notifications, theme and sessions", async ({ page }) => {
  const nonce = randomUUID().slice(0, 8);
  const email = `settings-${nonce}@example.test`;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));

  await createWorkspaceAs(page, { name: "Settings QA", email, workspaceName: `Settings QA ${nonce}` });

  // The avatar at the bottom of the rail opens a card with the person's name, presence and status.
  const trigger = page.locator('button[aria-controls="profile-card"]');
  await expect(trigger).toHaveAccessibleName(/^Settings QA, Active$/);
  await trigger.click();
  const card = page.getByRole("dialog", { name: "Your profile" });
  await expect(card.getByText("Settings QA", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Update your status" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // The pause menu in the card links to the notification section of settings.
  await trigger.click();
  await card.getByRole("button", { name: "Pause notifications" }).click();
  await card.getByRole("menuitem", { name: "Notification settings" }).click();
  await expect(page).toHaveURL(/\/settings\?section=notifications/);
  const mentions = page.getByRole("switch", { name: /^Mentions and direct messages/ });
  await expect(mentions).toBeChecked();
  await mentions.uncheck();
  await expect(page.getByText("Mentions and direct messages turned off.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: /^Mentions and direct messages/ })).not.toBeChecked(); // saved on the server

  // Renaming updates the profile button without signing in again.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Profile" }).click();
  await page.getByLabel("Display name").fill("Settings Renamed");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Your profile was saved.")).toBeVisible();
  await expect(trigger).toHaveAccessibleName(/^Settings Renamed,/);

  // Theme choice applies at once.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Appearance" }).click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // The gear in the header always leads back to settings.
  await page.goto("/board");
  await expect(page).toHaveURL(/\/w\/[^/]+\/board/); // /board forwards to the active workspace
  await expect(page).toHaveURL(/boardId=/); // the board has loaded and updated the address bar
  await page.locator("header").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Password and security" }).click();
  await expect(page.getByText("0 other sessions besides this one.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out of other sessions" })).toBeDisabled();

  // A signed-in person can add a second workspace without making a new account.
  await page.goto("/create-workspace");
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  await page.getByLabel("Workspace name").fill(`Second ${nonce}`);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(page).toHaveURL(/\/w\/[^/]+\/overview/, { timeout: 60_000 });
  const listed = await page.request.get("/api/workspaces").then(response => response.json());
  expect(listed.workspaces.map((item: { name: string }) => item.name).sort()).toEqual([`Second ${nonce}`, `Settings QA ${nonce}`]);
  expect(errors).toEqual([]);
});
