import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { deletePushSubscription, pushPublicKey, savePushSubscription } from "@/features/notifications/push";

// { publicKey } is null when this server has no VAPID keys, and the browser option stays hidden.
export async function GET() {
  return api(async () => { await requireUser(); return { publicKey: pushPublicKey() }; });
}

// Body: the browser's PushSubscription JSON ({ endpoint, keys: { p256dh, auth } }).
export async function POST(request: Request) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return savePushSubscription(user.id, body);
  }, 201);
}

// Body { endpoint }.
export async function DELETE(request: Request) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return deletePushSubscription(user.id, body);
  });
}
