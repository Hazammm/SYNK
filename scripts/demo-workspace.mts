// Adds the "Campus Eats (Demo)" workspace to an existing account, for presenting Synk on the live site.
//   DEMO_OWNER_EMAIL=you@example.com npm run demo:workspace
// The teammates are fictional and have no password or sign-in provider, so nobody can sign in as them.
// DEMO_RESET=1 deletes that owner's earlier demo workspace first, with anything added to it, and builds it again.
// Every screen has something on it: no zero on the overview and no empty list in chat, docs, time or reports.
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const { db } = await import("../src/lib/db");
const { createWorkspace } = await import("../src/features/workspaces/service");
const { createChannel, createDirectMessage, joinChannel, listChannels, sendMessage, togglePin, toggleReaction } = await import("../src/features/chat/service");
const { saveDraft, toggleSaved } = await import("../src/features/chat/manage");
const { pinChannelDoc } = await import("../src/features/chat/channel-docs");
const { createPoll, votePoll } = await import("../src/features/polls/service");
const { createProject, getProject, setProjectAccess } = await import("../src/features/projects/service");
const { addComment, createSprint, createTicket, updateSprint } = await import("../src/features/tickets/service");
const { createDoc } = await import("../src/features/docs/service");
const { addTimeEntry } = await import("../src/features/time/service");
const { createRule } = await import("../src/features/workflows/service");
const { createGroup } = await import("../src/features/groups/service");
const { createReminder } = await import("../src/features/reminders/service");
const { scheduleMessage } = await import("../src/features/schedule/service");
const { setStatus } = await import("../src/features/account/service");

