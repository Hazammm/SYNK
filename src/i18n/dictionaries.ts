// The words Synk shows in each language. English is the default and the source of the shape; every other
// language must have the same keys (TypeScript checks this). Text not listed here is still shown in English.
const en = {
  nav: {
    home: "Home", activity: "Activity", board: "Board", docs: "Docs", time: "Time", more: "More",
    overview: "Overview", people: "People", apps: "Apps", settings: "Settings", navigation: "Workspace navigation",
  },
  create: {
    button: "Create new", menu: "Create",
    message: "Message", messageHint: "Start a conversation",
    channel: "Channel", channelHint: "Start a group conversation",
    ticket: "Ticket", ticketHint: "Track a piece of work",
    page: "Page", pageHint: "Write it down in Docs",
  },
  topbar: { search: "Search {workspace}", askAi: "Ask Synk AI" },
  settings: {
    title: "Settings", subtitle: "Manage your account, how Synk looks, and the workspaces you belong to.",
    sections: {
      profile: "Profile", status: "Status", notifications: "Notifications", appearance: "Appearance", security: "Password and security",
      workspaces: "Workspaces", members: "Members", admin: "Workspace admin", assistant: "AI assistant",
    },
    language: {
      title: "Language", description: "The language Synk uses for menus and settings on this device. Messages are shown as written.",
      label: "Language", saved: "Language changed.",
    },
  },
  languages: { en: "English", ur: "اردو (Urdu)" },
};

export type Dictionary = typeof en;

const ur: Dictionary = {
  nav: {
    home: "ہوم", activity: "سرگرمی", board: "بورڈ", docs: "دستاویزات", time: "وقت", more: "مزید",
    overview: "جائزہ", people: "لوگ", apps: "ایپس", settings: "ترتیبات", navigation: "ورک اسپیس نیویگیشن",
  },
  create: {
    button: "نیا بنائیں", menu: "بنائیں",
    message: "پیغام", messageHint: "بات چیت شروع کریں",
    channel: "چینل", channelHint: "گروپ میں بات چیت شروع کریں",
    ticket: "ٹکٹ", ticketHint: "کسی کام کا حساب رکھیں",
    page: "صفحہ", pageHint: "دستاویزات میں لکھیں",
  },
  topbar: { search: "{workspace} میں تلاش کریں", askAi: "Synk AI سے پوچھیں" },
  settings: {
    title: "ترتیبات", subtitle: "اپنا اکاؤنٹ، Synk کی شکل، اور اپنی ورک اسپیسز کا انتظام کریں۔",
    sections: {
      profile: "پروفائل", status: "اسٹیٹس", notifications: "اطلاعات", appearance: "ظاہری شکل", security: "پاس ورڈ اور حفاظت",
      workspaces: "ورک اسپیسز", members: "اراکین", admin: "ورک اسپیس ایڈمن", assistant: "AI معاون",
    },
    language: {
      title: "زبان", description: "اس ڈیوائس پر مینیو اور ترتیبات کی زبان۔ پیغامات ویسے ہی دکھائے جاتے ہیں جیسے لکھے گئے۔",
      label: "زبان", saved: "زبان تبدیل ہو گئی۔",
    },
  },
  languages: { en: "English", ur: "اردو (Urdu)" },
};

export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "synk-locale";
export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);
export const directionOf = (locale: Locale) => (locale === "ur" ? "rtl" : "ltr");
export const dictionaries: Record<Locale, Dictionary> = { en, ur };

// Fills {name} placeholders.
export const format = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
