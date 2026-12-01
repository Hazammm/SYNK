import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { createOutgoingWebhook, listOutgoingWebhooks } from "@/features/apps/platform";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ webhooks: await listOutgoingWebhooks((await requireUser()).id, (await context.params).id) }));
}

// Body { name, channelId, url }. The signing secret is returned once.
export async function POST(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return createOutgoingWebhook(user.id, (await context.params).id, body);
  }, 201);
}
