import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE, type Locale } from "./dictionaries";

// The language chosen in Settings, kept in a cookie so the server renders the right words and direction.
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : "en";
}
