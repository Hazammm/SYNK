import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { listAudit } from "@/features/audit/service";

type Context = { params: Promise<{ id: string }> };

// Admins only: the newest 200 administrative changes in this workspace.
export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => ({ entries: await listAudit((await requireUser()).id, (await context.params).id) }));
}
