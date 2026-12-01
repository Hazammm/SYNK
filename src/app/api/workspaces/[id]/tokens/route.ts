import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { createApiToken, listApiTokens } from "@/features/apps/platform";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ tokens: await listApiTokens((await requireUser()).id, (await context.params).id) }));
}

// Body { name }. The token is returned once and cannot be shown again.
export async function POST(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return createApiToken(user.id, (await context.params).id, body);
  }, 201);
}