const WORKSPACE = "Campus Eats (Demo)";
const DAY = 86_400_000;
const now = Date.now();
// A time of day in Pakistan (UTC+5), some days ago (negative = days ahead).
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

  const nimra = await teammate("nimra@campus-eats.test", "Nimra Khan", "Product designer");
  const asad = await teammate("asad@campus-eats.test", "Asad Raza", "Backend developer");
  const sara = await teammate("sara@campus-eats.test", "Sara Ahmed", "QA engineer");
  const ali = await teammate("ali@campus-eats.test", "Ali Hassan", "Mobile developer");
  const team = [nimra, asad, sara, ali];

  const earlier = { name: WORKSPACE, createdById: owner.id };
  if (await db.workspace.count({ where: earlier })) {
    if (process.env.DEMO_RESET !== "1") throw new Error(`"${WORKSPACE}" already exists. Set DEMO_RESET=1 to delete it and build it again.`);
    await db.channel.deleteMany({ where: { workspace: earlier } });
    await db.workspace.deleteMany({ where: earlier });
  }

  const workspace = await createWorkspace(owner.id, { name: WORKSPACE });
  // The empty starter project would show up as an unused board; the demo has two real projects instead.
  await db.project.deleteMany({ where: { workspaceId: workspace.id, key: "GEN" } });
  await db.membership.createMany({ data: team.map(user => ({ workspaceId: workspace.id, userId: user.id, role: "MEMBER" as const })) });
  const general = (await listChannels(owner.id, workspace.id)).find(channel => channel.isDefault)!;
  await db.channel.update({ where: { id: general.id }, data: { topic: "Team news and announcements" } });
  const open = (name: string, topic: string) => createChannel(owner.id, workspace.id, { name, topic, type: "PUBLIC" });
  const launch = await open("launch", "Campus launch: Monday after next");
  const design = await open("design", "Screens, flows and feedback");
  const support = await open("support", "Reports from the pilot. A message with the word \"bug\" opens a ticket");
  for (const channel of [general, launch, design, support]) for (const user of team) await joinChannel(user.id, channel.id);

  // Tickets. A ticket with doneDaysAgo is in Done, completed that many days ago; due is in days from today.
  type Board = Awaited<ReturnType<typeof getProject>>["boards"][number];
  type Work = { title: string; who: string | null; column?: "todo" | "doing" | "review"; priority?: "LOW" | "MEDIUM" | "HIGH"; doneDaysAgo?: number; due?: number; description?: string };
  const add = async (board: Board, sprintId: string | null, createdDaysAgo: number, work: Work) => {
    const [todo, doing, review] = board.columns;
    const column = work.doneDaysAgo !== undefined ? board.columns.find(item => item.isDone)! : { todo, doing, review }[work.column ?? "todo"];
    const ticket = await createTicket(owner.id, {
      boardId: board.id, sprintId, title: work.title, description: work.description, priority: work.priority, assigneeId: work.who,
      columnId: column.id, ...(work.due !== undefined && { dueDate: date(work.due) }),
    });
    await db.ticket.update({ where: { id: ticket.id }, data: { createdAt: at(createdDaysAgo, 9), ...(work.doneDaysAgo !== undefined && { completedAt: at(work.doneDaysAgo, 16) }) } });
    return ticket;
  };
  const project = async (name: string, key: string, people: { id: string }[]) => {
    const created = await createProject(owner.id, workspace.id, { name, key });
    for (const user of people) await setProjectAccess(owner.id, created.id, { userId: user.id, level: "WRITE" });
    return { project: created, board: (await getProject(owner.id, created.id)).boards[0] };
  };
  // Last sprint finished, this one half way, so the board and the reports have a story to tell.
  const sprints = async (projectId: string, firstGoal: string, secondGoal: string) => {
    const first = await createSprint(owner.id, projectId, { name: "Sprint 1", goal: firstGoal, startDate: date(-20), endDate: date(-7) });
    const second = await createSprint(owner.id, projectId, { name: "Sprint 2", goal: secondGoal, startDate: date(-6), endDate: date(7) });
    return { first, second };
  };
  const finish = async (first: { id: string }, second: { id: string }) => {
    await updateSprint(owner.id, first.id, { state: "ACTIVE" });
    await updateSprint(owner.id, first.id, { state: "COMPLETED" });
    await db.sprint.update({ where: { id: first.id }, data: { completedAt: at(7, 17) } });
    await updateSprint(owner.id, second.id, { state: "ACTIVE" });
  };

  // Project 1: the student app.
  const { project: app, board } = await project("Campus Eats app", "EAT", team);
  const eat = await sprints(app.id, "Students can browse menus and sign in", "Order ahead and skip the queue");
  const menu = await add(board, eat.first.id, 20, { title: "Menu screen with today's specials", who: nimra.id, doneDaysAgo: 15 });
  await add(board, eat.first.id, 20, { title: "Sign in with a university email", who: asad.id, doneDaysAgo: 12, priority: "HIGH" });
  await add(board, eat.first.id, 20, { title: "Cafeteria opening hours", who: owner.id, doneDaysAgo: 9, priority: "LOW" });
  const cart = await add(board, eat.second.id, 6, { title: "Cart and order summary", who: nimra.id, doneDaysAgo: 4 });
  const orders = await add(board, eat.second.id, 6, { title: "Orders API with pickup times", who: asad.id, doneDaysAgo: 2, priority: "HIGH" });
  const checkout = await add(board, eat.second.id, 6, {
    title: "Checkout fails when the cafeteria is closed", who: asad.id, column: "doing", priority: "HIGH", due: 2,
    description: "Ordering after 5 pm shows a blank screen.\n\nExpected: say the cafeteria is closed and offer tomorrow's first pickup slot.",
  });
  const ready = await add(board, eat.second.id, 6, { title: "\"Your order is ready\" notification", who: owner.id, column: "review", due: 4 });
  const plan = await add(board, eat.second.id, 6, { title: "Test plan for the pilot", who: sara.id, column: "doing", due: 3 });
  const onboarding = await add(board, eat.second.id, 6, { title: "Onboarding for cafeteria staff", who: owner.id, due: -1 });
  await add(board, eat.second.id, 6, { title: "Urdu translation of the menu", who: nimra.id, priority: "LOW" });
  await add(board, null, 3, { title: "Split the bill between friends", who: null, priority: "LOW" });
  await add(board, null, 2, { title: "Weekly spending summary", who: null });
  const picker = await add(board, eat.second.id, 5, { title: "Pickup time picker", who: owner.id, doneDaysAgo: 3 });
  await add(board, eat.second.id, 5, { title: "Android build for the pilot", who: ali.id, column: "doing", due: 5 });
  await finish(eat.first, eat.second);
  await addComment(sara.id, checkout.id, { body: "Reproduced on Android and the web. It only happens after closing time." });
  await addComment(asad.id, checkout.id, { body: "Found it: the API returns no pickup slots and the screen does not handle an empty list." });

  // Project 2: the dashboard the cafeteria staff use.
  const { project: dashboard, board: staffBoard } = await project("Cafeteria dashboard", "CAF", team);
  const caf = await sprints(dashboard.id, "Staff can see incoming orders", "Staff can plan the busy hour");
  await add(staffBoard, caf.first.id, 20, { title: "Staff accounts", who: asad.id, doneDaysAgo: 14 });
  const table = await add(staffBoard, caf.first.id, 20, { title: "Live orders table", who: ali.id, doneDaysAgo: 10, priority: "HIGH" });
  await add(staffBoard, caf.first.id, 20, { title: "Dashboard wireframes", who: nimra.id, doneDaysAgo: 12 });
  await add(staffBoard, caf.second.id, 6, { title: "Menu editor for staff", who: owner.id, doneDaysAgo: 5 });
  await add(staffBoard, caf.second.id, 6, { title: "Staff sign-in with a PIN", who: owner.id, doneDaysAgo: 2 });
  const chart = await add(staffBoard, caf.second.id, 6, { title: "Orders per hour chart", who: owner.id, column: "doing", priority: "HIGH", due: -2 });
  const csv = await add(staffBoard, caf.second.id, 6, { title: "Export the day's orders as CSV", who: owner.id, due: 5 });
  const stock = await add(staffBoard, caf.second.id, 6, { title: "Low-stock alerts", who: ali.id, column: "doing", due: 4 });
  const layout = await add(staffBoard, caf.second.id, 6, { title: "Dashboard colours and layout", who: nimra.id, column: "review", due: 3 });
  await add(staffBoard, null, 2, { title: "Busy-hours heatmap", who: ali.id, priority: "LOW" });
  await finish(caf.first, caf.second);
  await addComment(nimra.id, chart.id, { body: "Bars by the hour, with lunch from 12 to 2 highlighted. Mock-up is in the Dashboard spec page." });

  // Docs
  const brief = await createDoc(owner.id, app.id, { title: "Project brief", content: `## Problem\n\nStudents lose most of a 30 minute break queueing for lunch.\n\n## Solution\n\nOrder ahead, get a pickup time, walk past the queue.\n\n## Scope for the pilot\n\n- [x] Browse the menu (${menu.key})\n- [x] Place an order (${orders.key})\n- [ ] Order ready notification (${ready.key})\n\n## Success\n\nAverage wait under 5 minutes for 200 pilot students.` });
  await createDoc(asad.id, app.id, { parentId: brief.id, title: "Orders API", content: "## Create an order\n\n`POST /orders`\n\n```json\n{ \"items\": [{ \"id\": \"biryani\", \"quantity\": 1 }], \"pickupAt\": \"13:10\" }\n```\n\n## Rules\n\n- Pickup slots are 5 minutes apart\n- A slot takes at most 12 orders\n- No slots are offered after closing time" });
  const checklist = await createDoc(sara.id, app.id, { title: "Launch checklist", content: `## Before launch\n\n- [x] Pilot cafeteria signed up\n- [x] 200 student testers invited\n- [ ] ${checkout.key} fixed and retested\n- [ ] Staff training (${onboarding.key})\n\n## Decision\n\nLaunch with one cafeteria first, then add the other two after a week.` });
  const spec = await createDoc(owner.id, dashboard.id, { title: "Dashboard spec", content: `## Who uses it\n\nCounter staff during service, and the cafeteria manager at the end of the day.\n\n## Screens\n\n- [x] Live orders (${table.key})\n- [ ] Orders per hour (${chart.key})\n- [ ] Low-stock alerts (${stock.key})\n- [ ] End-of-day export (${csv.key})\n\n## Rule\n\nEverything must be readable from two metres away on the counter tablet.` });
  await createDoc(nimra.id, dashboard.id, { parentId: spec.id, title: "Staff feedback", content: "## From the pilot cafeteria\n\n- The order numbers need to be bigger\n- Show the pickup time first, then the items\n- A sound when a new order arrives" });

  // Conversations. Each message is sent through the app, then given its time.
  const say = async (user: { id: string }, channel: { id: string }, when: Date, body: string, threadRootId?: string) => {
    const message = await sendMessage(user.id, channel.id, { body, threadRootId, clientMessageId: randomUUID() });
    await db.message.update({ where: { id: message.id }, data: { createdAt: when } });
    return message;
  };
  const react = async (messageId: string, emoji: string, ...users: { id: string }[]) => { for (const user of users) await toggleReaction(user.id, messageId, { emoji }); };

  await createGroup(owner.id, workspace.id, { name: "App team", handle: "app-team", userIds: [asad.id, ali.id, nimra.id] });
  const welcome = await say(owner, general, at(6, 9, 30), "Welcome to Sprint 2! Goal: students can order ahead and skip the queue. The brief is in Docs.");
  await react(welcome.id, "🚀", nimra, asad, sara, ali);
  const shipped = await say(asad, general, at(2, 16, 5), `${orders.key} is done. Orders now get a pickup time.`);
  const praise = await say(nimra, general, at(2, 16, 12), "Just placed my first real order. Chicken biryani, 13:10 pickup!");
  await react(praise.id, "🎉", owner, asad, sara, ali);
  await say(owner, general, at(1, 10), "@app-team the pilot build goes to the testers on Friday. Please keep main green until then.");

  await say(nimra, design, at(4, 11), `${cart.key} is ready to try. I moved the total next to the order button.`);
  const question = await say(sara, design, at(4, 11, 20), "Should we show the pickup time before or after payment?");
  await say(nimra, design, at(4, 11, 24), "Before. People decide based on the wait.", question.id);
  await say(owner, design, at(4, 11, 31), "Agreed, before payment.", question.id);
  await say(ali, design, at(3, 15), "The new dashboard layout works on the counter tablet. The order numbers are readable from the door.");

  const decision = await say(owner, launch, at(3, 10), "Decision: we launch with one cafeteria first, then add the other two after a week.");
  await togglePin(owner.id, decision.id);
  await react(decision.id, "👍", nimra, asad, sara, ali);
  await say(sara, launch, at(1, 14), `${checkout.key} is the only blocker. Everything else in the test plan (${plan.key}) passes.`);
  await say(asad, launch, at(1, 14, 8), "I'm on it. Fix and retest by Thursday. Open question: who trains the cafeteria staff?");
  await createPoll(nimra.id, launch.id, { question: "Launch day snack?", options: ["Samosas", "Pizza", "Gulab jamun"] });
  const poll = await db.poll.findFirstOrThrow({ where: { message: { channelId: launch.id } }, include: { options: { orderBy: { position: "asc" } } } });
  await db.message.update({ where: { id: poll.messageId }, data: { createdAt: at(1, 15) } });
  for (const [user, option] of [[nimra, 2], [asad, 0], [sara, 0], [ali, 1]] as const) await votePoll(user.id, poll.id, { optionIds: [poll.options[option].id] });
  await pinChannelDoc(owner.id, launch.id, { docId: checklist.id });
  await say(sara, support, at(1, 12), "A pilot student asked if they can cancel an order. Not yet, I told them to call the counter.");

  // Direct messages
  const withNimra = await createDirectMessage(owner.id, workspace.id, { userIds: [nimra.id] });
  await say(nimra, withNimra, at(1, 17), "I tidied the dashboard colours. Can you look before Sara tests it?");
  await say(owner, withNimra, at(1, 17, 10), "Looks much clearer. Moving it to review.");
  const withAsad = await createDirectMessage(owner.id, workspace.id, { userIds: [asad.id] });
  await say(asad, withAsad, at(2, 11), `Quick one: should ${checkout.key} offer tomorrow's first slot or let them pick?`);
  await say(owner, withAsad, at(2, 11, 6), "Offer the first slot, with a link to pick another.");

  // The presenter's own lists: saved messages, a draft, a reminder, a scheduled message, and teammates' statuses.
  await toggleSaved(owner.id, decision.id);
  await toggleSaved(owner.id, shipped.id);
  await saveDraft(owner.id, support.id, { body: "Cancelling orders comes after launch. Until then the counter can cancel it for you." });
  await scheduleMessage(owner.id, general.id, { body: "Launch checklist review today at 11:00 in #launch.", clientId: randomUUID(), sendAt: at(-3, 9).toISOString() });
  await setStatus(nimra.id, { text: "In design review", emoji: "🎨" });
  await setStatus(asad.id, { text: `Fixing ${checkout.key}`, emoji: "🔧" });
  await setStatus(sara.id, { text: "Testing the pilot", emoji: "🧪" });
  await setStatus(ali.id, { text: "On the Android build", emoji: "📱" });

  // Everything so far is old news; only these last few wait for the presenter.
  const inDemo = { recipientId: owner.id, OR: [{ message: { workspaceId: workspace.id } }, { ticket: { project: { workspaceId: workspace.id } } }] };
  await db.notification.updateMany({ where: inDemo, data: { readAt: new Date() } });
  await db.channelMember.updateMany({ where: { userId: owner.id, channel: { workspaceId: workspace.id } }, data: { lastReadAt: new Date(now - 120_000) } });
  const ask = await say(nimra, launch, new Date(now - 60_000), `@${owner.name} can you take the staff training? You know the cafeteria team best.`);
  await addComment(sara.id, ready.id, { body: "Tested on Android: the notification arrives about 5 seconds after the order is marked ready." });
  await createReminder(owner.id, workspace.id, { messageId: ask.id, text: "Plan the staff training", dueAt: at(-2, 10).toISOString() });

  // Time, over the last few days, in both projects.
  const log = (user: { id: string }, ticket: { id: string }, daysAgo: number, from: number, to: number, note: string) =>
    addTimeEntry(user.id, { ticketId: ticket.id, startedAt: at(daysAgo, from).toISOString(), endedAt: at(daysAgo, to).toISOString(), note });
  await log(nimra, cart, 5, 10, 13, "Cart layout");
  await log(nimra, cart, 4, 9, 11, "Order summary");
  await log(asad, orders, 4, 10, 15, "Pickup slots");
  await log(asad, orders, 3, 10, 14, "Slot limits and tests");
  await log(asad, checkout, 1, 14, 16, "Found the cause");
  await log(sara, plan, 2, 11, 14, "Wrote the test plan");
  await log(sara, plan, 1, 10, 13, "First test run");
  await log(owner, picker, 3, 10, 13, "Pickup time picker");
  await log(owner, ready, 1, 9, 12, "Notification wording and tests");
  await log(owner, chart, 2, 14, 17, "Orders per hour chart");
  await log(ali, stock, 2, 10, 13, "Stock levels from the orders API");
  await log(ali, table, 1, 15, 17, "Live table fixes");
  // Earlier today too, so the Time page's current week is never empty, even when the demo runs on a Monday.
  const today = (user: { id: string }, ticket: { id: string }, fromHoursAgo: number, toHoursAgo: number, note: string) =>
    addTimeEntry(user.id, { ticketId: ticket.id, startedAt: new Date(now - fromHoursAgo * 3_600_000).toISOString(), endedAt: new Date(now - toHoursAgo * 3_600_000).toISOString(), note });
  await today(owner, chart, 6, 4, "Chart axes and the lunch highlight");
  await today(owner, ready, 3, 1.5, "Retest after Sara's notes");
  await today(ali, stock, 5, 2, "Alert thresholds");
  await today(nimra, layout, 4, 2, "Colour contrast on the counter tablet");
  await today(asad, checkout, 5, 3, "Empty pickup slots fix");
  await today(sara, plan, 3, 1, "Second test run");

  // Last, so nothing above sets it off: say "bug" in #support during the demo and a ticket appears on the board.
  await createRule(owner.id, workspace.id, { action: "CREATE_TICKET", name: "Support bug to ticket", channelId: support.id, keyword: "bug", boardId: board.id });
  const tickets = await db.ticket.count({ where: { project: { workspaceId: workspace.id } } });
  console.log(`"${WORKSPACE}" is ready, with 2 projects, ${tickets} tickets and ${await db.message.count({ where: { workspaceId: workspace.id } })} messages.`);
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
