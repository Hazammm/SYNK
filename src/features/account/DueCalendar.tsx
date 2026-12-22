"use client";

import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/Primitives";
import { request } from "@/lib/client-http";
import { Section, useSaving } from "./PersonalSettings";
import shared from "./Settings.module.css";

type Setting = { available: boolean; connected: boolean; enabled: boolean; ask: boolean };
const PATH = "/api/me/due-calendar";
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
      <span className={shared.hint}>{setting.enabled ? "On." : "Off."}</span>
    </div>
    {feedback}
  </Section>;
}
