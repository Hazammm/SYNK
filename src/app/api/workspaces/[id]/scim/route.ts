import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { authorizeWrite } from "@/lib/write-request";
import { createScimToken, revokeScimToken, scimStatus } from "@/features/workspaces/scim";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return api(async () => scimStatus((await requireUser()).id, (await context.params).id));
}

// Makes a new SCIM token (shown once); the previous one stops working.
export async function POST(request: Request, context: Context) {
  return api(async () => createScimToken((await authorizeWrite(request)).id, (await context.params).id), 201);
}

export async function DELETE(request: Request, context: Context) {
  return api(async () => revokeScimToken((await authorizeWrite(request)).id, (await context.params).id));
}
