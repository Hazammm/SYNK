import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { readWrite } from "@/lib/write-request";
import { getCalendarSetting, setCalendarSetting } from "@/features/account/calendar";

export async function GET() {
  return api(async () => getCalendarSetting((await requireUser()).id));
}

// Body { enabled }. 409 means Google Calendar access must be granted first.
export async function PUT(request: Request) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    return setCalendarSetting(user.id, body);
  });
}
