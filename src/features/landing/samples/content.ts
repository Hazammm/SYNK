// Copy shared by the landing samples, kept in one place so every sample makes the same claims.
// Competitor names appear as plain text only (no logos). Claims about them say what each is
// known for, never what it lacks; claims about Synk describe features that exist today.

export const BETA = "Free during beta";
export const BETA_NOTE = "Free during beta · No card needed";
export const TRADEMARKS = "Slack, Jira, Notion and Toggl are trademarks of their respective owners. Synk is not affiliated with or endorsed by them.";
export const FAIR = "Slack, Jira, Notion and Toggl are each excellent at what they do. If your team needs the deepest version of one of them, keep it. Synk is for teams who want their everyday work in one place.";

export type ModuleId = "chat" | "tickets" | "docs" | "time";

// `instead` is the tool a team would otherwise use, and `job` what that tool is known for.
export const MODULES: { id: ModuleId; name: string; verb: string; instead: string; job: string; line: string; points: string[] }[] = [
  { id: "chat", name: "Chat", verb: "Talk", instead: "Slack", job: "Team chat", line: "Channels, threads and direct messages, delivered live.", points: ["Type a ticket key and it links itself", "Guests see only the channels you choose", "Read and reply offline; it sends when you are back"] },
  { id: "tickets", name: "Tickets", verb: "Track", instead: "Jira", job: "Issue tracking", line: "Boards, backlog and sprints, with burndown and velocity.", points: ["Drag tickets between columns", "Plan sprints from the backlog", "Burndown and velocity for every sprint"] },
  { id: "docs", name: "Docs", verb: "Write", instead: "Notion", job: "Docs and wikis", line: "A tree of Markdown pages for every project.", points: ["Write, preview and nest pages", "Ticket keys link to the ticket", "Synk AI can draft a page for you"] },
  { id: "time", name: "Time", verb: "Time", instead: "Toggl", job: "Time tracking", line: "A timer on any ticket and a weekly timesheet.", points: ["Start a timer from a ticket", "Add time by hand", "Hours by day, ticket and person"] },
];

export const COMPARE: { topic: string; apart: string; synk: string }[] = [
  { topic: "Where work lives", apart: "Four apps, joined by integrations", synk: "One workspace, one set of records" },
  { topic: "Finding things", apart: "A separate search in each app", synk: "One search across messages, tickets and pages" },
  { topic: "Access", apart: "Members and permissions set up four times", synk: "One permission model for people and AI" },
  { topic: "AI", apart: "A separate assistant in each app, where offered", synk: "One AI across chat, tickets and docs" },
  { topic: "Cost", apart: "Four plans to choose and pay for", synk: "Free during beta" },
];

export const GUARDRAILS: { title: string; text: string }[] = [
  { title: "Your permissions, never more", text: "Each turn, Synk AI gets a five-minute pass for one person, one workspace and one conversation. It sees only what that person can." },
  { title: "It asks before it changes", text: "Edits to an existing ticket show every old and new value first. Nothing changes until you choose Confirm." },
  { title: "Every action is logged", text: "Each call Synk AI makes is written to an action log, including previews and refusals." },
];

// The agent's real tools, by the names it uses.
export const AI_TOOLS: { name: string; does: string }[] = [
  { name: "read_channel", does: "Reads a channel you have joined and catches you up" },
  { name: "search_workspace", does: "Searches the messages, tickets and pages you can see" },
  { name: "find_tickets", does: "Looks up tickets to answer questions about them" },
  { name: "create_ticket", does: "Files a ticket from the conversation" },
  { name: "update_ticket", does: "Changes a ticket after you confirm a preview" },
  { name: "create_doc", does: "Writes a page into a project's docs" },
];

export const SECURITY = [
  "One permission check decides access for people, live updates and Synk AI.",
  "Anything you cannot open looks exactly like something that does not exist.",
  "Sessions can be revoked, and a password change signs out every other device.",
  "Invite and reset links work once and are stored only as hashes.",
  "Every workspace is backed up each night.",
];

export const PLAN = [
  "Chat, tickets, docs and time tracking",
  "Synk AI in every workspace",
  "Your whole team, plus guests",
  "Sign in with Google, GitHub or Bitbucket",
];

export const FAQ: { q: string; a: string }[] = [
  { q: "Is Synk really free?", a: "Yes. Synk is free during beta, and you don't need a card to start." },
  { q: "Can Synk replace Slack, Jira, Notion and Toggl for my team?", a: "For everyday chat, tickets, docs and time tracking, yes. If your team depends on a deep feature of one of them, keep that tool alongside Synk." },
  { q: "Can I import from my current tools?", a: "Not automatically yet. Most teams start new work in Synk and keep their old tools read-only while they switch." },
  { q: "What can Synk AI see?", a: "Only what the person asking can see. It works with that person's permissions, one conversation at a time." },
  { q: "Does it work on my phone?", a: "Synk runs in any modern browser and installs from it as an app, with notifications and offline reading." },
];

// Real releases, newest first.
export const CHANGELOG: { date: string; title: string; text: string }[] = [
  { date: "Dec 8", title: "Faster Synk AI", text: "When one AI model is busy, Synk AI asks another, so answers arrive sooner." },
  { date: "Dec 4", title: "Formatted AI replies", text: "Answers now come with headings, lists, tables and links to tickets." },
  { date: "Dec 2", title: "Guests", text: "Invite clients and contractors to just the channels they need." },
  { date: "Dec 2", title: "Push and offline", text: "Get notified on your devices. Read recent messages and queue replies offline." },
  { date: "Dec 2", title: "Synk in Urdu", text: "Switch the app's language from your settings." },
];
