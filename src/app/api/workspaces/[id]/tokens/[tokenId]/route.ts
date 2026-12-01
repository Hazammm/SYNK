import { api } from "@/lib/errors";
import { authorizeWrite } from "@/lib/write-request";
import { deleteApiToken } from "@/features/apps/platform";
type Context = { params: Promise<{ id: string; tokenId: string }> };

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const user = await authorizeWrite(request);
    const { id, tokenId } = await context.params;
    return deleteApiToken(user.id, id, tokenId);
  });
}
