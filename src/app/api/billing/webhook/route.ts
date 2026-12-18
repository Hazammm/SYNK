import { api } from "@/lib/errors";
import { readText } from "@/lib/http";
import { receiveStripeEvent } from "@/features/billing/service";

// Stripe calls this after a checkout and whenever a subscription changes. There is no session:
// the Stripe-Signature header is checked against STRIPE_WEBHOOK_SECRET instead.
export async function POST(request: Request) {
  return api(async () => receiveStripeEvent(await readText(request, 1_000_000), request.headers.get("stripe-signature")));
}
