import type { TicketSummary } from "@/lib/ticket-types";

type CardOrder = "MANUAL" | "PRIORITY";

type Orderable = Pick<TicketSummary, "key" | "position" | "priority" | "dueDate">;
const RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
const byPosition = (a: Orderable, b: Orderable) => a.position - b.position || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

// MANUAL keeps the order people dragged cards into; PRIORITY sorts High to Low, then nearest due date (undated last), then manual.
export function compareTickets(order: CardOrder) {
  if (order === "MANUAL") return byPosition;
  return (a: Orderable, b: Orderable) => RANK[a.priority] - RANK[b.priority]
    || (a.dueDate === b.dueDate ? 0 : !a.dueDate ? 1 : !b.dueDate ? -1 : a.dueDate < b.dueDate ? -1 : 1)
    || byPosition(a, b);
}
