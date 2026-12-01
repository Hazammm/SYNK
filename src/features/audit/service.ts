import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import { requireWorkspace } from "../../lib/permissions";

type Database = Pick<Prisma.TransactionClient, "auditLog">;
export type AuditEntry = { id: string; action: string; target: string; actor: string | null; createdAt: string };

// Records an administrative change. Pass the transaction client when the change runs in one, so the entry is
// saved (or rolled back) with it. `target` is a short human-readable description, such as "#design: renamed".
export async function audit(entry: { workspaceId: string; actorId: string; action: string; target: string }, database: Database = db) {
  await database.auditLog.create({ data: { ...entry, target: entry.target.slice(0, 300) } });
}

// The newest 200 entries, for workspace admins only.
export async function listAudit(userId: string, workspaceId: string): Promise<AuditEntry[]> {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const rows = await db.auditLog.findMany({
    where: { workspaceId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200,
    select: { id: true, action: true, target: true, createdAt: true, actor: { select: { name: true, email: true } } },
  });
  return rows.map(row => ({ id: row.id, action: row.action, target: row.target, actor: row.actor?.name ?? row.actor?.email ?? null, createdAt: row.createdAt.toISOString() }));
}
