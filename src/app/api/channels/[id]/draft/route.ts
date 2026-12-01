import { connection } from "next/server";
import { requireUser } from "@/lib/session";
import { api } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getDraft, saveDraft } from "@/features/chat/manage";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  return api(async () => getDraft((await requireUser()).id, (await context.params).id));
}

// Body { body }. The composer saves a second after you stop typing; an empty body removes the draft.
export async function PUT(request: Request, context: Context) {
  return api(async () => {
    const user = await requireUser();
    assertSameOrigin(request);
    rateLimit(`draft:${user.id}`, 120);
    return saveDraft(user.id, (await context.params).id, await readJson(request, 64_000));
  });
}
