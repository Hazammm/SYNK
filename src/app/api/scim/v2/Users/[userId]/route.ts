import { deleteScimUser, getScimUser, patchScimUser, replaceScimUser } from "@/features/workspaces/scim";
import { scim } from "../../scim-response";
type Context = { params: Promise<{ userId: string }> };

export async function GET(request: Request, context: Context) {
  return scim(request, async auth => getScimUser(auth, (await context.params).userId));
}

export async function PATCH(request: Request, context: Context) {
  return scim(request, async auth => patchScimUser(auth, (await context.params).userId, await request.json()));
}

export async function PUT(request: Request, context: Context) {
  return scim(request, async auth => replaceScimUser(auth, (await context.params).userId, await request.json()));
}

// Removes the person from the workspace. Their account and messages stay.
export async function DELETE(request: Request, context: Context) {
  return scim(request, async auth => { await deleteScimUser(auth, (await context.params).userId); });
}
