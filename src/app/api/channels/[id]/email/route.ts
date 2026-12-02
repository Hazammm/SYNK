import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { getChannelEmail, setChannelEmail } from "@/features/chat/channel-email";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return api(async () => getChannelEmail((await requireUser()).id, (await context.params).id));
}

// Body { enabled }. Turning it on again makes a new address; the old one stops working.
export async function PUT(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return setChannelEmail(user.id, (await context.params).id, body);
  });
}
