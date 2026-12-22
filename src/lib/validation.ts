import { z } from "zod";

// In the browser, never let zod probe for eval: the page's Content-Security-Policy forbids it, and even the
// caught probe is reported as a violation. The server keeps zod's faster compiled parsers.
if (typeof window !== "undefined") z.config({ jitless: true });

export const idSchema = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/, "Invalid identifier.");
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
// bcrypt only uses the first 72 bytes, so the limit is on UTF-8 bytes, not characters.
export const passwordField = z.string().min(10, "Use at least 10 characters.").max(72)
  .refine(value => new TextEncoder().encode(value).length <= 72, "Password must be at most 72 UTF-8 bytes.");
export const credentialsSchema = z.object({ email: emailSchema, password: z.string().min(1).max(72) });
// One password rule for sign-up, invites, resets and changes.
export const passwordSchema = passwordField;
const inviteEmailListSchema = z.array(emailSchema).max(50).transform(emails => [...new Set(emails)]);
// "What will you use Synk for?" at sign-up.
export const USE_PURPOSES = ["work", "school", "personal", "other"] as const;
const usePurpose = z.enum(USE_PURPOSES).optional();

export const createWorkspaceSchema = z.object({
  adminName: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: passwordSchema,
  workspaceName: z.string().trim().min(1).max(80),
  projectName: z.string().trim().min(1).max(80).default("My first project"),
  inviteEmails: inviteEmailListSchema.default([]),
  usePurpose,
}).strict().superRefine((data, ctx) => {
  if (data.inviteEmails.includes(data.email)) {
    ctx.addIssue({ code: "custom", path: ["inviteEmails"], message: "Use a different email address for each teammate." });
  }
});

/**
 * Schema for workspace creation when the user authenticated via Google.
 * No password — the account is Google-only.
 */
export const createWorkspaceGoogleSchema = z.object({
  workspaceName: z.string().trim().min(1).max(80),
  projectName: z.string().trim().min(1).max(80).default("My first project"),
  inviteEmails: inviteEmailListSchema.default([]),
  usePurpose,
}).strict();
export const inviteEmailsSchema = z.object({
  emails: inviteEmailListSchema.refine(emails => emails.length > 0, "Add at least one teammate email."),
  // When set, the people join as guests who can only use these channels.
  guestChannelIds: z.array(z.string().min(1).max(64)).min(1).max(20).optional(),
}).strict();
export const acceptInviteSchema = z.object({
  name: z.string().trim().min(1).max(80),
  password: passwordSchema,
}).strict();
export const inviteTokenSchema = z.string().regex(/^[a-f0-9]{64}$/i, "Invalid invite.");
export const workspaceSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();
export const channelTypeSchema = z.enum(["PUBLIC", "PRIVATE", "DM", "GROUP_DM"]);
export const channelSchema = z.object({
  name: z.string().trim().toLowerCase().min(1).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens.").optional(),
  type: channelTypeSchema.optional(),
  topic: z.string().trim().max(250).optional(),
  description: z.string().trim().max(240).optional(),
  isPrivate: z.boolean().optional(),
}).strict();
export const dmChannelSchema = z.object({
  userIds: z.array(idSchema).min(1).max(8),
}).strict();
const driveFileIdSchema = z.string().trim().min(1).max(200).regex(/^[a-zA-Z0-9_-]+$/, "Choose a file from Drive.");
export const driveImportSchema = z.object({ fileId: driveFileIdSchema }).strict();

export type TiptapJsonNode = {
  type: string;
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  attrs?: Record<string, unknown>;
  content?: TiptapJsonNode[];
};

const tiptapMarkSchema = z.object({
  type: z.enum(["bold", "italic", "underline", "strike", "code", "link"]),
  attrs: z.record(z.string(), z.unknown()).optional(),
});

export const tiptapNodeSchema: z.ZodType<TiptapJsonNode> = z.lazy(() =>
  z.object({
    type: z.string(),
    text: z.string().optional(),
    marks: z.array(tiptapMarkSchema).optional(),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(tiptapNodeSchema).optional(),
  })
);

export const tiptapDocSchema = z.object({
  type: z.literal("doc"),
  content: z.array(tiptapNodeSchema).optional(),
});

export function extractTextFromTiptap(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const record = node as TiptapJsonNode;
  if (typeof record.text === "string") return record.text;
  if (Array.isArray(record.content)) {
    return record.content.map(extractTextFromTiptap).join("");
  }
  return "";
}

export function isTiptapDoc(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return (value as { type?: unknown }).type === "doc";
}

