import Stripe from "stripe";
import { db } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { requireWorkspace } from "../../lib/permissions";
import { siteUrl } from "../../lib/site";

// Free workspaces get this many Synk AI messages in any 24 hours. Pro has no limit.
export const FREE_AI_MESSAGES_PER_DAY = 50;
// Stripe keeps a subscription in these states while it is paid for, or while it retries a failed payment.
const PAID = new Set(["active", "trialing", "past_due"]);
const DAY = 24 * 60 * 60 * 1000;

// Billing is on only when Stripe is set up. Without it every workspace has every feature.
const billingEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);
const isPro = (status: string | null) => status !== null && PAID.has(status);

let client: Stripe | undefined;
function stripe() {
  if (!billingEnabled()) throw new AppError(503, "Billing isn't set up on this server.");
  // Stripe's fetch client, so tests can stand in for Stripe the same way they stand in for GitHub.
  return client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { httpClient: Stripe.createFetchHttpClient() });
}

const settingsUrl = (workspaceId: string, extra = "") => new URL(`/w/${workspaceId}/settings?section=admin${extra}`, siteUrl).toString();
const aiMessagesToday = (workspaceId: string) => db.conversationMessage.count({
  where: { role: "USER", createdAt: { gte: new Date(Date.now() - DAY) }, conversation: { workspaceId } },
});

// Checked before Synk AI answers a new message.
export async function assertAiAllowance(workspaceId: string) {
  if (!billingEnabled()) return;
  const { subscriptionStatus } = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { subscriptionStatus: true } });
  if (!isPro(subscriptionStatus) && await aiMessagesToday(workspaceId) >= FREE_AI_MESSAGES_PER_DAY) {
    throw new AppError(402, `This workspace has used its ${FREE_AI_MESSAGES_PER_DAY} Synk AI messages for today. An admin can upgrade to Pro for unlimited messages.`);
  }
}

export async function getBilling(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const workspace = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId }, select: { subscriptionStatus: true, currentPeriodEnd: true, cancelAtPeriodEnd: true, stripeCustomerId: true },
  });
  const pro = isPro(workspace.subscriptionStatus), enabled = billingEnabled();
  return {
    enabled, testMode: enabled && process.env.STRIPE_SECRET_KEY!.startsWith("sk_test_"),
    plan: pro ? "PRO" as const : "FREE" as const, status: workspace.subscriptionStatus,
    currentPeriodEnd: workspace.currentPeriodEnd?.toISOString() ?? null, cancelAtPeriodEnd: workspace.cancelAtPeriodEnd,
    hasCustomer: workspace.stripeCustomerId !== null,
    aiMessagesToday: await aiMessagesToday(workspaceId), aiMessageLimit: enabled && !pro ? FREE_AI_MESSAGES_PER_DAY : null,
  };
}

// Admins only. Returns the address of a Stripe Checkout page for the Pro plan.
export async function startCheckout(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const stripeClient = stripe();
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true, subscriptionStatus: true, stripeCustomerId: true } });
  if (isPro(workspace.subscriptionStatus)) throw new AppError(409, "This workspace is already on Pro.");
  let customer = workspace.stripeCustomerId;
  if (!customer) {
    const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    customer = (await stripeClient.customers.create({ name: workspace.name, email: email ?? undefined, metadata: { workspaceId } })).id;
    await db.workspace.update({ where: { id: workspaceId }, data: { stripeCustomerId: customer } });
  }
  const session = await stripeClient.checkout.sessions.create({
    mode: "subscription", customer, client_reference_id: workspaceId,
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    subscription_data: { metadata: { workspaceId } },
    success_url: settingsUrl(workspaceId, "&billing=done"), cancel_url: settingsUrl(workspaceId),
  });
  return { url: session.url! };
}

// Admins only. Stripe's billing portal, where they change the card, see invoices or cancel.
export async function openBillingPortal(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const stripeClient = stripe();
  const { stripeCustomerId } = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { stripeCustomerId: true } });
  if (!stripeCustomerId) throw new AppError(409, "This workspace has no billing account yet. Upgrade to Pro first.");
  return { url: (await stripeClient.billingPortal.sessions.create({ customer: stripeCustomerId, return_url: settingsUrl(workspaceId) })).url };
}

// Stripe's webhook. The signature proves Stripe sent it. The subscription is then read back from Stripe, so a
// repeated or out-of-order event still leaves the workspace in the subscription's current state.
export async function receiveStripeEvent(payload: string, signature: string | null) {
  const stripeClient = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new AppError(503, "Billing isn't set up on this server.");
  let event: Stripe.Event;
  try { event = stripeClient.webhooks.constructEvent(payload, signature ?? "", secret); }
  catch { throw new AppError(400, "The Stripe signature is not valid."); }
  let subscriptionId: string | null = null;
  switch (event.type) {
    case "checkout.session.completed": {
      const { subscription } = event.data.object;
      subscriptionId = typeof subscription === "string" ? subscription : subscription?.id ?? null;
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      subscriptionId = event.data.object.id;
  }
  if (subscriptionId) await syncSubscription(await stripeClient.subscriptions.retrieve(subscriptionId));
  return { received: true };
}

async function syncSubscription(subscription: Stripe.Subscription) {
  const workspaceId = subscription.metadata.workspaceId;
  const workspace = workspaceId ? await db.workspace.findUnique({ where: { id: workspaceId }, select: { stripeSubscriptionId: true, subscriptionStatus: true } }) : null;
  if (!workspace) return;
  // A second subscription never replaces one that is still paid for. Stripe still bills it, and it can be refunded there.
  if (workspace.stripeSubscriptionId && workspace.stripeSubscriptionId !== subscription.id && isPro(workspace.subscriptionStatus)) return;
  const periodEnd = subscription.items.data[0]?.current_period_end;
  await db.workspace.update({
    where: { id: workspaceId },
    data: {
      stripeCustomerId: typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
      stripeSubscriptionId: subscription.id, subscriptionStatus: subscription.status,
      currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end || subscription.cancel_at !== null,
    },
  });
}
