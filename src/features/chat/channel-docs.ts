import { z } from "zod";
import { db } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { requireChannel } from "../../lib/permissions";
import { idSchema } from "../../lib/validation";
import { getDoc } from "../docs/service";

const MAX_PINNED = 20;
export type ChannelDocItem = { docId: string; title: string; projectId: string; project: string; url: string };

// Pages pinned to a channel that this person can open. Pins for projects they cannot open are left out.
export async function listChannelDocs(userId: string, channelId: string): Promise<ChannelDocItem[]> {
  const channel = await requireChannel(userId, channelId);
  const rows = await db.channelDoc.findMany({
    where: { channelId, doc: { project: { access: { some: { userId } }, workspace: { memberships: { some: { userId } } } } } },
    orderBy: { createdAt: "asc" },
    select: { doc: { select: { id: true, title: true, projectId: true, project: { select: { name: true } } } } },
  });
  return rows.map(({ doc }) => ({
    docId: doc.id, title: doc.title, projectId: doc.projectId, project: doc.project.name,
    url: `/w/${channel.workspaceId}/docs?projectId=${doc.projectId}&doc=${doc.id}`,
  }));
}

// Anyone in the channel who can open the page may pin it. Others in the channel still need project access to see it.
export async function pinChannelDoc(userId: string, channelId: string, input: unknown) {
  const { docId } = z.object({ docId: idSchema }).strict().parse(input);
  const channel = await requireChannel(userId, channelId);
  const doc = await getDoc(userId, docId); // 404 when the page is missing or the person cannot open it
  const project = await db.project.findUniqueOrThrow({ where: { id: doc.projectId }, select: { workspaceId: true } });
  if (project.workspaceId !== channel.workspaceId) throw new AppError(404, "Page not found.");
  if (await db.channelDoc.count({ where: { channelId } }) >= MAX_PINNED) throw new AppError(400, `A channel can have up to ${MAX_PINNED} pinned pages.`);
  await db.channelDoc.upsert({ where: { channelId_docId: { channelId, docId } }, create: { channelId, docId, pinnedById: userId }, update: {} });
  return { pinned: true };
}

export async function unpinChannelDoc(userId: string, channelId: string, docId: string) {
  idSchema.parse(docId);
  await requireChannel(userId, channelId);
  const { count } = await db.channelDoc.deleteMany({ where: { channelId, docId } });
  if (!count) throw new AppError(404, "That page is not pinned here.");
  return { unpinned: true };
}
