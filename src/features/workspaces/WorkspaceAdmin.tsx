"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button, Input, SkeletonList } from "@/components/Primitives";
import { messageOf, request } from "@/lib/client-http";
import { Section, useSaving } from "@/features/account/PersonalSettings";
import BillingSettings from "@/features/billing/BillingSettings";
import type { TimerAway } from "@/lib/time-types";
import styles from "@/features/account/Settings.module.css";

type Settings = { id: string; name: string; invitePolicy: "ADMINS" | "EVERYONE"; allowedEmailDomains: string[]; requireGoogleSignIn: boolean; messageRetentionDays: number | null; legalHold: boolean; timerAway: TimerAway };
type Analytics = {
  members: number; newMembers: number; channels: number;
  messages: { week: number; month: number }; activeMembers: { week: number; month: number };
  tickets: { created: number; completed: number }; daily: { date: string; messages: number }[];
};

const TIMER_AWAY: [TimerAway, string, string, string][] = [
  ["ALERT", "Alert workspace admins", "The timer keeps running. The person is told too.", "Admins will be alerted when a timer is left running."],
  ["PAUSE", "Alert workspace admins and pause the timer", "The timer stops at the moment they left, so the time away is not counted.", "Admins will be alerted and the timer will pause."],
  ["OFF", "Do nothing", "", "Timers left running will be ignored."],
];

