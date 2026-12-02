"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, Bookmark, BookmarkCheck, Clock3, FilePen, FileText, Forward, Hash, Link2, Lock, Mail, MailOpen, Megaphone, MessagesSquare, X } from "lucide-react";
import { Avatar, Button, Input, SkeletonList } from "@/components/Primitives";
import Modal from "@/components/Modal";
import { initialsOf } from "@/components/ProfileMenu";
import type { ChannelSummary, ChatMessage, DraftItem, SavedItem, ThreadSummary } from "@/lib/chat-types";
import { messageOf, request } from "./client";
import styles from "./Chat.module.css";

type Member = { role: "ADMIN" | "MEMBER" | "GUEST"; user: { id: string; name: string | null; email: string | null } };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// The address of a message: opening it jumps to the message in its channel.
export const messageLink = (message: { id: string; channelId: string; workspaceId?: string }, workspaceId: string) =>
  `${window.location.origin}/w/${message.workspaceId ?? workspaceId}/chat/${message.channelId}?message=${message.id}`;

// Save for later, copy link and mark unread, shown in a message's action bar.
export function MessageExtraActions({ message, workspaceId, onStatus }: { message: ChatMessage; workspaceId: string; onStatus: (text: string) => void }) {
  const [saved, setSaved] = useState(Boolean(message.saved));
  const [forwarding, setForwarding] = useState(false);
  const run = async (action: () => Promise<string>) => { try { onStatus(await action()); } catch (error) { onStatus(messageOf(error)); } };
  const remind = async () => {
    const when = window.prompt("Remind you when? Try 20m, 1h, tomorrow, or 2026-12-01 09:30", "1h");
    if (!when) return "Reminder cancelled.";
    const { parseReminderWhen } = await import("@/lib/reminder-parse");
    const dueAt = parseReminderWhen(when) ?? (when.match(/^\d{4}-/) ? new Date(when) : null);
    if (!dueAt || Number.isNaN(dueAt.getTime())) throw new Error("Could not read that time. Try 20m, 1h or tomorrow.");
    await request(`/api/workspaces/${workspaceId}/reminders`, { method: "POST", body: JSON.stringify({ messageId: message.id, dueAt: dueAt.toISOString() }) });
    return `Reminder set for ${dueAt.toLocaleString()}.`;
  };
  return <>
    <button type="button" className={styles.actionBtn} aria-label={saved ? "Remove from saved items" : "Save for later"} title={saved ? "Remove from saved items" : "Save for later"}
      onClick={() => void run(async () => { const result = await request<{ saved: boolean }>(`/api/messages/${message.id}/save`, { method: "POST" }); setSaved(result.saved); return result.saved ? "Saved for later." : "Removed from saved items."; })}>
      {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
    </button>
    <button type="button" className={styles.actionBtn} aria-label="Copy link to message" title="Copy link"
      onClick={() => void run(async () => { await navigator.clipboard.writeText(messageLink(message, workspaceId)); return "Link copied."; })}>
      <Link2 size={14} />
    </button>
    <button type="button" className={styles.actionBtn} aria-label="Mark unread from here" title="Mark unread"
      onClick={() => void run(async () => { await request(`/api/messages/${message.id}/unread`, { method: "POST" }); return "Marked unread from this message."; })}>
      <MailOpen size={14} />
    </button>
    <button type="button" className={styles.actionBtn} aria-label="Remind me" title="Remind me"
      onClick={() => void run(remind)}>
      <Clock3 size={14} />
    </button>
    {!message.poll && <button type="button" className={styles.actionBtn} aria-label="Forward message" title="Forward"
      onClick={() => setForwarding(true)}>
      <Forward size={14} />
    </button>}
    {forwarding && <ForwardDialog message={message} workspaceId={workspaceId} onClose={() => setForwarding(false)} onDone={onStatus} />}
  </>;
}

// A conversation's name as the sidebar shows it: #channel, or the other person in a direct message.
const conversationName = (channel: ChannelSummary) =>
  channel.type === "PUBLIC" || channel.type === "PRIVATE" ? `#${channel.name}` : channel.otherUser?.name ?? channel.name ?? "Direct message";

// Picks a conversation you belong to and posts a copy of the message there, labelled as forwarded.
function ForwardDialog({ message, workspaceId, onClose, onDone }: { message: ChatMessage; workspaceId: string; onClose: () => void; onDone: (text: string) => void }) {
  const [channels, setChannels] = useState<ChannelSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ channels: ChannelSummary[] }>(`/api/workspaces/${workspaceId}/channels`)
      .then(result => setChannels(result.channels.filter(channel => channel.joined && !channel.archived)))
      .catch(cause => setError(messageOf(cause)));
  }, [workspaceId]);
  const shown = (channels ?? []).filter(channel => conversationName(channel).toLowerCase().includes(query.trim().toLowerCase()));
  const send = async (channel: ChannelSummary) => {
    setBusy(true); setError("");
    try {
      await request(`/api/messages/${message.id}/forward`, { method: "POST", body: JSON.stringify({ channelId: channel.id, clientId: crypto.randomUUID() }) });
      onDone(`Forwarded to ${conversationName(channel)}.`);
      onClose();
    } catch (cause) { setError(messageOf(cause)); setBusy(false); }
  };
  return <Modal label="Forward message" className={styles.dialog} onClose={onClose}>
    <section className={styles.setup}>
      <div className={styles.setupHeader}><h2>Forward message</h2><button type="button" className={styles.iconBtn} aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <Input aria-label="Find a conversation" placeholder="Find a channel or person" value={query} onChange={event => setQuery(event.target.value)} autoFocus />
      {!channels && !error && <SkeletonList label="Loading conversations…" rows={3} height={32} />}
      {channels && !shown.length && <p className={styles.settingsNotice}>No conversation matches.</p>}
      <ul className={styles.settingsMembers}>{shown.map(channel => <li key={channel.id}>
        {channel.type === "PRIVATE" ? <Lock size={14} aria-hidden="true" /> : channel.type === "PUBLIC" ? <Hash size={14} aria-hidden="true" /> : <MessagesSquare size={14} aria-hidden="true" />}
        <span className={styles.settingsMember}>{conversationName(channel)}</span>
        <Button variant="secondary" disabled={busy} onClick={() => void send(channel)}>Send</Button>
      </li>)}</ul>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>
  </Modal>;
}

