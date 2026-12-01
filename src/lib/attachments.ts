import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { db } from "./db";
import { AppError } from "./errors";
import { requireChannel, requireWorkspace } from "./permissions";
import { idSchema } from "./validation";
import { INLINE_ATTACHMENT_TYPES, PLAYABLE_ATTACHMENT_TYPES } from "./chat-types";

const UPLOAD_DIR = join(process.cwd(), ".uploads");

// The largest file a person can upload, set with MAX_UPLOAD_MB (default 25, at most 100 because uploads are held in
// memory while they are saved).
const uploadMb = Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB) || 25, 1), 100);
export const MAX_ATTACHMENT_SIZE_BYTES = uploadMb * 1024 * 1024;
export const TOO_LARGE = `Files can be up to ${uploadMb} MB.`;

export async function saveAttachment(
  userId: string,
  workspaceId: string,
  file: File
): Promise<{ id: string; fileName: string; mimeType: string; size: number; url: string }> {
  await requireWorkspace(userId, workspaceId);

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new AppError(400, TOO_LARGE);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  await mkdir(UPLOAD_DIR, { recursive: true });

  const attachment = await db.attachment.create({
    data: {
      uploaderId: userId,
      workspaceId,
      fileName: file.name.slice(0, 150),
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      storageKey: "",
    },
  });

  const storageKey = `${attachment.id}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const filePath = join(UPLOAD_DIR, storageKey);
  await writeFile(filePath, bytes);

  await db.attachment.update({
    where: { id: attachment.id },
    data: { storageKey },
  });

  return {
    id: attachment.id,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    url: `/api/attachments/${attachment.id}`,
  };
}

// A file posted in a message is readable by the people who can read that channel. One not yet posted (or whose
// message was deleted) is readable only by its uploader. Missing and forbidden look the same.
export async function readAttachment(userId: string, attachmentId: string) {
  idSchema.parse(attachmentId);
  const attachment = await db.attachment.findUnique({
    where: { id: attachmentId },
    include: { message: { select: { channelId: true, deletedAt: true } } },
  });
  // A deleted message's files go back to being visible only to their uploader.
  const allowed = attachment && (attachment.message && !attachment.message.deletedAt
    ? await requireChannel(userId, attachment.message.channelId).then(() => true, () => false)
    : attachment.uploaderId === userId && await requireWorkspace(userId, attachment.workspaceId).then(() => true, () => false));
  if (!attachment || !allowed) throw new AppError(404, "Attachment not found.");

  const filePath = join(UPLOAD_DIR, attachment.storageKey);
  const data = await readFile(filePath);
  return { attachment, data };
}

// Only plain images are shown in the browser. Anything else, HTML and SVG included, is downloaded: served inline
// from Synk's own address, an uploaded page could run script as whoever opens it.

// A PDF can be opened in the browser's own viewer when asked (?preview=1), but only if the bytes really are a PDF:
// the uploader's browser chose the type, so a renamed HTML file must still download.
export const isPdf = (attachment: { mimeType: string }, data: Uint8Array) =>
  attachment.mimeType === "application/pdf" && Buffer.from(data.subarray(0, 5)).toString("latin1") === "%PDF-";

export function attachmentHeaders(attachment: { fileName: string; mimeType: string; size: number }, previewPdf = false) {
  const inline = INLINE_ATTACHMENT_TYPES.includes(attachment.mimeType) || PLAYABLE_ATTACHMENT_TYPES.includes(attachment.mimeType);
  if (previewPdf) {
    return {
      "Content-Type": "application/pdf",
      "Content-Length": attachment.size.toString(),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
      // The browser's PDF viewer needs object-src; nothing else may load, and the page cannot be framed.
      "Content-Security-Policy": "default-src 'none'; object-src 'self'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    };
  }
  return {
    "Content-Type": inline ? attachment.mimeType : "application/octet-stream",
    "Content-Length": attachment.size.toString(),
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=86400",
  };
}