export function extractPlainText(body: string): string {
  if (!body) return "";
  if (body.startsWith("{") && body.endsWith("}")) {
    try {
      const parsed = JSON.parse(body);
      if (isTiptapDoc(parsed)) {
        return extractTextFromTiptap(parsed);
      }
    } catch {
      // ignore
    }
  }
  return body;
}

export const messageSchema = z.object({
  body: z.string().trim().min(1, "Write a message first.").superRefine((val, ctx) => {
    if (val.startsWith("{") && val.endsWith("}")) {
      try {
        const parsed = JSON.parse(val);
        if (parsed && typeof parsed === "object" && parsed.type === "doc") {
          const res = tiptapDocSchema.safeParse(parsed);
          if (!res.success) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid rich text content." });
            return;
          }
          const text = extractTextFromTiptap(parsed);
          if (text.length > 4000) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Messages can contain up to 4,000 characters." });
          }
          return;
        }
      } catch {
        // Not JSON
      }
    }
    if (val.length > 4000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Messages can contain up to 4,000 characters." });
    }
  }),
  threadRootId: idSchema.nullable().optional(),
  parentId: idSchema.nullable().optional().transform(value => value ?? null),
  clientId: z.string().min(1).max(100).optional(),
  clientMessageId: z.string().uuid().optional(),
  attachmentIds: z.array(idSchema).max(10).optional().default([]),
  // For a thread reply: also show it in the channel.
  alsoInChannel: z.boolean().optional(),
}).strict().refine(data => data.clientId !== undefined || data.clientMessageId !== undefined, {
  message: "Client ID is required.",
});
export const messageEditSchema = z.object({
  body: z.string().trim().min(1, "Write a message first.").superRefine((val, ctx) => {
    if (val.startsWith("{") && val.endsWith("}")) {
      try {
        const parsed = JSON.parse(val);
        if (parsed && typeof parsed === "object" && parsed.type === "doc") {
          const res = tiptapDocSchema.safeParse(parsed);
          if (!res.success) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid rich text content." });
            return;
          }
          const text = extractTextFromTiptap(parsed);
          if (text.length > 4000) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Messages can contain up to 4,000 characters." });
          }
          return;
        }
      } catch {
        // Not JSON
      }
    }
    if (val.length > 4000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Messages can contain up to 4,000 characters." });
    }
  }),
}).strict();
export const reactionSchema = z.object({
  emoji: z.string().min(1).max(48),
}).strict();
export const historySchema = z.object({
  cursor: idSchema.optional(),
  parentId: idSchema.optional(),
  threadRootId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// Password reset schemas
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Token is required.").max(200),
  password: passwordField,
}).strict();

// Issue tracking schemas
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD.")
  .transform(value => new Date(`${value}T00:00:00.000Z`))
  .refine(date => !Number.isNaN(date.getTime()), "Enter a valid date.");
const noneOrId = z.union([z.literal("none"), idSchema]);
export const prioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const projectLevelSchema = z.enum(["READ", "WRITE"]);
export const projectSchema = z.object({
  name: z.string().trim().min(1, "Name the project.").max(80),
  // Must match the ticket-key pattern chat links recognise (SYN in SYN-12).
  key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, "Use 2 to 10 letters or digits, starting with a letter."),
}).strict();
export const projectAccessSchema = z.object({ userId: idSchema, level: projectLevelSchema.nullable() }).strict();
const columnInput = { name: z.string().trim().min(1, "Name every column.").max(40), isDone: z.boolean().default(false) };
export const cardOrderSchema = z.enum(["MANUAL", "PRIORITY"]);
export const boardSchema = z.object({
  name: z.string().trim().min(1, "Name the board.").max(60),
  cardOrder: cardOrderSchema.optional(),
  columns: z.array(z.object(columnInput).strict()).min(1, "Keep at least one column.").max(12).optional(),
}).strict();
export const boardUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name the board.").max(60).optional(),
  cardOrder: cardOrderSchema.optional(),
  columns: z.array(z.object({ id: idSchema.optional(), ...columnInput }).strict()).min(1, "Keep at least one column.").max(12).optional(),
}).strict();
const sprintFields = {
  name: z.string().trim().min(1, "Name the sprint.").max(60),
  goal: z.string().trim().max(240),
  startDate: dateSchema,
  endDate: dateSchema,
};
export const sprintSchema = z.object({ ...sprintFields, goal: sprintFields.goal.default("") }).strict()
  .refine(sprint => sprint.endDate >= sprint.startDate, "The end date cannot be before the start date.");
