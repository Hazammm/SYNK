import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import Stripe from "stripe";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NEXTAUTH_SECRET ??= "integration-only-not-a-production-secret-123456789";
const WEBHOOK_SECRET = "whsec_integration_only";
const STRIPE_ENV = { STRIPE_SECRET_KEY: "sk_test_integration_only", STRIPE_PRICE_ID: "price_pro_test", STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET };
Object.assign(process.env, STRIPE_ENV);
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { FREE_AI_MESSAGES_PER_DAY, assertAiAllowance, getBilling, openBillingPortal, receiveStripeEvent, startCheckout } = await import("../src/features/billing/service");
const { sendAgentTurn } = await import("../src/features/agent/service");

let admin: string, member: string, workspaceId: string, otherWorkspaceId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
const rejects = (promise: Promise<unknown>, code: number) => assert.rejects(promise, status(code));

// What the fake Stripe holds. Tests change a subscription to stand in for activity in Stripe.
const subscriptions = new Map<string, object>();
const calls: { method: string; path: string; form: URLSearchParams }[] = [];
const subscription = (id: string, state: string, workspace: string, extra: object = {}) => subscriptions.set(id, {
  id, object: "subscription", status: state, customer: "cus_test_1", metadata: { workspaceId: workspace },
  cancel_at_period_end: false, cancel_at: null, items: { object: "list", data: [{ id: `si_${id}`, current_period_end: 1_800_000_000 }] }, ...extra,
});
const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
const realFetch = globalThis.fetch;

// A webhook call as Stripe would make it, signed with the endpoint's secret.
function event(type: string, object: object, id = `evt_${randomUUID()}`) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  return { payload, signature: Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }) };
}
const deliver = (call: { payload: string; signature: string }) => receiveStripeEvent(call.payload, call.signature);
const plan = async (id = workspaceId) => (await getBilling(admin, id)).plan;

before(async () => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.host !== "api.stripe.com") return json({}, 404);
    calls.push({ method: init?.method ?? "GET", path: url.pathname, form: new URLSearchParams(String(init?.body ?? "")) });
    if (url.pathname === "/v1/customers") return json({ id: "cus_test_1", object: "customer" });
    if (url.pathname === "/v1/checkout/sessions") return json({ id: "cs_test_1", object: "checkout.session", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    if (url.pathname === "/v1/billing_portal/sessions") return json({ id: "bps_test_1", object: "billing_portal.session", url: "https://billing.stripe.com/p/session/test_1" });
    const found = subscriptions.get(url.pathname.replace("/v1/subscriptions/", ""));
    return found ? json(found) : json({ error: { type: "invalid_request_error", message: "No such subscription" } }, 404);
  }) as typeof fetch;
  for (const name of ["Billing Admin", "Billing Member"]) users.push((await db.user.create({ data: { name, email: `synk-billing-${randomUUID()}@example.test` } })).id);
  [admin, member] = users;
  workspaceId = (await createWorkspace(admin, { name: "Billing workspace" })).id;
  otherWorkspaceId = (await createWorkspace(admin, { name: "Unpaid workspace" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: member } })).email);
});

