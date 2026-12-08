// Adds the "Campus Eats (Demo)" workspace to an existing account, for presenting Synk on the live site.
//   DEMO_OWNER_EMAIL=you@example.com npm run demo:workspace
// The teammates are fictional and have no password or sign-in provider, so nobody can sign in as them.
// DEMO_RESET=1 deletes that owner's earlier demo workspace first, with anything added to it, and builds it again.
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const { db } = await import("../src/lib/db");
const { createWorkspace } = await import("../src/features/workspaces/service");
const { createChannel, joinChannel, listChannels, sendMessage, togglePin, toggleReaction } = await import("../src/features/chat/service");
const { pinChannelDoc } = await import("../src/features/chat/channel-docs");
const { createPoll, votePoll } = await import("../src/features/polls/service");
const { createProject, getProject, setProjectAccess } = await import("../src/features/projects/service");
const { addComment, createSprint, createTicket, updateSprint } = await import("../src/features/tickets/service");
const { createDoc } = await import("../src/features/docs/service");
const { addTimeEntry } = await import("../src/features/time/service");
const { createRule } = await import("../src/features/workflows/service");

const WORKSPACE = "Campus Eats (Demo)";
const DAY = 86_400_000;
const now = Date.now();
// A time of day in Pakistan (UTC+5), some days ago. Always at least a day back, so it is never in the future.
const at = (daysAgo: number, hour: number, minute = 0) => {
  const today = new Date(now + 5 * 3_600_000);
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysAgo, hour - 5, minute));
};
const date = (offset: number) => new Date(now + offset * DAY).toISOString().slice(0, 10);

async function teammate(email: string, name: string, title: string) {
  const existing = await db.user.findUnique({ where: { email }, include: { accounts: { select: { id: true } } } });
  // Someone may have registered this address themselves; never add a real person to the demo.
  if (existing?.passwordHash || existing?.accounts.length) throw new Error(`${email} belongs to a real account. Nothing was created.`);
  const data = { name, title, timezone: "Asia/Karachi", emailMissed: false, profileSetupAt: new Date() };
  return db.user.upsert({ where: { email }, create: { email, ...data }, update: data });
}

