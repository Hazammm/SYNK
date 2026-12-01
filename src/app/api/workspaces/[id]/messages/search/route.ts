import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { searchAllMessages } from "@/features/workspaces/admin";

type Context = { params: Promise<{ id: string }> };

// Admins only: searches every message, private channels and direct messages included. Each search is audited.
export async function GET(request: Request, context: Context) {
  await connection();
  return api(async () => ({
    messages: await searchAllMessages((await requireUser()).id, (await context.params).id, { query: new URL(request.url).searchParams.get("query") ?? "" }),
  }));
}
