"use client";

import { usePathname } from "next/navigation";
import { signIn } from "next-auth/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/Primitives";
import { request } from "@/lib/client-http";
import { NOTIFICATIONS_CHANGED } from "@/lib/events";
import { syncUrl } from "@/features/tickets/ui";
import { Section, useSaving } from "./PersonalSettings";
import shared from "./Settings.module.css";
import styles from "./DueCalendar.module.css";

type Setting = { available: boolean; connected: boolean; enabled: boolean; ask: boolean };
const PATH = "/api/me/due-calendar";
// Synk only links a Google account that has the person's own email address.
const WHICH_ACCOUNT = "Choose the Google account with the same email address as your Synk account.";
// The popup and the settings section can be on screen together, so each answer from the server reaches both.
const CHANGED = "synk-due-calendar-changed";
const publish = (setting: Setting) => { window.dispatchEvent(new CustomEvent(CHANGED, { detail: setting })); return setting; };
const load = () => request<Setting>(PATH).then(publish);
// A refusal can mean that Synk's access is gone, so the setting is read again to offer Connect.
const save = (change: object) => request<Setting>(PATH, { method: "PUT", body: JSON.stringify(change) })
  .then(publish, async error => { await load().catch(() => undefined); throw error; });

// To Google's consent screen and back to this page, where the popup finishes turning it on.
async function connect() {
  const back = new URL(window.location.href);
  back.searchParams.set("dueCalendar", "connected");
  await signIn("google", { callbackUrl: back.pathname + back.search }, {
    scope: "openid email profile https://www.googleapis.com/auth/calendar.app.created", access_type: "offline", prompt: "consent", include_granted_scopes: "true",
  });
  return "";
}

function useDueCalendar() {
  const [setting, setSetting] = useState<Setting | null>(null);
  const { busy, run, feedback } = useSaving();
  useEffect(() => {
    const show = (event: Event) => setSetting((event as CustomEvent<Setting>).detail);
    window.addEventListener(CHANGED, show);
    return () => window.removeEventListener(CHANGED, show);
  }, []);
  const turn = (on: boolean) => void run(async () => {
    const { enabled } = await save({ enabled: on });
    return enabled ? "Your due dates are in Google Calendar." : "Due dates are no longer sent to Google Calendar.";
  });
  const startButton = setting?.connected
    ? <Button variant="primary" disabled={busy} onClick={() => turn(true)}>{busy ? "Turning on…" : "Turn on"}</Button>
    : <Button variant="primary" disabled={busy} onClick={() => void run(connect)}>Connect Google Calendar</Button>;
  return { setting, busy, feedback, turn, startButton };
}

// Hidden when Google sign-in is not configured.
export function DueCalendarSetting() {
  const { setting, busy, feedback, turn, startButton } = useDueCalendar();
  useEffect(() => { void load().catch(() => undefined); }, []);
  if (!setting?.available) return null;
  return <Section title="Due dates in Google Calendar" description="Synk makes its own calendar in your Google account and keeps the open tickets assigned to you in it, with reminders before each one is due. It does this without access to your other events.">
    <div className={shared.actions}>
      {setting.enabled ? <Button disabled={busy} onClick={() => turn(false)}>{busy ? "Turning off…" : "Turn off"}</Button> : startButton}
      <span className={shared.hint}>{setting.enabled ? "On." : setting.connected ? "Off." : WHICH_ACCOUNT}</span>
    </div>
    {feedback}
  </Section>;
}

// A small popup for someone who has a ticket due and has not answered it before. It leaves the page usable and the
// focus where it is.
export function DueCalendarPrompt() {
  const { setting, feedback, turn, startButton } = useDueCalendar();
  const [view, setView] = useState<"hidden" | "open" | "closed">("hidden");
  const box = useRef<HTMLDivElement>(null);
  const inChat = usePathname().includes("/chat");
  const open = setting !== null && view === "open";

  const close = () => {
    setView("closed");
    if (setting?.ask) void save({ dismissed: true }).catch(() => undefined);
  };
  const loaded = useEffectEvent(({ ask, connected }: Setting) => {
    // Back from Google's consent screen: finish turning it on, if access was given.
    const returned = new URLSearchParams(window.location.search).get("dueCalendar") === "connected";
    if (returned) syncUrl({ dueCalendar: undefined });
    if (ask || (returned && connected)) setView(current => current === "closed" ? current : "open");
    if (returned && connected) turn(true);
  });
  // An alert may mean that a ticket was just assigned, so it is checked again then.
  useEffect(() => {
    const check = () => void load().then(setting => loaded(setting)).catch(() => undefined);
    check();
    window.addEventListener(NOTIFICATIONS_CHANGED, check);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, check);
  }, []);
  const escape = useEffectEvent((event: KeyboardEvent) => {
    const from = event.target as HTMLElement;
    // Escape pressed in a message box, menu or dialog is meant for that.
    if (event.key === "Escape" && (from.matches("body, #synk-main") || box.current?.contains(from))) close();
  });
  useEffect(() => {
    if (!open) return;
    const listen = (event: KeyboardEvent) => escape(event);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, [open]);

  if (!open) return null;
  return <div ref={box} role="dialog" aria-labelledby="due-calendar-title" className={styles.prompt} data-chat={inChat}>
    <h2 id="due-calendar-title" dir="auto" aria-live="polite">{setting.enabled ? "Your due dates are in Google Calendar." : "Put your due dates in Google Calendar?"}</h2>
    <p dir="auto" className={shared.muted}>{setting.enabled ? "You can turn this off in Settings, under Notifications." : `Synk makes its own calendar for the tickets assigned to you, with reminders before each one is due. It does this without access to your other events.${setting.connected ? "" : ` ${WHICH_ACCOUNT}`}`}</p>
    {!setting.enabled && feedback}
    <div className={shared.actions}>
      {setting.enabled ? <Button onClick={close}>Close</Button> : <>{startButton}<Button variant="quiet" onClick={close}>Not now</Button></>}
    </div>
  </div>;
}
