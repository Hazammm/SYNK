import { api } from "@/lib/errors";
import { apiListChannels, authenticateApiToken } from "@/features/apps/platform";

// Public API: send "Authorization: Bearer synk_..." with a token from the Apps page. Reading the request's
// headers keeps this route dynamic.
export async function GET(request: Request) {
  return api(async () => ({ channels: await apiListChannels(await authenticateApiToken(request.headers.get("authorization"))) }));
}