async function build() {
  const email = process.env.DEMO_OWNER_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error("Set DEMO_OWNER_EMAIL to the account that will present the demo.");
  const owner = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!owner) throw new Error("No Synk account uses that email. Sign up on the site first, then run this again.");

  const ayesha = await teammate("ayesha@campus-eats.test", "Ayesha Malik", "Product designer");
  const bilal = await teammate("bilal@campus-eats.test", "Bilal Raza", "Backend developer");
  const sara = await teammate("sara@campus-eats.test", "Sara Ahmed", "QA engineer");
  const team = [ayesha, bilal, sara];

  const earlier = { name: WORKSPACE, createdById: owner.id };
  if (await db.workspace.count({ where: earlier })) {
    if (process.env.DEMO_RESET !== "1") throw new Error(`"${WORKSPACE}" already exists. Set DEMO_RESET=1 to delete it and build it again.`);
    await db.channel.deleteMany({ where: { workspace: earlier } });
    await db.workspace.deleteMany({ where: earlier });
  }

  const workspace = await createWorkspace(owner.id, { name: WORKSPACE });
  await db.membership.createMany({ data: team.map(user => ({ workspaceId: workspace.id, userId: user.id, role: "MEMBER" as const })) });
  const general = (await listChannels(owner.id, workspace.id)).find(channel => channel.isDefault)!;
  const open = (name: string, topic: string) => createChannel(owner.id, workspace.id, { name, topic, type: "PUBLIC" });
  const launch = await open("launch", "Campus launch: Monday after next");
  const design = await open("design", "Screens, flows and feedback");
  const support = await open("support", "Reports from the pilot. A message with the word \"bug\" opens a ticket");
  for (const channel of [general, launch, design, support]) for (const user of team) await joinChannel(user.id, channel.id);

  // Project, with last sprint finished and this one half way, so the board and the reports have a story to tell.
  const project = await createProject(owner.id, workspace.id, { name: "Campus Eats app", key: "EAT" });
  for (const user of team) await setProjectAccess(owner.id, project.id, { userId: user.id, level: "WRITE" });
  const board = (await getProject(owner.id, project.id)).boards[0];
  const done = board.columns.find(column => column.isDone)!;
  const [todo, doing, review] = board.columns;
  type Work = { title: string; who: string | null; column?: typeof todo; priority?: "LOW" | "MEDIUM" | "HIGH"; doneDaysAgo?: number; due?: number; description?: string };
  const add = async (sprintId: string | null, createdDaysAgo: number, work: Work) => {
    const ticket = await createTicket(owner.id, {
      boardId: board.id, sprintId, title: work.title, description: work.description, priority: work.priority, assigneeId: work.who,
      columnId: (work.doneDaysAgo === undefined ? work.column ?? todo : done).id, ...(work.due !== undefined && { dueDate: date(work.due) }),
    });
    await db.ticket.update({ where: { id: ticket.id }, data: { createdAt: at(createdDaysAgo, 9), ...(work.doneDaysAgo !== undefined && { completedAt: at(work.doneDaysAgo, 16) }) } });
    return ticket;
  };

  const first = await createSprint(owner.id, project.id, { name: "Sprint 1", goal: "Students can browse menus and sign in", startDate: date(-20), endDate: date(-7) });
  const menu = await add(first.id, 20, { title: "Menu screen with today's specials", who: ayesha.id, doneDaysAgo: 15 });
  await add(first.id, 20, { title: "Sign in with a university email", who: bilal.id, doneDaysAgo: 12, priority: "HIGH" });
  await add(first.id, 20, { title: "Cafeteria opening hours", who: owner.id, doneDaysAgo: 9, priority: "LOW" });
  await updateSprint(owner.id, first.id, { state: "ACTIVE" });
  await updateSprint(owner.id, first.id, { state: "COMPLETED" });
  await db.sprint.update({ where: { id: first.id }, data: { completedAt: at(7, 17) } });

  const second = await createSprint(owner.id, project.id, { name: "Sprint 2", goal: "Order ahead and skip the queue", startDate: date(-6), endDate: date(7) });
  const cart = await add(second.id, 6, { title: "Cart and order summary", who: ayesha.id, doneDaysAgo: 4 });
  const orders = await add(second.id, 6, { title: "Orders API with pickup times", who: bilal.id, doneDaysAgo: 2, priority: "HIGH" });
  const checkout = await add(second.id, 6, {
    title: "Checkout fails when the cafeteria is closed", who: bilal.id, column: doing, priority: "HIGH", due: 2,
    description: "Ordering after 5 pm shows a blank screen.\n\nExpected: say the cafeteria is closed and offer tomorrow's first pickup slot.",
  });
  const ready = await add(second.id, 6, { title: "\"Your order is ready\" notification", who: owner.id, column: review, due: 4 });
  const plan = await add(second.id, 6, { title: "Test plan for the pilot", who: sara.id, column: doing, due: 3 });
  await add(second.id, 6, { title: "Onboarding for cafeteria staff", who: owner.id, due: 6 });
  await add(second.id, 6, { title: "Urdu translation of the menu", who: ayesha.id, priority: "LOW" });
  await updateSprint(owner.id, second.id, { state: "ACTIVE" });
  await add(null, 3, { title: "Split the bill between friends", who: null, priority: "LOW" });
  await add(null, 2, { title: "Weekly spending summary", who: null });
  await addComment(sara.id, checkout.id, { body: "Reproduced on Android and the web. It only happens after closing time." });
  await addComment(bilal.id, checkout.id, { body: "Found it: the API returns no pickup slots and the screen does not handle an empty list." });

  // Docs
  const brief = await createDoc(owner.id, project.id, { title: "Project brief", content: `## Problem\n\nStudents lose most of a 30 minute break queueing for lunch.\n\n## Solution\n\nOrder ahead, get a pickup time, walk past the queue.\n\n## Scope for the pilot\n\n- [x] Browse the menu (${menu.key})\n- [x] Place an order (${orders.key})\n- [ ] Order ready notification (${ready.key})\n\n## Success\n\nAverage wait under 5 minutes for 200 pilot students.` });
  await createDoc(bilal.id, project.id, { parentId: brief.id, title: "Orders API", content: "## Create an order\n\n`POST /orders`\n\n```json\n{ \"items\": [{ \"id\": \"biryani\", \"quantity\": 1 }], \"pickupAt\": \"13:10\" }\n```\n\n## Rules\n\n- Pickup slots are 5 minutes apart\n- A slot takes at most 12 orders\n- No slots are offered after closing time" });
  const checklist = await createDoc(sara.id, project.id, { title: "Launch checklist", content: `## Before launch\n\n- [x] Pilot cafeteria signed up\n- [x] 200 student testers invited\n- [ ] ${checkout.key} fixed and retested\n- [ ] Staff training\n\n## Decision\n\nLaunch with one cafeteria first, then add the other two after a week.` });

  // Conversations. Each message is sent through the app, then given its time.
  const say = async (user: { id: string }, channel: { id: string }, when: Date, body: string, threadRootId?: string) => {
    const message = await sendMessage(user.id, channel.id, { body, threadRootId, clientMessageId: randomUUID() });
    await db.message.update({ where: { id: message.id }, data: { createdAt: when } });
    return message;
  };
  const react = async (messageId: string, emoji: string, ...users: { id: string }[]) => { for (const user of users) await toggleReaction(user.id, messageId, { emoji }); };

  const welcome = await say(owner, general, at(6, 9, 30), "Welcome to Sprint 2! Goal: students can order ahead and skip the queue. The brief is in Docs.");
  await react(welcome.id, "🚀", ayesha, bilal, sara);
  await say(bilal, general, at(2, 16, 5), `${orders.key} is done. Orders now get a pickup time.`);
  const praise = await say(ayesha, general, at(2, 16, 12), "Just placed my first real order. Chicken biryani, 13:10 pickup!");
  await react(praise.id, "🎉", owner, bilal, sara);

  await say(ayesha, design, at(4, 11), `${cart.key} is ready to try. I moved the total next to the order button.`);
  const question = await say(sara, design, at(4, 11, 20), "Should we show the pickup time before or after payment?");
  await say(ayesha, design, at(4, 11, 24), "Before. People decide based on the wait.", question.id);
  await say(owner, design, at(4, 11, 31), "Agreed, before payment.", question.id);

  const decision = await say(owner, launch, at(3, 10), "Decision: we launch with one cafeteria first, then add the other two after a week.");
  await togglePin(owner.id, decision.id);
  await react(decision.id, "👍", ayesha, bilal, sara);
  await say(sara, launch, at(1, 14), `${checkout.key} is the only blocker. Everything else in the test plan (${plan.key}) passes.`);
  await say(bilal, launch, at(1, 14, 8), "I'm on it. Fix and retest by Thursday. Open question: who trains the cafeteria staff?");
  const vote = { question: "Launch day snack?", options: ["Samosas", "Pizza", "Gulab jamun"] };
  await createPoll(ayesha.id, launch.id, vote);
  const poll = await db.poll.findFirstOrThrow({ where: { message: { channelId: launch.id } }, include: { options: { orderBy: { position: "asc" } } } });
  await db.message.update({ where: { id: poll.messageId }, data: { createdAt: at(1, 15) } });
  for (const [user, option] of [[ayesha, 2], [bilal, 0], [sara, 0]] as const) await votePoll(user.id, poll.id, { optionIds: [poll.options[option].id] });
  await pinChannelDoc(owner.id, launch.id, { docId: checklist.id });
  await say(sara, support, at(1, 12), "A pilot student asked if they can cancel an order. Not yet, I told them to call the counter.");

  // Everything so far is old news; only this last mention waits for the presenter.
  const inDemo = { recipientId: owner.id, OR: [{ message: { workspaceId: workspace.id } }, { ticket: { project: { workspaceId: workspace.id } } }] };
  await db.notification.updateMany({ where: inDemo, data: { readAt: new Date() } });
  await say(ayesha, launch, new Date(now - 60_000), `@${owner.name} can you take the staff training? You know the cafeteria team best.`);
  await db.channelMember.update({ where: { channelId_userId: { channelId: launch.id, userId: owner.id } }, data: { lastReadAt: at(1, 16) } });

  // Time, over the last few days
  const log = (user: { id: string }, ticket: { id: string }, daysAgo: number, from: number, to: number, note: string) =>
    addTimeEntry(user.id, { ticketId: ticket.id, startedAt: at(daysAgo, from).toISOString(), endedAt: at(daysAgo, to).toISOString(), note });
  await log(ayesha, cart, 5, 10, 13, "Cart layout");
  await log(ayesha, cart, 4, 9, 11, "Order summary");
  await log(bilal, orders, 4, 10, 15, "Pickup slots");
  await log(bilal, orders, 3, 10, 14, "Slot limits and tests");
  await log(bilal, checkout, 1, 14, 16, "Found the cause");
  await log(sara, plan, 2, 11, 14, "Wrote the test plan");
  await log(sara, plan, 1, 10, 13, "First test run");
  await log(owner, ready, 1, 9, 12, "Notification wording and tests");

  // Last, so nothing above sets it off: say "bug" in #support during the demo and a ticket appears on the board.
  await createRule(owner.id, workspace.id, { action: "CREATE_TICKET", name: "Support bug to ticket", channelId: support.id, keyword: "bug", boardId: board.id });
  console.log(`"${WORKSPACE}" is ready, with ${await db.ticket.count({ where: { projectId: project.id } })} tickets and ${await db.message.count({ where: { workspaceId: workspace.id } })} messages.`);
}

try {
  await build();
  await new Promise(resolve => setTimeout(resolve, 1_000)); // let the messages' background work finish
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
