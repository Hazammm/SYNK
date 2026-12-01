import { api } from "@/lib/errors";
import { readJson } from "@/lib/http";
import { apiPostMessage, authenticateApiToken } from "@/features/apps/platform";

// Public API: body { channelId, text }. Posts as the token, labelled with its name.
export async function POST(request: Request) {
  return api(async () => {
    const token = await authenticateApiToken(request.headers.get("authorization"));
    return apiPostMessage(token, await readJson(request));
  }, 201);
}
