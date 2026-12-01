import { api } from "@/lib/errors";
import { authorizeWrite, readWrite } from "@/lib/write-request";
import { setAnnounceChannel, unlinkRepository } from "@/features/integrations/service";
type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  return api(async () => unlinkRepository((await authorizeWrite(request)).id, (await context.params).id));
}

// Body { channelId } (or null): where pull request opened, merged and declined updates are posted.
export async function PATCH(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return setAnnounceChannel(user.id, (await context.params).id, body);
  });
}
