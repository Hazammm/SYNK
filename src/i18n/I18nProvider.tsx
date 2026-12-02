"use client";

import { createContext, useContext } from "react";
import { dictionaries, type Dictionary, type Locale } from "./dictionaries";

const I18n = createContext<{ locale: Locale; t: Dictionary }>({ locale: "en", t: dictionaries.en });

// The root layout picks the language from the person's cookie and passes it here for client components.
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <I18n.Provider value={{ locale, t: dictionaries[locale] }}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);
