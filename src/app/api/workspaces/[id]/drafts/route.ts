import { connection } from "next/server";
import { requireUser } from "@/lib/session";
import { api } from "@/lib/errors";
import { listDrafts } from "@/features/chat/manage";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  return api(async () => ({ drafts: await listDrafts((await requireUser()).id, (await context.params).id) }));
}