// Rename, posting rules, privacy, archiving and removing members. For the creator and workspace admins.
export function ChannelSettingsModal({ channel, viewerId, onClose, onChanged }: {
  channel: ChannelSummary; viewerId: string; onClose: () => void; onChanged: (channel: ChannelSummary) => void;
}) {
  const [name, setName] = useState(channel.name ?? "");
  const [members, setMembers] = useState<Member[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    request<{ members: Member[] }>(`/api/channels/${channel.id}/members`).then(result => setMembers(result.members)).catch(error => setError(messageOf(error)));
  }, [channel.id]);
  const save = async (body: object, done: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ channel: ChannelSummary }>(`/api/channels/${channel.id}/settings`, { method: "PATCH", body: JSON.stringify(body) });
      onChanged(result.channel); setNotice(done);
    } catch (error) { setError(messageOf(error)); } finally { setBusy(false); }
  };
  const remove = async (member: Member) => {
    if (!window.confirm(`Remove ${member.user.name ?? member.user.email} from #${channel.name}?`)) return;
    setBusy(true); setError("");
    try {
      await request(`/api/channels/${channel.id}/members/${member.user.id}`, { method: "DELETE" });
      setMembers(current => current?.filter(item => item.user.id !== member.user.id) ?? null);
      setNotice(`${member.user.name ?? "They"} can no longer see #${channel.name}.`);
    } catch (error) { setError(messageOf(error)); } finally { setBusy(false); }
  };

  return <Modal label={`Settings for #${channel.name}`} className={styles.dialog} onClose={onClose}>
    <section className={styles.setup}>
      <div className={styles.setupHeader}><h2>#{channel.name} settings</h2><button type="button" className={styles.iconBtn} aria-label="Close settings" onClick={onClose}><X size={18} /></button></div>
      <form className={styles.settingsRow} onSubmit={event => { event.preventDefault(); void save({ name }, "Channel renamed."); }}>
        <label>Channel name<Input value={name} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lowercase letters, numbers and hyphens" onChange={event => setName(event.target.value.toLowerCase().replace(/\s+/g, "-"))} /></label>
        <Button variant="primary" disabled={busy || !name || name === channel.name}>Rename</Button>
      </form>
      <label className={styles.settingsToggle}>
        <span><strong><Megaphone size={15} aria-hidden="true" /> Announcement-only</strong><small>Only workspace admins and the channel&apos;s creator can post. Everyone can still reply in threads.</small></span>
        <input type="checkbox" role="switch" checked={channel.postingPolicy === "ADMINS"} disabled={busy} onChange={event => void save({ postingPolicy: event.target.checked ? "ADMINS" : "EVERYONE" }, event.target.checked ? "Only admins can post now." : "Everyone can post now.")} />
      </label>
      {channel.type === "PUBLIC" && !channel.isDefault && <div className={styles.settingsAction}>
        <span><strong>Make private</strong><small>Only current members keep access, and others can&apos;t find or join it. This can&apos;t be undone.</small></span>
        <Button disabled={busy} onClick={() => { if (window.confirm(`Make #${channel.name} private? This can't be undone.`)) void save({ private: true }, "The channel is now private."); }}>Make private</Button>
      </div>}
      {!channel.isDefault && <div className={styles.settingsAction}>
        <span><strong><Archive size={15} aria-hidden="true" /> {channel.archived ? "Unarchive" : "Archive"}</strong><small>{channel.archived ? "Reopens the channel for new messages." : "Keeps the history but stops new messages. You can unarchive it later."}</small></span>
        <Button disabled={busy} onClick={() => void save({ archived: !channel.archived }, channel.archived ? "The channel is open again." : "The channel is archived.")}>{channel.archived ? "Unarchive" : "Archive channel"}</Button>
      </div>}
      <ChannelEmail channelId={channel.id} />
      <h3 className={styles.settingsHeading}>Members</h3>
      {!members && !error && <SkeletonList label="Loading members…" rows={2} height={36} />}
      <ul className={styles.settingsMembers}>{members?.map(member => <li key={member.user.id}>
        <Avatar small initials={initialsOf(member.user.name ?? "")} />
        <span className={styles.settingsMember}><strong>{member.user.name ?? "Member"}</strong><small>{member.user.email}</small></span>
        {!channel.isDefault && member.user.id !== viewerId && <Button variant="quiet" disabled={busy} onClick={() => void remove(member)}>Remove</Button>}
      </li>)}</ul>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <p role="status" className={styles.settingsNotice}>{notice}</p>
    </section>
  </Modal>;
}

