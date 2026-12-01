"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2, Workflow } from "lucide-react";
import { Button, Input } from "@/components/Primitives";
import { HttpError, messageOf, request } from "@/lib/client-http";
import type { ChannelSummary } from "@/lib/chat-types";
import type { ProjectDetail, ProjectSummary } from "@/lib/ticket-types";
import styles from "./Apps.module.css";

type Rule = { id: string; name: string; enabled: boolean; summary: string; lastRunAt: string | null };
type Form = { name: string; channelId: string; keyword: string; action: "POST_MESSAGE" | "CREATE_TICKET"; targetChannelId: string; text: string; boardId: string };
const EMPTY: Form = { name: "", channelId: "", keyword: "", action: "POST_MESSAGE", targetChannelId: "", text: "{author} said: {text}", boardId: "" };

// "When a message in #channel says <word>, post a message or create a ticket." Workspace admins only.
export default function WorkflowPanel({ workspaceId, channels }: { workspaceId: string; channels: ChannelSummary[] }) {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [admin, setAdmin] = useState(true);
  const [boards, setBoards] = useState<{ id: string; label: string }[]>([]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    request<{ rules: Rule[] }>(`/api/workspaces/${workspaceId}/workflows`).then(result => setRules(result.rules))
      .catch(cause => { if (cause instanceof HttpError && cause.status === 403) setAdmin(false); else setError(messageOf(cause)); });
  }, [workspaceId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!admin) return;
    request<{ projects: ProjectSummary[] }>(`/api/workspaces/${workspaceId}/projects`)
      .then(async ({ projects }) => {
        const details = await Promise.all(projects.filter(project => project.level === "WRITE").map(project => request<{ project: ProjectDetail }>(`/api/projects/${project.id}`).then(result => result.project).catch(() => null)));
        setBoards(details.flatMap(project => project ? project.boards.map(board => ({ id: board.id, label: `${project.name} · ${board.name}` })) : []));
      }).catch(() => undefined);
  }, [admin, workspaceId]);

  if (!admin) return null;
  const set = (patch: Partial<Form>) => setForm(current => ({ ...current, ...patch }));
  const run = async (action: () => Promise<string>) => { setError(""); setNotice(""); try { setNotice(await action()); load(); } catch (cause) { setError(messageOf(cause)); } };
  const create = (event: React.FormEvent) => { event.preventDefault(); void run(async () => {
    const body = form.action === "POST_MESSAGE"
      ? { action: form.action, name: form.name, channelId: form.channelId, keyword: form.keyword, targetChannelId: form.targetChannelId, text: form.text }
      : { action: form.action, name: form.name, channelId: form.channelId, keyword: form.keyword, boardId: form.boardId };
    await request(`/api/workspaces/${workspaceId}/workflows`, { method: "POST", body: JSON.stringify(body) });
    setForm(EMPTY);
    return `Rule "${body.name}" is on.`;
  }); };
  const conversations = channels.filter(channel => channel.type === "PUBLIC" || channel.type === "PRIVATE");

  return <>
    <header><h2>Workflow rules</h2><p>When a message in a channel contains a word, post a message in another channel or create a ticket. Rules run as you. Messages they post are labelled &quot;via Workflow&quot; and never set off other rules.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <form className={styles.form} onSubmit={create}>
      <label>Name<Input value={form.name} maxLength={60} placeholder="Outage alert" onChange={event => set({ name: event.target.value })} /></label>
      <label>When a message in<select aria-label="Channel to watch" value={form.channelId} onChange={event => set({ channelId: event.target.value })}>
        <option value="">Choose a channel</option>{conversations.map(channel => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}
      </select></label>
      <label>contains the word<Input value={form.keyword} maxLength={40} placeholder="outage" onChange={event => set({ keyword: event.target.value })} /></label>
      <label>then<select aria-label="What to do" value={form.action} onChange={event => set({ action: event.target.value as Form["action"] })}>
        <option value="POST_MESSAGE">Post a message</option><option value="CREATE_TICKET">Create a ticket</option>
      </select></label>
      {form.action === "POST_MESSAGE" ? <>
        <label>in<select aria-label="Channel to post in" value={form.targetChannelId} onChange={event => set({ targetChannelId: event.target.value })}>
          <option value="">Choose a channel</option>{conversations.map(channel => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}
        </select></label>
        <label>saying ({"{author}"} and {"{text}"} are filled in)<Input value={form.text} maxLength={1000} onChange={event => set({ text: event.target.value })} /></label>
      </> : <label>on<select aria-label="Board for the ticket" value={form.boardId} onChange={event => set({ boardId: event.target.value })}>
        <option value="">Choose a board</option>{boards.map(board => <option key={board.id} value={board.id}>{board.label}</option>)}
      </select></label>}
      <Button variant="primary" disabled={!form.name.trim() || !form.channelId || form.keyword.trim().length < 2}><Workflow size={14} aria-hidden="true" /> Add rule</Button>
    </form>
    <ul className={styles.list} aria-label="Workflow rules">{rules?.map(rule => <li key={rule.id}>
      <span><strong>{rule.name}</strong> · {rule.summary}{rule.lastRunAt ? ` · last ran ${new Date(rule.lastRunAt).toLocaleString()}` : ""}</span>
      <label><input type="checkbox" role="switch" checked={rule.enabled} aria-label={`${rule.name} on`} onChange={event => void run(async () => {
        await request(`/api/workspaces/${workspaceId}/workflows/${rule.id}`, { method: "PATCH", body: JSON.stringify({ enabled: event.target.checked }) });
        return event.target.checked ? `"${rule.name}" is on.` : `"${rule.name}" is off.`;
      })} /></label>
      <Button variant="quiet" aria-label={`Delete rule ${rule.name}`} onClick={() => void run(async () => { await request(`/api/workspaces/${workspaceId}/workflows/${rule.id}`, { method: "DELETE" }); return `"${rule.name}" was deleted.`; })}><Trash2 size={14} aria-hidden="true" /></Button>
    </li>)}</ul>
  </>;
}
