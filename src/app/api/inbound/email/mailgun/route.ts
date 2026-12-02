import { api, AppError } from "@/lib/errors";
import { receiveEmail, validMailgunSignature } from "@/features/chat/channel-email";

// Mailgun inbound route ("forward" action), posting multipart form data.
export async function POST(request: Request) {
  return api(async () => {
    const form = await request.formData();
    const field = (name: string) => String(form.get(name) ?? "");
    if (!validMailgunSignature({ timestamp: field("timestamp"), token: field("token"), signature: field("signature") })) throw new AppError(401, "Invalid signature.");
    return receiveEmail({ recipient: field("recipient"), from: field("from") || field("sender"), subject: field("subject"), text: field("stripped-text") || field("body-plain"), messageId: field("Message-Id") });
  });
}
