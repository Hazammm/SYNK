// A remark plugin that turns ticket keys (SYN-12) in a Synk AI reply into links to the ticket.
// Keys inside code, or already inside a link, are left alone.
type Node = { type: string; value?: string; url?: string; children?: Node[] };

const KEY = /\b([A-Z][A-Z0-9]{1,9}-[1-9]\d*)\b/g;
const SKIP = new Set(["link", "linkReference", "inlineCode", "code", "definition", "html"]);

export const ticketHref = (key: string, workspaceId: string) => `/tickets/${encodeURIComponent(key)}?workspaceId=${encodeURIComponent(workspaceId)}`;

function splitText(node: Node, workspaceId: string): Node[] {
  const text = node.value ?? "";
  const parts: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(KEY)) {
    const start = match.index ?? 0;
    if (start > last) parts.push({ type: "text", value: text.slice(last, start) });
    parts.push({ type: "link", url: ticketHref(match[1], workspaceId), children: [{ type: "text", value: match[1] }] });
    last = start + match[0].length;
  }
  if (!parts.length) return [node];
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

function walk(node: Node, workspaceId: string) {
  if (!node.children || SKIP.has(node.type)) return;
  node.children = node.children.flatMap(child => {
    if (child.type === "text") return splitText(child, workspaceId);
    walk(child, workspaceId);
    return [child];
  });
}

export function remarkTicketLinks({ workspaceId }: { workspaceId: string }) {
  return (tree: Node) => walk(tree, workspaceId);
}
