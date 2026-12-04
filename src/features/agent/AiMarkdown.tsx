"use client";

import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./Agent.module.css";
import { remarkTicketLinks } from "./ticket-links";

// Synk's own pages open in place; other sites open in a new tab. react-markdown already drops
// unsafe addresses such as javascript: before they reach here.
const components: Components = {
  a: ({ href = "", children }) => href.startsWith("/")
    ? <Link href={href} className={href.startsWith("/tickets/") ? styles.ticket : undefined}>{children}</Link>
    : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
};

// Renders a Synk AI reply as Markdown: headings, lists, tables, code and links.
// react-markdown builds React elements and never injects raw HTML from the reply.
export default function AiMarkdown({ text, workspaceId }: { text: string; workspaceId: string }) {
  return <div className={styles.markdown}>
    <ReactMarkdown remarkPlugins={[remarkGfm, [remarkTicketLinks, { workspaceId }]]} components={components}>{text}</ReactMarkdown>
  </div>;
}