// Workspace admin: rename, who can invite, usage and a data export.
export default function WorkspaceAdmin({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [name, setName] = useState("");
  const [domains, setDomains] = useState("");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const rename = useSaving(), policy = useSaving(), join = useSaving(), retention = useSaving(), away = useSaving();

  useEffect(() => {
    request<{ workspace: Settings }>(`/api/workspaces/${workspaceId}`).then(result => {
      setSettings(result.workspace);
      setName(result.workspace.name);
      setDomains(result.workspace.allowedEmailDomains.join(", "));
    }).catch(cause => setError(messageOf(cause)));
    request<{ analytics: Analytics }>(`/api/workspaces/${workspaceId}/analytics`).then(result => setAnalytics(result.analytics)).catch(cause => setError(messageOf(cause)));
  }, [workspaceId]);

  const save = (body: Partial<Settings>, done: string, saving: typeof rename) => void saving.run(async () => {
    setSettings(current => current && { ...current, ...body }); // shown straight away, put back if saving fails
    try {
      setSettings((await request<{ workspace: Settings }>(`/api/workspaces/${workspaceId}`, { method: "PATCH", body: JSON.stringify(body) })).workspace);
    } catch (cause) { setSettings(settings); throw cause; }
    router.refresh();
    return done;
  });

  if (error) return <p role="alert" className={styles.error}>{error}</p>;
  if (!settings) return <SkeletonList label="Loading workspace settings…" height={140} />;
  const peak = Math.max(1, ...(analytics?.daily.map(day => day.messages) ?? [0]));
  // On a tie, prefer the most recent day so "busiest" tracks current activity.
  const busiest = analytics?.daily.reduce((top, day) => (day.messages >= top.messages ? day : top), analytics.daily[0]);
  const dayName = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return <>
    <Section title="Workspace name" description="Shown in the sidebar, in invitations and to everyone in the workspace.">
      <form className={styles.form} onSubmit={event => { event.preventDefault(); save({ name }, "Workspace renamed.", rename); }}>
        <label>Name<Input required maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label>
        <div className={styles.actions}><Button variant="primary" disabled={rename.busy || !name.trim() || name.trim() === settings.name}>{rename.busy ? "Renaming…" : "Rename"}</Button>{rename.feedback}</div>
      </form>
    </Section>
    <Section title="Who can invite people" description="Admins can always invite. You can let every member invite teammates too.">
      <label className={styles.switchRow}>
        <span><strong>Every member can invite</strong><small>Members see the invite box under Settings, Members.</small></span>
        <input type="checkbox" role="switch" aria-checked={settings.invitePolicy === "EVERYONE"} checked={settings.invitePolicy === "EVERYONE"} disabled={policy.busy}
          onChange={event => save({ invitePolicy: event.target.checked ? "EVERYONE" : "ADMINS" }, event.target.checked ? "Every member can invite now." : "Only admins can invite now.", policy)} />
      </label>
      {policy.feedback}
    </Section>
    <Section title="Who can join" description="Limit invites and added members to certain email domains, and optionally require Google sign-in.">
      <form className={styles.form} onSubmit={event => { event.preventDefault(); save({ allowedEmailDomains: domains.split(/[\s,]+/).filter(Boolean) }, "Allowed email domains updated.", join); }}>
        <label>Allowed email domains<Input value={domains} onChange={event => setDomains(event.target.value)} placeholder="acme.com, contractor.acme.com" /></label>
        <p className={styles.hint}>Leave empty to allow any domain. Invites and added members must match.</p>
        <div className={styles.actions}><Button variant="primary" disabled={join.busy}>Save domains</Button></div>
      </form>
      <label className={styles.switchRow}>
        <span><strong>Require Google sign-in</strong><small>New members must join with Google. Password-only invites are blocked.</small></span>
        <input type="checkbox" role="switch" aria-checked={settings.requireGoogleSignIn} checked={settings.requireGoogleSignIn} disabled={join.busy}
          onChange={event => save({ requireGoogleSignIn: event.target.checked }, event.target.checked ? "Google sign-in is required for new members." : "Password sign-in is allowed again.", join)} />
      </label>
      {join.feedback}
    </Section>
    <Section title="Timers left running" description="When someone closes Synk for 10 minutes and their timer is still running.">
      <fieldset className={styles.choices} disabled={away.busy}>
        <legend className="sr-only">Timers left running</legend>
        {TIMER_AWAY.map(([value, label, hint, done]) => <label key={value}>
          <input type="radio" name="timerAway" value={value} checked={settings.timerAway === value} onChange={() => save({ timerAway: value }, done, away)} />
          <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
        </label>)}
      </fieldset>
      {away.feedback}
    </Section>
    <BillingSettings workspaceId={workspaceId} />
    <EmojiAdmin workspaceId={workspaceId} />
    <Section title="Usage" description="Activity in this workspace. Deleted messages are not counted.">
      {!analytics ? <SkeletonList label="Loading usage…" rows={2} height={72} /> : <>
        <dl className={styles.stats}>
          <div><dt>Members</dt><dd>{analytics.members}</dd><small>{analytics.newMembers} joined in 30 days</small></div>
          <div><dt>Active this week</dt><dd>{analytics.activeMembers.week}</dd><small>{analytics.activeMembers.month} in 30 days</small></div>
          <div><dt>Messages this week</dt><dd>{analytics.messages.week}</dd><small>{analytics.messages.month} in 30 days</small></div>
          <div><dt>Tickets in 30 days</dt><dd>{analytics.tickets.created}</dd><small>{analytics.tickets.completed} completed</small></div>
          <div><dt>Open channels</dt><dd>{analytics.channels}</dd></div>
        </dl>
        <figure className={styles.daily}>
          <div aria-hidden="true">{analytics.daily.map(day => <span key={day.date} title={`${dayName(day.date)}: ${day.messages} messages`} style={{ height: `${Math.round((day.messages / peak) * 100)}%` }} />)}</div>
          <figcaption>Messages per day, last 14 days. {busiest && busiest.messages > 0 ? `Busiest: ${dayName(busiest.date)}, ${busiest.messages} ${busiest.messages === 1 ? "message" : "messages"}.` : "No messages yet."}</figcaption>
        </figure>
      </>}
    </Section>
    <Section title="Export data" description="Download members, public channels with their messages, and projects with their tickets as a JSON file. Private channels and direct messages are not included.">
      <a className={styles.download} href={`/api/workspaces/${workspaceId}/export`} download><Download size={15} aria-hidden="true" /> Download export</a>
    </Section>
    <Retention settings={settings} onSave={(body, done) => save(body, done, retention)} saving={retention} />
    <MessageSearch workspaceId={workspaceId} />
    <ScimProvisioning workspaceId={workspaceId} />
    <AuditLog workspaceId={workspaceId} />
  </>;
}

type AuditEntry = { id: string; action: string; target: string; actor: string | null; createdAt: string };
const AUDIT_LABELS: Record<string, string> = {
  "member.removed": "Removed a member", "invites.sent": "Sent invitations", "invite.revoked": "Revoked an invitation",
  "workspace.settings": "Changed workspace settings", "workspace.exported": "Exported workspace data",
  "channel.settings": "Changed a channel", "channel.member_removed": "Removed someone from a channel",
  "project.created": "Created a project", "project.access": "Changed project access",
  "repository.linked": "Linked a repository", "repository.unlinked": "Unlinked a repository", "repository.updates": "Changed repository updates",
  "app.created": "Added an app", "app.deleted": "Removed an app",
  "messages.searched": "Searched all messages",
  "member.provisioned": "Added a member through SCIM",
  "workflow.created": "Created a workflow", "workflow.deleted": "Deleted a workflow",
};

// Who changed what in this workspace's administration, newest first.
function AuditLog({ workspaceId }: { workspaceId: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ entries: AuditEntry[] }>(`/api/workspaces/${workspaceId}/audit`).then(result => setEntries(result.entries)).catch(cause => setError(messageOf(cause)));
  }, [workspaceId]);
  return <Section title="Audit log" description="Changes to members, invitations, settings, channels, projects, repositories and apps. Only admins can see this.">
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!entries && !error && <SkeletonList label="Loading the audit log…" rows={3} height={32} />}
    {entries && !entries.length && <p className={styles.muted}>Nothing has been changed yet.</p>}
    {entries && entries.length > 0 && <ul className={styles.workspaces} aria-label="Audit log entries">{entries.map(entry => <li key={entry.id}>
      <span><strong>{AUDIT_LABELS[entry.action] ?? entry.action}</strong> · {entry.target}</span>
      <small>{entry.actor ?? "A former member"} · {new Date(entry.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
    </li>)}</ul>}
  </Section>;
}

function EmojiAdmin({ workspaceId }: { workspaceId: string }) {
  const [items, setItems] = useState<Array<{ shortcode: string; url: string }>>([]);
  const [shortcode, setShortcode] = useState("");
  const [error, setError] = useState("");
  const saving = useSaving();
  const load = useCallback(() => { request<{ emoji: Array<{ shortcode: string; url: string }> }>(`/api/workspaces/${workspaceId}/emoji`).then(result => setItems(result.emoji)).catch(cause => setError(messageOf(cause))); }, [workspaceId]);
  useEffect(() => { load(); }, [load]);
  const upload = (file: File | undefined) => {
    if (!file) return;
    if (!shortcode.trim()) {
      setError("Add a shortcode before choosing an image.");
      return;
    }
    setError("");
    void saving.run(async () => {
      const body = new FormData();
      body.append("file", file);
      body.append("shortcode", shortcode);
      const response = await fetch(`/api/workspaces/${workspaceId}/emoji`, { method: "POST", body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "The emoji could not be uploaded.");
      setShortcode("");
      load();
      return `:${result.emoji?.shortcode ?? shortcode}: added.`;
    });
  };
  const remove = (code: string) => void saving.run(async () => {
    await request(`/api/workspaces/${workspaceId}/emoji/${code}`, { method: "DELETE" });
    load();
    return `:${code}: removed.`;
  });
  return <Section title="Custom emoji" description="Workspace emoji appear in the composer and as reactions. PNG, JPEG, GIF or WebP, up to 2 MB.">
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <form className={styles.form} onSubmit={event => event.preventDefault()}>
      <label>Shortcode<Input value={shortcode} onChange={event => setShortcode(event.target.value.toLowerCase())} placeholder="party-parrot" maxLength={32} /></label>
      <input type="file" aria-label="Emoji image" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => { upload(event.target.files?.[0]); event.target.value = ""; }} />
    </form>
    {saving.feedback}
    <ul className={styles.workspaces}>
      {items.map(item => <li key={item.shortcode}><span><strong>:{item.shortcode}:</strong></span><Button type="button" variant="quiet" onClick={() => remove(item.shortcode)}>Remove</Button></li>)}
    </ul>
  </Section>;
}

// How long messages are kept, and a legal hold that pauses deletion.
function Retention({ settings, onSave, saving }: { settings: Settings; onSave: (body: Partial<Settings>, done: string) => void; saving: ReturnType<typeof useSaving> }) {
  const [days, setDays] = useState(settings.messageRetentionDays ? String(settings.messageRetentionDays) : "");
  return <Section title="Message retention" description="Delete messages older than a number of days, checked continuously. Deleted messages cannot be recovered. A legal hold pauses all deletion.">
    <form className={styles.form} onSubmit={event => { event.preventDefault(); onSave({ messageRetentionDays: days ? Number(days) : null }, days ? `Messages older than ${days} days will be deleted.` : "Messages are kept forever."); }}>
      <label>Keep messages for (days)<Input type="number" min={1} max={3650} placeholder="Forever" value={days} onChange={event => setDays(event.target.value)} /></label>
      <Button variant="primary" disabled={saving.busy}>Save retention</Button>
    </form>
    <label className={styles.switchRow}>
      <span><strong>Legal hold</strong><small>Keeps every message, whatever the retention setting, until it is turned off.</small></span>
      <input type="checkbox" role="switch" aria-checked={settings.legalHold} checked={settings.legalHold} disabled={saving.busy} onChange={event => onSave({ legalHold: event.target.checked }, event.target.checked ? "Legal hold is on. Nothing will be deleted." : "Legal hold is off.")} />
    </label>
    {saving.feedback}
  </Section>;
}

// SCIM: lets an identity provider (Okta, Microsoft Entra ID) add and remove members automatically.
function ScimProvisioning({ workspaceId }: { workspaceId: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const saving = useSaving();
  useEffect(() => { request<{ enabled: boolean }>(`/api/workspaces/${workspaceId}/scim`).then(result => setEnabled(result.enabled)).catch(() => undefined); }, [workspaceId]);
  const create = () => void saving.run(async () => {
    setToken((await request<{ token: string }>(`/api/workspaces/${workspaceId}/scim`, { method: "POST", body: "{}" })).token); setEnabled(true);
    return "Copy the token now. It will not be shown again.";
  });
  const revoke = () => void saving.run(async () => {
    await request(`/api/workspaces/${workspaceId}/scim`, { method: "DELETE" }); setEnabled(false); setToken("");
    return "SCIM provisioning is off.";
  });
  if (enabled === null) return null;
  return <Section title="SCIM provisioning" description="Let your identity provider add, update and remove members. In it, set the SCIM base URL to this site's address followed by /api/scim/v2 and use a bearer token from here.">
    {token && <p><code>{token}</code></p>}
    <div className={styles.actions}>
      <Button variant="primary" disabled={saving.busy} onClick={create}>{enabled ? "Make a new token" : "Turn on SCIM"}</Button>
      {enabled && <Button disabled={saving.busy} onClick={revoke}>Turn off</Button>}
      <span className={styles.hint}>{enabled ? "On. A new token replaces the old one." : "Off."}</span>
    </div>
    {saving.feedback}
  </Section>;
}

type FoundMessage = { id: string; text: string; at: string; deleted: boolean; author: string; place: string };

// Search every message, private channels and direct messages included. Each search is recorded in the audit log.
function MessageSearch({ workspaceId }: { workspaceId: string }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoundMessage[] | null>(null);
  const [error, setError] = useState("");
  const search = async (event: React.FormEvent) => {
    event.preventDefault(); setError("");
    try { setResults((await request<{ messages: FoundMessage[] }>(`/api/workspaces/${workspaceId}/messages/search?query=${encodeURIComponent(query)}`)).messages); }
    catch (cause) { setError(messageOf(cause)); }
  };
  return <Section title="Search all messages" description="For investigations: searches every message, including private channels and direct messages. Every search is recorded in the audit log.">
    <form className={styles.form} onSubmit={search}>
      <label>Words<Input value={query} maxLength={200} onChange={event => setQuery(event.target.value)} /></label>
      <Button variant="primary">Search</Button>
    </form>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {results && !results.length && <p className={styles.muted}>No messages matched.</p>}
    {results && results.length > 0 && <ul className={styles.workspaces} aria-label="Matching messages">{results.map(item => <li key={item.id}>
      <span><strong>{item.place} · {item.author}</strong> {item.deleted ? "(deleted) " : ""}{item.text}</span>
      <small>{new Date(item.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
    </li>)}</ul>}
  </Section>;
}