// Email into a channel, shown only when the server has inbound email set up.
function ChannelEmail({ channelId }: { channelId: string }) {
  const [state, setState] = useState<{ available: boolean; address: string | null; canManage: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ available: boolean; address: string | null; canManage: boolean }>(`/api/channels/${channelId}/email`).then(setState).catch(() => undefined);
  }, [channelId]);
  if (!state?.available || (!state.address && !state.canManage)) return null;
  const toggle = async (enabled: boolean) => {
    setError("");
    try {
      const result = await request<{ address: string | null }>(`/api/channels/${channelId}/email`, { method: "PUT", body: JSON.stringify({ enabled }) });
      setState({ ...state, address: result.address });
    } catch (cause) { setError(messageOf(cause)); }
  };
  return <div className={styles.settingsAction}>
    <span><strong><Mail size={15} aria-hidden="true" /> Email address</strong>
      <small>{state.address ? <>Emails sent to <code>{state.address}</code> are posted here, labelled &quot;via Email&quot;.</> : "Get an address that posts any email it receives into this channel."}</small>
      {error && <small role="alert" className={styles.error}>{error}</small>}
    </span>
    {state.canManage && <Button onClick={() => void toggle(!state.address)}>{state.address ? "Turn off" : "Get address"}</Button>}
  </div>;
}

