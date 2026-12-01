import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { createRule, listRules } from "@/features/workflows/service";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ rules: await listRules((await requireUser()).id, (await context.params).id) }));
}

// Body: { action: "POST_MESSAGE", name, channelId, keyword, targetChannelId, text } or { action: "CREATE_TICKET", name, channelId, keyword, boardId }.
export async function POST(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return createRule(user.id, (await context.params).id, body);
  }, 201);
}
