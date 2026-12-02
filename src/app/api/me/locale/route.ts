import { z } from "zod";
import { api } from "@/lib/errors";
import { readWrite } from "@/lib/write-request";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/dictionaries";
import { cookies } from "next/headers";

// Body { locale: "en" | "ur" }. Saved for a year on this device.
export async function PUT(request: Request) {
  return api(async () => {
    const { body } = await readWrite(request);
    const { locale } = z.object({ locale: z.enum(LOCALES) }).strict().parse(body);
    (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax", httpOnly: false });
    return { locale };
  });
}
