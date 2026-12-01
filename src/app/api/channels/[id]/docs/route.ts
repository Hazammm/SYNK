import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { listChannelDocs, pinChannelDoc } from "@/features/chat/channel-docs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ docs: await listChannelDocs((await requireUser()).id, (await context.params).id) }));
}

// Body { docId }: pins a project page to the channel.
export async function POST(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return pinChannelDoc(user.id, (await context.params).id, body);
  }, 201);
}
