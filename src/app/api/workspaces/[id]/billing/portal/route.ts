import { api } from "@/lib/errors";
import { authorizeWrite } from "@/lib/write-request";
import { openBillingPortal } from "@/features/billing/service";

// Admins only: opens Stripe's billing portal and returns { url }.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => openBillingPortal((await authorizeWrite(request)).id, (await context.params).id));
}