after(async () => {
  globalThis.fetch = realFetch;
  await db.workspace.deleteMany({ where: { id: { in: [workspaceId, otherWorkspaceId] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("billing: only workspace admins see the plan, start an upgrade or open the portal", async () => {
  await rejects(getBilling(member, workspaceId), 403);
  await rejects(startCheckout(member, workspaceId), 403);
  await rejects(openBillingPortal(member, workspaceId), 403);
  const billing = await getBilling(admin, workspaceId);
  assert.deepEqual({ enabled: billing.enabled, testMode: billing.testMode, plan: billing.plan, limit: billing.aiMessageLimit }, { enabled: true, testMode: true, plan: "FREE", limit: FREE_AI_MESSAGES_PER_DAY });
  await rejects(openBillingPortal(admin, workspaceId), 409); // no Stripe customer yet
  assert.equal(calls.length, 0);
});

test("billing: an upgrade opens Stripe Checkout for this workspace's Pro subscription", async () => {
  const { url } = await startCheckout(admin, workspaceId);
  assert.equal(url, "https://checkout.stripe.com/c/pay/cs_test_1");
  const [customer, checkout] = calls.splice(0);
  assert.equal(customer.path, "/v1/customers");
  assert.equal(customer.form.get("metadata[workspaceId]"), workspaceId);
  assert.equal(checkout.path, "/v1/checkout/sessions");
  assert.equal(checkout.form.get("mode"), "subscription");
  assert.equal(checkout.form.get("customer"), "cus_test_1");
  assert.equal(checkout.form.get("line_items[0][price]"), "price_pro_test");
  assert.equal(checkout.form.get("subscription_data[metadata][workspaceId]"), workspaceId);
  assert.match(checkout.form.get("success_url") ?? "", new RegExp(`/w/${workspaceId}/settings\\?section=admin&billing=done$`));
  // A second try reuses the workspace's Stripe customer.
  await startCheckout(admin, workspaceId);
  assert.deepEqual(calls.splice(0).map(call => call.path), ["/v1/checkout/sessions"]);
  assert.equal(await plan(), "FREE"); // nothing changes until Stripe confirms the payment
});

test("billing: a forged, unsigned or tampered webhook call changes nothing", async () => {
  subscription("sub_test_1", "active", workspaceId);
  const real = event("checkout.session.completed", { id: "cs_test_1", object: "checkout.session", subscription: "sub_test_1" });
  await rejects(receiveStripeEvent(real.payload, null), 400);
  await rejects(receiveStripeEvent(real.payload, "t=1,v1=forged"), 400);
  await rejects(receiveStripeEvent(real.payload.replace("sub_test_1", "sub_test_9"), real.signature), 400);
  const forged = JSON.stringify({ id: "evt_forged", object: "event", type: "checkout.session.completed", data: { object: { subscription: "sub_test_1" } } });
  await rejects(receiveStripeEvent(forged, Stripe.webhooks.generateTestHeaderString({ payload: forged, secret: "whsec_someone_else" })), 400);
  assert.equal(await plan(), "FREE");
  assert.equal(calls.length, 0);
});

test("billing: a signed checkout makes the workspace Pro, and Pro has no Synk AI limit", async () => {
  await deliver(event("checkout.session.completed", { id: "cs_test_1", object: "checkout.session", subscription: "sub_test_1" }));
  const billing = await getBilling(admin, workspaceId);
  assert.deepEqual({ plan: billing.plan, status: billing.status, end: billing.currentPeriodEnd, limit: billing.aiMessageLimit, customer: billing.hasCustomer },
    { plan: "PRO", status: "active", end: new Date(1_800_000_000 * 1000).toISOString(), limit: null, customer: true });
  await rejects(startCheckout(admin, workspaceId), 409);
  assert.equal((await openBillingPortal(admin, workspaceId)).url, "https://billing.stripe.com/p/session/test_1");
  assert.equal(calls.at(-1)?.form.get("customer"), "cus_test_1");
  // Events for other kinds of objects, or checkouts without a subscription, are acknowledged and ignored.
  assert.deepEqual(await deliver(event("invoice.paid", { id: "in_1", object: "invoice" })), { received: true });
  assert.deepEqual(await deliver(event("checkout.session.completed", { id: "cs_2", object: "checkout.session", subscription: null })), { received: true });
  assert.equal(await plan(), "PRO");
});

test("billing: repeated or out-of-order events end in the subscription's current state in Stripe", async () => {
  subscription("sub_test_1", "active", workspaceId, { cancel_at_period_end: true });
  const cancelled = event("customer.subscription.updated", { id: "sub_test_1", object: "subscription", status: "active" });
  await deliver(cancelled);
  assert.equal((await getBilling(admin, workspaceId)).cancelAtPeriodEnd, true);
  // The period ends. A late copy of the older event still leaves the workspace on Free.
  subscription("sub_test_1", "canceled", workspaceId, { cancel_at_period_end: true });
  await deliver(event("customer.subscription.deleted", { id: "sub_test_1", object: "subscription", status: "canceled" }));
  await deliver(cancelled);
  await deliver(cancelled);
  assert.deepEqual([await plan(), (await getBilling(admin, workspaceId)).status], ["FREE", "canceled"]);
});

test("billing: a failed renewal keeps Pro while Stripe retries, and ends it when Stripe gives up", async () => {
  subscription("sub_test_2", "active", workspaceId);
  await deliver(event("customer.subscription.created", { id: "sub_test_2", object: "subscription" }));
  assert.equal(await plan(), "PRO");
  subscription("sub_test_2", "past_due", workspaceId);
  await deliver(event("customer.subscription.updated", { id: "sub_test_2", object: "subscription" }));
  assert.deepEqual([await plan(), (await getBilling(admin, workspaceId)).status], ["PRO", "past_due"]);
  subscription("sub_test_2", "unpaid", workspaceId);
  await deliver(event("customer.subscription.updated", { id: "sub_test_2", object: "subscription" }));
  assert.equal(await plan(), "FREE");
});

test("billing: a second subscription never replaces one that is still paid for, or touches another workspace", async () => {
  subscription("sub_test_3", "active", workspaceId);
  await deliver(event("customer.subscription.updated", { id: "sub_test_3", object: "subscription" }));
  subscription("sub_test_4", "incomplete_expired", workspaceId);
  await deliver(event("customer.subscription.updated", { id: "sub_test_4", object: "subscription" }));
  const row = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { stripeSubscriptionId: true, subscriptionStatus: true } });
  assert.deepEqual(row, { stripeSubscriptionId: "sub_test_3", subscriptionStatus: "active" });
  // A subscription for an unknown workspace, or with no workspace at all, is ignored.
  subscription("sub_test_5", "active", "cmissingworkspace0000000");
  subscription("sub_test_6", "active", "", { metadata: {} });
  await deliver(event("customer.subscription.created", { id: "sub_test_5", object: "subscription" }));
  await deliver(event("customer.subscription.created", { id: "sub_test_6", object: "subscription" }));
  assert.equal(await plan(otherWorkspaceId), "FREE");
});

test("billing: free workspaces get a daily allowance of Synk AI messages", async () => {
  const conversation = await db.conversation.create({ data: { userId: admin, workspaceId: otherWorkspaceId, title: "Busy day" } });
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
  await db.conversationMessage.createMany({ data: Array.from({ length: 5 }, () => ({ conversationId: conversation.id, role: "USER" as const, body: "Yesterday", createdAt: old })) });
  await db.conversationMessage.createMany({ data: Array.from({ length: FREE_AI_MESSAGES_PER_DAY - 1 }, () => ({ conversationId: conversation.id, role: "USER" as const, body: "Today" })) });
  await db.conversationMessage.create({ data: { conversationId: conversation.id, role: "ASSISTANT", body: "Answers do not count." } });
  assert.equal((await getBilling(admin, otherWorkspaceId)).aiMessagesToday, FREE_AI_MESSAGES_PER_DAY - 1);
  let asked = 0;
  const agent = async () => { asked++; return { reply: "Hello.", actions: [], pending: null }; };
  await sendAgentTurn(admin, { conversationId: conversation.id, message: "The last one today" }, agent);
  await rejects(sendAgentTurn(admin, { conversationId: conversation.id, message: "One more" }, agent), 402);
  await rejects(sendAgentTurn(admin, { workspaceId: otherWorkspaceId, message: "A new conversation" }, agent), 402);
  assert.equal(asked, 1);
  assert.equal(await db.conversation.count({ where: { workspaceId: otherWorkspaceId } }), 1); // the refused conversation was not created

  // Pro lifts the limit.
  subscription("sub_test_7", "trialing", otherWorkspaceId, { customer: "cus_test_2" });
  await deliver(event("customer.subscription.created", { id: "sub_test_7", object: "subscription" }));
  await assertAiAllowance(otherWorkspaceId);
  await sendAgentTurn(admin, { conversationId: conversation.id, message: "Now on Pro" }, agent);
  assert.equal(asked, 2);
});

test("billing: without Stripe settings there are no plans and nothing is limited", async () => {
  for (const key of Object.keys(STRIPE_ENV)) delete process.env[key];
  try {
    await db.workspace.update({ where: { id: otherWorkspaceId }, data: { subscriptionStatus: null } });
    await assertAiAllowance(otherWorkspaceId);
    const billing = await getBilling(admin, otherWorkspaceId);
    assert.deepEqual({ enabled: billing.enabled, testMode: billing.testMode, limit: billing.aiMessageLimit }, { enabled: false, testMode: false, limit: null });
    await rejects(startCheckout(admin, otherWorkspaceId), 503);
    await rejects(openBillingPortal(admin, otherWorkspaceId), 503);
    await rejects(receiveStripeEvent("{}", "t=1,v1=x"), 503);
    process.env.STRIPE_SECRET_KEY = STRIPE_ENV.STRIPE_SECRET_KEY;
    process.env.STRIPE_PRICE_ID = STRIPE_ENV.STRIPE_PRICE_ID;
    await rejects(receiveStripeEvent("{}", "t=1,v1=x"), 503); // no webhook secret
  } finally { Object.assign(process.env, STRIPE_ENV); }
});
