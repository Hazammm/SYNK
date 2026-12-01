import { connection } from "next/server";
import { api } from "@/lib/errors";
import { apiListChannels, authenticateApiToken } from "@/features/apps/platform";

// Public API: send "Authorization: Bearer synk_..." with a token from the Apps page.
export async function GET(request: Request) {
  await connection();
  return api(async () => ({ channels: await apiListChannels(await authenticateApiToken(request.headers.get("authorization"))) }));
}
