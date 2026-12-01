import { api } from "@/lib/errors";
import { readWrite } from "@/lib/write-request";
import { setChannelStarred } from "@/features/chat/manage";
type Context = { params: Promise<{ id: string }> };

// Body { starred: boolean }. Only changes the caller's own sidebar.
export async function PUT(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return setChannelStarred(user.id, (await context.params).id, (body as { starred?: unknown } | null)?.starred);
  });
}
