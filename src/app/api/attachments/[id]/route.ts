import { requireUser } from "@/lib/session";
import { errorResponse } from "@/lib/errors";
import { attachmentHeaders, isPdf, readAttachment } from "@/lib/attachments";

// ?preview=1 opens a real PDF in the browser's viewer; everything else keeps the safe download headers.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { attachment, data } = await readAttachment(user.id, (await context.params).id);
    const preview = new URL(request.url).searchParams.get("preview") === "1" && isPdf(attachment, data);
    return new Response(new Uint8Array(data), { headers: attachmentHeaders(attachment, preview) });
  } catch (error) {
    return errorResponse(error);
  }
}
