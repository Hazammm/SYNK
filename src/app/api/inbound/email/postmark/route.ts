import { api, AppError } from "@/lib/errors";
import { receiveEmail, validPostmarkAuth } from "@/features/chat/channel-email";

type Postmark = { OriginalRecipient?: string; ToFull?: { Email?: string }[]; From?: string; Subject?: string; StrippedTextReply?: string; TextBody?: string; MessageID?: string };

// Postmark inbound webhook (JSON). Set its URL with basic auth, the password being POSTMARK_INBOUND_SECRET:
// https://synk:<secret>@your-host/api/inbound/email/postmark
export async function POST(request: Request) {
  return api(async () => {
    if (!validPostmarkAuth(request.headers.get("authorization"))) throw new AppError(401, "Invalid credentials.");
    const mail = await request.json() as Postmark;
    return receiveEmail({ recipient: mail.OriginalRecipient || mail.ToFull?.[0]?.Email || "", from: mail.From ?? "", subject: mail.Subject ?? "", text: mail.StrippedTextReply || mail.TextBody || "", messageId: mail.MessageID });
  });
}
