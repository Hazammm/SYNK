// Slash commands typed into the chat composer, other than /remind (see reminder-parse.ts) and the text-only
// /shrug, /clear and /topic. Each maps onto an API Synk already has, so the server keeps its usual checks.
export type SlashCommand =
  | { kind: "away" }
  | { kind: "back" }
  | { kind: "status"; emoji: string; text: string }
  | { kind: "clear-status" }
  | { kind: "mute" }
  | { kind: "unmute" }
  | { kind: "leave" }
  | { kind: "invite"; name: string };

// A leading emoji (a pictograph with its skin tones, joiners and variation selectors, or a flag) becomes the status
// emoji. Digits are emoji components too, so the sequence must start with a pictograph or a flag.
const LEADING_EMOJI = /^(\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️)*)\s*/u;

export function parseSlashCommand(input: string): SlashCommand | null {
  const text = input.trim();
  const match = text.match(/^\/([a-z]+)(?:\s+([\s\S]*))?$/i);
  if (!match) return null;
  const rest = (match[2] ?? "").trim();
  switch (match[1].toLowerCase()) {
    case "away": return { kind: "away" };
    case "back": return { kind: "back" };
    case "mute": return { kind: "mute" };
    case "unmute": return { kind: "unmute" };
    case "leave": return { kind: "leave" };
    case "status": {
      if (!rest || rest.toLowerCase() === "clear") return { kind: "clear-status" };
      const emoji = rest.match(LEADING_EMOJI)?.[1] ?? "";
      return { kind: "status", emoji, text: rest.slice(emoji.length).trim().slice(0, 100) };
    }
    case "invite": {
      const name = rest.replace(/^@/, "").trim();
      return name ? { kind: "invite", name } : null;
    }
    default: return null;
  }
}

// Finds the one workspace member a /invite names, by full name or email, ignoring case.
export function findInvitee<T extends { user: { id: string; name: string | null; email: string | null } }>(members: T[], name: string) {
  const wanted = name.toLowerCase();
  const matches = members.filter(member => member.user.name?.toLowerCase() === wanted || member.user.email?.toLowerCase() === wanted);
  return matches.length === 1 ? matches[0] : matches.length ? "ambiguous" : null;
}

// Shown under the composer for /help-style hints when a command is not recognised.
export const SLASH_HELP = "Commands: /away, /back, /status [emoji] text, /status clear, /mute, /unmute, /leave, /invite @Name, /remind, /topic, /shrug";