type Pick = (channelId: string, messageId: string) => void;

// Threads you started or replied in, most recently active first.
export function ThreadsInbox({ workspaceId, onOpen }: { workspaceId: string; onOpen: Pick }) {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ threads: ThreadSummary[] }>(`/api/workspaces/${workspaceId}/threads`).then(result => setThreads(result.threads)).catch(error => setError(messageOf(error)));
  }, [workspaceId]);
  return <section className={styles.listView} aria-label="Threads">
    <header><MessagesSquare size={18} aria-hidden="true" /><h2>Threads</h2><p>Conversations you started or replied to.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!threads && !error && <SkeletonList label="Loading threads…" height={84} />}
    {threads && !threads.length && <div className={styles.empty}><MessagesSquare aria-hidden="true" /><h3>No threads yet</h3><p>Reply to a message in any channel and the conversation shows up here.</p></div>}
    <ul>{threads?.map(thread => <li key={thread.rootId}>
      <button type="button" onClick={() => onOpen(thread.channelId, thread.rootId)}>
        <span className={styles.listPlace}>{thread.place} · {thread.replyCount} {thread.replyCount === 1 ? "reply" : "replies"}</span>
        <span className={styles.listRow}><Avatar small initials={initialsOf(thread.author.name ?? "")} src={thread.author.image} /><span><strong>{thread.author.name ?? "Member"}</strong> {thread.snippet}</span></span>
        <span className={styles.listReply}>Latest from {thread.lastReply.author.name ?? "Member"}, {when(thread.lastReply.at)}: {thread.lastReply.snippet}</span>
      </button>
    </li>)}</ul>
  </section>;
}

// Messages saved for later, newest saved first.
export function SavedList({ workspaceId, onOpen }: { workspaceId: string; onOpen: Pick }) {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [error, setError] = useState("");
  const load = () => request<{ saved: SavedItem[] }>(`/api/workspaces/${workspaceId}/saved`).then(result => setItems(result.saved)).catch(error => setError(messageOf(error)));
  useEffect(() => { void load(); }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const unsave = async (item: SavedItem) => {
    try { await request(`/api/messages/${item.messageId}/save`, { method: "POST" }); setItems(current => current?.filter(other => other.messageId !== item.messageId) ?? null); }
    catch (error) { setError(messageOf(error)); }
  };
  return <section className={styles.listView} aria-label="Saved items">
    <header><Bookmark size={18} aria-hidden="true" /><h2>Saved for later</h2><p>Messages you saved to come back to.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!items && !error && <SkeletonList label="Loading saved items…" height={64} />}
    {items && !items.length && <div className={styles.empty}><Bookmark aria-hidden="true" /><h3>Nothing saved yet</h3><p>Hover a message and choose the bookmark to keep it here for later.</p></div>}
    <ul>{items?.map(item => <li key={item.messageId} className={styles.listItem}>
      <button type="button" onClick={() => onOpen(item.channelId, item.threadRootId ?? item.messageId)}>
        <span className={styles.listPlace}>{item.place} · {when(item.sentAt)}</span>
        <span className={styles.listRow}><Avatar small initials={initialsOf(item.author.name ?? "")} src={item.author.image} /><span><strong>{item.author.name ?? "Member"}</strong> {item.snippet}</span></span>
      </button>
      <Button variant="quiet" aria-label={`Remove “${item.snippet.slice(0, 40)}” from saved items`} onClick={() => void unsave(item)}>Remove</Button>
    </li>)}</ul>
  </section>;
}

