import { requireUser } from "@/lib/session";
import { api } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { forwardMessage } from "@/features/chat/service";
type Context = { params: Promise<{ id: string }> };

// Body { channelId, clientId }. Posts a copy of the message there, labelled as forwarded. Shares the send limit.
export async function POST(request: Request, context: Context) {
  return api(async () => {
    const user = await requireUser();
    assertSameOrigin(request);
    rateLimit(`send:${user.id}`, 60);
    return { message: await forwardMessage(user.id, (await context.params).id, await readJson(request)) };
  }, 201);
}