export const sprintUpdateSchema = z.object({
  name: sprintFields.name.optional(), goal: sprintFields.goal.optional(),
  startDate: dateSchema.optional(), endDate: dateSchema.optional(),
  state: z.enum(["ACTIVE", "COMPLETED"]).optional(),
}).strict();
const ticketFields = {
  title: z.string().trim().min(1, "Give the ticket a title.").max(200),
  description: z.string().trim().max(8000),
  priority: prioritySchema,
  assigneeId: idSchema.nullable(),
  sprintId: idSchema.nullable(),
  dueDate: dateSchema.nullable(),
  columnId: idSchema,
};
export const ticketSchema = z.object({
  boardId: idSchema,
  title: ticketFields.title,
  description: ticketFields.description.default(""),
  priority: ticketFields.priority.default("MEDIUM"),
  assigneeId: ticketFields.assigneeId.optional(),
  sprintId: ticketFields.sprintId.optional(),
  dueDate: ticketFields.dueDate.optional(),
  columnId: ticketFields.columnId.optional(),
}).strict();
export const ticketUpdateSchema = z.object({
  title: ticketFields.title.optional(), description: ticketFields.description.optional(),
  priority: ticketFields.priority.optional(), assigneeId: ticketFields.assigneeId.optional(),
  sprintId: ticketFields.sprintId.optional(), dueDate: ticketFields.dueDate.optional(),
  columnId: ticketFields.columnId.optional(),
  // Index inside the target column; omitted means "at the end".
  position: z.number().int().min(0).max(10_000).optional(),
}).strict().refine(update => Object.keys(update).length > 0, "Nothing to update.");
export const ticketFilterSchema = z.object({
  boardId: idSchema.optional(), projectId: idSchema.optional(),
  assigneeId: noneOrId.optional(), sprintId: noneOrId.optional(),
  priority: prioritySchema.optional(), columnId: idSchema.optional(),
}).strict().refine(filter => Boolean(filter.boardId) !== Boolean(filter.projectId), "Filter by either a board or a project.");
export const commentSchema = z.object({
  body: z.string().trim().min(1, "Write a comment first.").max(4000, "Comments can contain up to 4,000 characters."),
  mentionIds: z.array(idSchema).max(20).default([]),
}).strict();
export const notificationReadSchema = z.object({ ids: z.array(idSchema).min(1).max(100).optional() }).strict();
export const reportQuerySchema = z.object({ sprintId: idSchema.optional() }).strict();

// AI agent schemas
// A turn is either a message (starting a conversation needs a workspace) or the answer to a pending confirmation.
export const agentChatSchema = z.object({
  workspaceId: idSchema.optional(), conversationId: idSchema.optional(),
  message: z.string().trim().min(1, "Write a message first.").max(4000, "Messages can contain up to 4,000 characters.").optional(),
  decision: z.enum(["approve", "reject"]).optional(),
}).strict()
  .refine(turn => Boolean(turn.message) !== Boolean(turn.decision), "Send either a message or a decision.")
  .refine(turn => turn.decision ? Boolean(turn.conversationId) : Boolean(turn.conversationId ?? turn.workspaceId), "Choose a workspace or a conversation.");

// Account settings schemas
const profileText = (label: string, max: number) => z.string().trim().max(max, `${label} can contain up to ${max} characters.`).optional();
// IANA names such as Asia/Karachi; the browser checks them before saving.
const timezoneName = z.string().trim().max(64).refine(value => !value || Intl.supportedValuesOf("timeZone").includes(value), "Choose a time zone from the list.").optional();
export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Names can contain up to 80 characters.").optional(),
  title: profileText("Titles", 80),
  phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, "Use digits, spaces, +, - and brackets for the phone number.").optional(),
  location: profileText("Locations", 80),
  timezone: timezoneName,
  pronouns: profileText("Pronouns", 30),
  // Marks the first-sign-in profile setup as done (finished or skipped).
  setupDone: z.literal(true).optional(),
  notifications: z.object({
    assigned: z.boolean().optional(), comments: z.boolean().optional(), mentions: z.boolean().optional(), replies: z.boolean().optional(), reactions: z.boolean().optional(),
    dueDates: z.boolean().optional(), missedEmail: z.boolean().optional(),
  }).strict().optional(),
  // Words that alert you when posted in your channels; normalised and capped at 10 by the service.
  alertKeywords: z.array(z.string().max(40, "Keywords can be up to 40 characters.")).max(20).optional(),
  // Daily quiet hours as 24-hour times ("22:00" to "08:00"), or null to turn them off.
  quietHours: z.object({
    from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time such as 22:00."),
    to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time such as 08:00."),
  }).strict().refine(hours => hours.from !== hours.to, "Quiet hours need different start and end times.").nullable().optional(),
}).strict().refine(update => Object.entries(update).some(([key, value]) => value !== undefined && (key !== "notifications" || Object.keys(value as object).length > 0)), "Nothing to update.");
// Forwarding a message: where it goes, and a client ID so a retried request does not post it twice.
export const forwardSchema = z.object({ channelId: idSchema, clientId: z.string().min(1).max(100) }).strict();
export const statusSchema = z.object({
  text: z.string().trim().max(100, "Statuses can contain up to 100 characters.").default(""),
  emoji: z.string().trim().max(16).default(""),
  // When the status clears itself; null keeps it until changed.
  expiresAt: z.string().datetime({ offset: true }).nullable().default(null),
  away: z.boolean().optional(),
}).strict();
export const pauseSchema = z.object({ until: z.string().datetime({ offset: true }).nullable() }).strict();
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(72),
  newPassword: passwordField,
}).strict();