// Conversations where you started typing and have not sent yet. Opening one puts the draft back in the composer.
export function DraftsList({ workspaceId, onOpen }: { workspaceId: string; onOpen: (channelId: string) => void }) {
  const [items, setItems] = useState<DraftItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ drafts: DraftItem[] }>(`/api/workspaces/${workspaceId}/drafts`).then(result => setItems(result.drafts)).catch(cause => setError(messageOf(cause)));
  }, [workspaceId]);
  const discard = async (item: DraftItem) => {
    try {
      await request(`/api/channels/${item.channelId}/draft`, { method: "PUT", body: JSON.stringify({ body: "" }) });
      setItems(current => current?.filter(other => other.channelId !== item.channelId) ?? null);
    } catch (cause) { setError(messageOf(cause)); }
  };
  return <section className={styles.listView} aria-label="Drafts">
    <header><FilePen size={18} aria-hidden="true" /><h2>Drafts</h2><p>Messages you started and have not sent.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!items && !error && <SkeletonList label="Loading drafts…" height={56} />}
    {items && !items.length && <div className={styles.empty}><FilePen aria-hidden="true" /><h3>No drafts</h3><p>Anything you type and leave unsent is kept here, so you can finish it later.</p></div>}
    <ul>{items?.map(item => <li key={item.channelId} className={styles.listItem}>
      <button type="button" onClick={() => onOpen(item.channelId)}>
        <span className={styles.listPlace}>{item.place} · {when(item.updatedAt)}</span>
        <span className={styles.listRow}><span>{item.snippet}</span></span>
      </button>
      <Button variant="quiet" aria-label={`Discard the draft in ${item.place}`} onClick={() => void discard(item)}>Discard</Button>
    </li>)}</ul>
  </section>;
}

type ChannelDoc = { docId: string; title: string; projectId: string; project: string; url: string };
type DocHit = { id: string; title: string; projectName: string };

// Project pages pinned to this conversation. Each person only sees pages whose project they can open.
export function ChannelDocsList({ channelId, workspaceId }: { channelId: string; workspaceId: string }) {
  const [docs, setDocs] = useState<ChannelDoc[] | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<DocHit[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    request<{ docs: ChannelDoc[] }>(`/api/channels/${channelId}/docs`).then(result => setDocs(result.docs)).catch(cause => setError(messageOf(cause)));
  }, [channelId]);
  useEffect(() => { load(); }, [load]);
  const find = async (event: React.FormEvent) => {
    event.preventDefault(); setError("");
    if (query.trim().length < 2) return;
    try { setHits((await request<{ results: DocHit[] }>(`/api/workspaces/${workspaceId}/docs/search?query=${encodeURIComponent(query.trim())}`)).results); }
    catch (cause) { setError(messageOf(cause)); }
  };
  const pin = async (docId: string) => {
    setError("");
    try { await request(`/api/channels/${channelId}/docs`, { method: "POST", body: JSON.stringify({ docId }) }); setHits([]); setQuery(""); load(); }
    catch (cause) { setError(messageOf(cause)); }
  };
  const unpin = async (docId: string) => {
    setError("");
    try { await request(`/api/channels/${channelId}/docs/${docId}`, { method: "DELETE" }); setDocs(current => current?.filter(doc => doc.docId !== docId) ?? null); }
    catch (cause) { setError(messageOf(cause)); }
  };
  return <div className={styles.listView}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!docs && !error && <SkeletonList label="Loading pinned pages…" rows={2} height={40} />}
    {docs && !docs.length && <p className={styles.role}>No pages pinned yet. Find one below to keep it a click away.</p>}
    <ul>{docs?.map(doc => <li key={doc.docId} className={styles.listItem}>
      <a className={styles.listRow} href={doc.url}><FileText size={15} aria-hidden="true" /><span><strong>{doc.title}</strong> <small>{doc.project}</small></span></a>
      <Button variant="quiet" aria-label={`Unpin ${doc.title}`} onClick={() => void unpin(doc.docId)}>Unpin</Button>
    </li>)}</ul>
    <form className={styles.pollForm} onSubmit={find}>
      <Input aria-label="Find a page to pin" placeholder="Find a page to pin" value={query} onChange={event => setQuery(event.target.value)} />
    </form>
    <ul>{hits.map(hit => <li key={hit.id} className={styles.listItem}>
      <span className={styles.listRow}><span><strong>{hit.title}</strong> <small>{hit.projectName}</small></span></span>
      <Button variant="secondary" onClick={() => void pin(hit.id)}>Pin</Button>
    </li>)}</ul>
  </div>;
}
