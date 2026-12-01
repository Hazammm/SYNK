import { api } from "@/lib/errors";
import { authorizeWrite } from "@/lib/write-request";
import { unpinChannelDoc } from "@/features/chat/channel-docs";
type Context = { params: Promise<{ id: string; docId: string }> };

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const user = await authorizeWrite(request);
    const { id, docId } = await context.params;
    return unpinChannelDoc(user.id, id, docId);
  });
}