// Docs schemas
const docTitle = z.string().trim().min(1, "Give the page a title.").max(150, "Titles can contain up to 150 characters.");
const docContent = z.string().max(100_000, "Pages can contain up to 100,000 characters.");
export const docCreateSchema = z.object({ title: docTitle, content: docContent.default(""), parentId: idSchema.nullable().optional() }).strict();
export const docUpdateSchema = z.object({
  title: docTitle.optional(), content: docContent.optional(), parentId: idSchema.nullable().optional(),
  version: z.number().int().min(1),
}).strict().refine(update => update.title !== undefined || update.content !== undefined || update.parentId !== undefined, "Nothing to update.");
export const docSearchSchema = z.object({ query: z.string().trim().min(2, "Search for at least 2 characters.").max(200) }).strict();

// Time tracking schemas
const timestamp = z.string().datetime({ offset: true, message: "Use a full date and time." }).transform(value => new Date(value));
const timeNote = z.string().trim().max(500, "Notes can contain up to 500 characters.");
export const timerStartSchema = z.object({ ticketId: idSchema, note: timeNote.default("") }).strict();
export const timeEntrySchema = z.object({ ticketId: idSchema, startedAt: timestamp, endedAt: timestamp, note: timeNote.default("") }).strict();
export const timeListSchema = z.object({ projectId: idSchema, from: timestamp, to: timestamp, userId: idSchema.optional() }).strict();

const futureStamp = z.string().datetime({ offset: true, message: "Use a full date and time." }).transform(value => new Date(value))
  .refine(date => date.getTime() > Date.now() - 5_000, "Pick a time in the future.")
  .refine(date => date.getTime() < Date.now() + 120 * 24 * 60 * 60 * 1000, "Schedule at most 120 days ahead.");

export const emojiShortcodeSchema = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/, "Use 2–32 lowercase letters, numbers and hyphens.");
export const groupHandleSchema = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/, "Use 2–32 lowercase letters, numbers and hyphens.");
export const userGroupSchema = z.object({
  name: z.string().trim().min(1, "Name the group.").max(80),
  handle: groupHandleSchema,
  userIds: z.array(idSchema).max(200).default([]),
}).strict();
export const userGroupUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  userIds: z.array(idSchema).max(200).optional(),
}).strict().refine(update => update.name !== undefined || update.userIds !== undefined, "Nothing to update.");
export const scheduledMessageSchema = z.object({
  body: messageSchema.shape.body,
  threadRootId: idSchema.nullable().optional(),
  parentId: idSchema.nullable().optional(),
  clientId: z.string().min(1).max(100).optional(),
  clientMessageId: z.string().uuid().optional(),
  attachmentIds: z.array(idSchema).max(10).optional().default([]),
  alsoInChannel: z.boolean().optional(),
  sendAt: futureStamp,
}).strict().refine(data => data.clientId !== undefined || data.clientMessageId !== undefined, { message: "Client ID is required." });
export const reminderSchema = z.object({
  messageId: idSchema.optional(),
  text: z.string().trim().max(500).default(""),
  dueAt: futureStamp,
}).strict();
export const pollSchema = z.object({
  question: z.string().trim().min(1, "Ask a question.").max(200),
  options: z.array(z.string().trim().min(1, "Name every option.").max(80)).min(2, "Add at least two options.").max(10),
  multiSelect: z.boolean().optional().default(false),
}).strict();
export const pollVoteSchema = z.object({
  optionIds: z.array(idSchema).min(1).max(10),
}).strict();
export const incomingWebhookSchema = z.object({
  name: z.string().trim().min(1, "Name the webhook.").max(80),
  channelId: idSchema,
}).strict();
export const webhookPostSchema = z.object({
  text: z.string().trim().min(1, "Write a message first.").max(4000),
}).strict();
