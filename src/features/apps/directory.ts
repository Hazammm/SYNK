import { assertMailerConfigured } from "../../lib/mailer";
import { hostAvailable } from "../integrations/tokens";
import { oidcEnabled } from "../../lib/oidc-provider";
import { inboundEmailDomain } from "../chat/channel-email";

// The integrations built into Synk, and whether this server has what each one needs. Only "ready" or "not set
// up" reaches the browser, never the settings themselves.
export type DirectoryApp = { id: string; name: string; description: string; ready: boolean; where: string };

const mailReady = () => { try { assertMailerConfigured(); return true; } catch { return false; } };

// Synk AI is ready only when its URL is set and the agent answers /health. A short timeout keeps the apps page snappy.
async function aiReady() {
  const url = process.env.AI_SERVICE_URL, secret = process.env.AI_SERVICE_SECRET;
  if (!url || !secret) return false;
  try {
    const response = await fetch(`${url.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function appDirectory(): Promise<DirectoryApp[]> {
  const ai = await aiReady();
  return [
    { id: "webhooks", name: "Incoming webhooks", description: "Post messages into a channel from CI, monitoring or any tool that can send a web request.", ready: true, where: "Set up below on this page." },
    { id: "github", name: "GitHub", description: "Show pull requests on the tickets they name, and post opened and merged pull requests to a channel.", ready: hostAvailable("GITHUB"), where: "Board, then Repositories." },
    { id: "bitbucket", name: "Bitbucket", description: "The same as GitHub, for Bitbucket repositories.", ready: hostAvailable("BITBUCKET"), where: "Board, then Repositories." },
    { id: "drive", name: "Google Drive", description: "Attach files from Google Drive to a message.", ready: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), where: "In a message, + then Upload from Drive." },
    { id: "dropbox", name: "Dropbox", description: "Share links to Dropbox files in a message.", ready: Boolean(process.env.DROPBOX_APP_KEY), where: "In a message, + then Share from Dropbox." },
    { id: "onedrive", name: "OneDrive", description: "Share links to OneDrive files in a message.", ready: Boolean(process.env.ONEDRIVE_CLIENT_ID), where: "In a message, + then Share from OneDrive." },
    { id: "calendar", name: "Google Calendar", description: "Put the due dates of your tickets in your calendar, and show \"In a meeting\" as your status during an event.", ready: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), where: "Settings, then Notifications or Status." },
    { id: "email-in", name: "Email into a channel", description: "Give a channel an email address; emails sent to it are posted there.", ready: Boolean(inboundEmailDomain()), where: "Channel settings, then Email address." },
    { id: "sso", name: "Single sign-on (OIDC)", description: "Sign in with your company's identity provider, such as Okta, Microsoft Entra ID or Auth0.", ready: oidcEnabled(), where: "The sign-in page." },
    { id: "scim", name: "SCIM provisioning", description: "Let your identity provider add, update and remove members.", ready: true, where: "Settings, then Workspace admin." },
    { id: "ai", name: "Synk AI", description: "Create and update tickets, write pages, search, and summarise channels, with your permissions.", ready: ai, where: "Synk AI in the top bar." },
    { id: "email", name: "Email", description: "Invitations, password resets and emails about mentions you missed.", ready: mailReady(), where: "Settings, then Notifications." },
    { id: "install", name: "Desktop and phone app", description: "Install Synk from your browser to open it in its own window, from your dock or home screen.", ready: true, where: "Your browser's Install or Add to Home Screen option." },
  ];
}
