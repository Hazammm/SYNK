import { api } from "@/lib/errors";
import { authorizeWrite } from "@/lib/write-request";
import { deleteOutgoingWebhook } from "@/features/apps/platform";
type Context = { params: Promise<{ id: string; hookId: string }> };

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const user = await authorizeWrite(request);
    const { id, hookId } = await context.params;
    return deleteOutgoingWebhook(user.id, id, hookId);
  });
}
