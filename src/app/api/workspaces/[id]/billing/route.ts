import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { authorizeWrite } from "@/lib/write-request";
import { getBilling, startCheckout } from "@/features/billing/service";

type Context = { params: Promise<{ id: string }> };

// Admins only: the workspace's plan and today's Synk AI use.
export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ billing: await getBilling((await requireUser()).id, (await context.params).id) }));
}

// Admins only: starts a Stripe Checkout for Pro and returns { url }.
export async function POST(request: Request, context: Context) {
  return api(async () => startCheckout((await authorizeWrite(request)).id, (await context.params).id));
}
