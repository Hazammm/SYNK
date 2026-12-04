"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./Agent.module.css";

// Renders a Synk AI reply as Markdown: headings, lists, tables, code and links.
// react-markdown builds React elements and never injects raw HTML from the reply.
export default function AiMarkdown({ text }: { text: string }) {
  return <div className={styles.markdown}>
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
  </div>;
}
