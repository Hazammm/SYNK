import { assertMailerConfigured } from "../../lib/mailer";
import { hostAvailable } from "../integrations/tokens";

// The integrations built into Synk, and whether this server has what each one needs. Only "ready" or "not set
// up" reaches the browser, never the settings themselves.
export type DirectoryApp = { id: string; name: string; description: string; ready: boolean; where: string };

const mailReady = () => { try { assertMailerConfigured(); return true; } catch { return false; } };

export function appDirectory(): DirectoryApp[] {
  return [
    { id: "webhooks", name: "Incoming webhooks", description: "Post messages into a channel from CI, monitoring or any tool that can send a web request.", ready: true, where: "Set up below on this page." },
    { id: "github", name: "GitHub", description: "Show pull requests on the tickets they name, and post opened and merged pull requests to a channel.", ready: hostAvailable("GITHUB"), where: "Board, then Repositories." },
    { id: "bitbucket", name: "Bitbucket", description: "The same as GitHub, for Bitbucket repositories.", ready: hostAvailable("BITBUCKET"), where: "Board, then Repositories." },
    { id: "drive", name: "Google Drive", description: "Attach files from Google Drive to a message.", ready: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), where: "In a message, + then Upload from Drive." },
    { id: "ai", name: "Synk AI", description: "Create and update tickets, write pages, search, and summarise channels, with your permissions.", ready: Boolean(process.env.AI_SERVICE_URL && process.env.AI_SERVICE_SECRET), where: "Ask Synk AI in the top bar." },
    { id: "email", name: "Email", description: "Invitations, password resets and emails about mentions you missed.", ready: mailReady(), where: "Settings, then Notifications." },
    { id: "install", name: "Desktop and phone app", description: "Install Synk from your browser to open it in its own window, from your dock or home screen.", ready: true, where: "Your browser's Install or Add to Home Screen option." },
  ];
}
