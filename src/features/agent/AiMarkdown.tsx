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
  // Pictures are shown as links, so a reply can never load an outside image (a tracking pixel) by itself.
  img: ({ src, alt }) => typeof src === "string" && /^https?:\/\//.test(src)
    ? <a href={src} target="_blank" rel="noopener noreferrer">{alt || "Image"}</a> : <span>{alt}</span>,
  // Wide tables scroll sideways inside the panel instead of stretching it.
  table: ({ children }) => <div className={styles.tableWrap}><table>{children}</table></div>,
};

// Renders a Synk AI reply as Markdown: headings, lists, tables, code and links.
// react-markdown builds React elements; raw HTML in a reply is dropped, never shown or run.
export default function AiMarkdown({ text, workspaceId }: { text: string; workspaceId: string }) {
  return <div className={styles.markdown}>
    <ReactMarkdown remarkPlugins={[remarkGfm, [remarkTicketLinks, { workspaceId }]]} components={components} skipHtml>{text}</ReactMarkdown>
  </div>;
}
