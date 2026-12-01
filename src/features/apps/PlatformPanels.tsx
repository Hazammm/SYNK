"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Send, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/Primitives";
import { HttpError, messageOf, request } from "@/lib/client-http";
import type { ChannelSummary } from "@/lib/chat-types";
import styles from "./Apps.module.css";

type Token = { id: string; name: string; createdBy: string | null; createdAt: string; lastUsedAt: string | null };
type Outgoing = { id: string; name: string; url: string; channel: string | null; lastSentAt: string | null; lastStatus: number | null };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");
const copy = (text: string) => void navigator.clipboard.writeText(text).catch(() => undefined);

// API tokens and outgoing webhooks, for workspace admins. Members get a 403 and see nothing here.
export default function PlatformPanels({ workspaceId, channels }: { workspaceId: string; channels: ChannelSummary[] }) {
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [hooks, setHooks] = useState<Outgoing[] | null>(null);
  const [admin, setAdmin] = useState(true);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ label: string; value: string } | null>(null);
  const [tokenName, setTokenName] = useState("");
  const [hook, setHook] = useState({ name: "", channelId: "", url: "" });

  const load = useCallback(() => {
    Promise.all([
      request<{ tokens: Token[] }>(`/api/workspaces/${workspaceId}/tokens`),
      request<{ webhooks: Outgoing[] }>(`/api/workspaces/${workspaceId}/outgoing`),
    ]).then(([t, o]) => { setTokens(t.tokens); setHooks(o.webhooks); })
      .catch(cause => { if (cause instanceof HttpError && cause.status === 403) setAdmin(false); else setError(messageOf(cause)); });
  }, [workspaceId]);
  useEffect(() => { load(); }, [load]);

  const run = async (action: () => Promise<void>) => { setError(""); try { await action(); load(); } catch (cause) { setError(messageOf(cause)); } };
  if (!admin) return null;
  const publicChannels = channels.filter(channel => channel.type === "PUBLIC");

  return <>
    <header><h2>API tokens</h2><p>Let a script or service use Synk&apos;s API: <code>GET /api/v1/channels</code> and <code>POST /api/v1/messages</code> with <code>Authorization: Bearer &lt;token&gt;</code>. Posts are labelled with the token&apos;s name.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {created && <section className={styles.card} role="status">
      <strong>{created.label}</strong>
      <p>Copy it now. It will not be shown again.</p>
      <code className={styles.secret}>{created.value}</code>
      <Button variant="secondary" onClick={() => copy(created.value)}><Copy size={14} aria-hidden="true" /> Copy</Button>
    </section>}
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void run(async () => {
      const result = await request<{ token: { value: string; name: string } }>(`/api/workspaces/${workspaceId}/tokens`, { method: "POST", body: JSON.stringify({ name: tokenName }) });
      setCreated({ label: `Token "${result.token.name}" created`, value: result.token.value }); setTokenName("");
    }); }}>
      <label>Token name<Input value={tokenName} maxLength={60} placeholder="Deploy bot" onChange={event => setTokenName(event.target.value)} /></label>
      <Button variant="primary" disabled={!tokenName.trim()}><KeyRound size={14} aria-hidden="true" /> Create token</Button>
    </form>
    <ul className={styles.list} aria-label="API tokens">{tokens?.map(token => <li key={token.id}>
      <span><strong>{token.name}</strong> · created by {token.createdBy ?? "an admin"} · last used {when(token.lastUsedAt)}</span>
      <Button variant="quiet" aria-label={`Delete token ${token.name}`} onClick={() => { if (window.confirm(`Delete ${token.name}? Anything using it stops working.`)) void run(async () => { await request(`/api/workspaces/${workspaceId}/tokens/${token.id}`, { method: "DELETE" }); }); }}><Trash2 size={14} aria-hidden="true" /></Button>
    </li>)}</ul>

    <header><h2>Outgoing webhooks</h2><p>Send each new message in a public channel to another service. Requests are signed: <code>X-Synk-Signature</code> is <code>sha256=</code> plus the HMAC-SHA256 of the body with the webhook&apos;s secret.</p></header>
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void run(async () => {
      const result = await request<{ webhook: { name: string; secret: string } }>(`/api/workspaces/${workspaceId}/outgoing`, { method: "POST", body: JSON.stringify(hook) });
      setCreated({ label: `Webhook "${result.webhook.name}" created. Its signing secret:`, value: result.webhook.secret }); setHook({ name: "", channelId: "", url: "" });
    }); }}>
      <label>Name<Input value={hook.name} maxLength={60} placeholder="Archive" onChange={event => setHook({ ...hook, name: event.target.value })} /></label>
      <label>Channel<select value={hook.channelId} onChange={event => setHook({ ...hook, channelId: event.target.value })}>
        <option value="">Choose a public channel</option>
        {publicChannels.map(channel => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}
      </select></label>
      <label>Address<Input type="url" value={hook.url} placeholder="https://example.com/synk" onChange={event => setHook({ ...hook, url: event.target.value })} /></label>
      <Button variant="primary" disabled={!hook.name.trim() || !hook.channelId || !hook.url.trim()}><Send size={14} aria-hidden="true" /> Add webhook</Button>
    </form>
    <ul className={styles.list} aria-label="Outgoing webhooks">{hooks?.map(item => <li key={item.id}>
      <span><strong>{item.name}</strong> · #{item.channel} to {new URL(item.url).host} · last sent {when(item.lastSentAt)}{item.lastStatus !== null ? ` (${item.lastStatus || "failed"})` : ""}</span>
      <Button variant="quiet" aria-label={`Delete webhook ${item.name}`} onClick={() => void run(async () => { await request(`/api/workspaces/${workspaceId}/outgoing/${item.id}`, { method: "DELETE" }); })}><Trash2 size={14} aria-hidden="true" /></Button>
    </li>)}</ul>
  </>;
}
