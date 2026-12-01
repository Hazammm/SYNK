import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { requireChannel, requireProject, type ProjectAction } from "../../lib/permissions";
import { idSchema } from "../../lib/validation";
import { sendMessage } from "../chat/service";
import { audit } from "../audit/service";
import { CODE_HOSTS, type CodeHost, type HostConnection, type LinkedRepository, type RemoteRepository, type SyncResult, type TicketPullRequest, type TicketPullRequests } from "../../lib/code-host-types";
import { providers } from "./providers";
import { fullNameSchema, validSignature, type RemotePullRequest } from "./providers/shared";
import { parsePullRequestUrl, ticketKeysIn } from "./refs";
import { accessToken, hostAvailable, isConnected } from "./tokens";

const HOSTS = Object.keys(CODE_HOSTS) as CodeHost[];
export const codeHostSchema = z.enum(["GITHUB", "BITBUCKET"]);
const linkRepositorySchema = z.object({ provider: codeHostSchema, fullName: fullNameSchema }).strict();
const linkPullRequestSchema = z.object({ url: z.string().trim().min(1).max(300) }).strict();

const repositoryInclude = { connectedBy: { select: { name: true } }, announceChannel: { select: { id: true, name: true } }, _count: { select: { pullRequests: true } } } satisfies Prisma.RepositoryInclude;
const pullRequestInclude = { repository: { select: { provider: true, fullName: true } } } satisfies Prisma.PullRequestInclude;

export const webhookUrl = (provider: CodeHost) =>
  `${new URL(process.env.NEXTAUTH_URL ?? "http://localhost:3000").origin}/api/integrations/${provider.toLowerCase()}/webhook`;

const serializeRepository = (row: Prisma.RepositoryGetPayload<{ include: typeof repositoryInclude }>, admin: boolean): LinkedRepository => ({
  id: row.id, provider: row.provider, fullName: row.fullName, url: row.url, connectedBy: row.connectedBy?.name ?? null, pullRequestCount: row._count.pullRequests,
  // The secret lets someone forge deliveries, so only the admins who set the webhook up see it.
  webhook: admin ? { url: webhookUrl(row.provider), secret: row.webhookSecret } : null,
  announceChannel: row.announceChannel ? { id: row.announceChannel.id, name: row.announceChannel.name ?? "" } : null,
});
const serializePullRequest = (row: Prisma.PullRequestGetPayload<{ include: typeof pullRequestInclude }>): TicketPullRequest => ({
  id: row.id, number: row.number, title: row.title, url: row.url, status: row.status, branch: row.branch, author: row.author,
  updatedAt: row.updatedAt.toISOString(), repository: row.repository,
});

// A ticket the caller cannot open is reported as missing, so its existence is not revealed.
async function requireTicket(userId: string, ticketId: string, action: ProjectAction) {
  idSchema.parse(ticketId);
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, projectId: true } });
  const readable = ticket && await requireProject(userId, ticket.projectId, "ticket:read").catch(() => null);
  if (!ticket || !readable) throw new AppError(404, "Ticket not found.");
  if (action !== "ticket:read") await requireProject(userId, ticket.projectId, action);
  return ticket;
}

async function requireRepository(userId: string, repositoryId: string, action: ProjectAction) {
  idSchema.parse(repositoryId);
  const repository = await db.repository.findUnique({ where: { id: repositoryId }, include: { project: { select: { key: true } } } });
  const readable = repository && await requireProject(userId, repository.projectId, "project:read").catch(() => null);
  if (!repository || !readable) throw new AppError(404, "Repository not found.");
  if (action !== "project:read") await requireProject(userId, repository.projectId, action);
  return repository;
}

// Reads go through the sign-in of whoever linked the repository, so teammates need no code-host account of their own.
async function repositoryToken(repository: { provider: CodeHost; connectedById: string | null }) {
  const label = CODE_HOSTS[repository.provider].label;
  if (!repository.connectedById) throw new AppError(409, `The person who linked this repository has left. Unlink it and link it again to reconnect ${label}.`);
  return accessToken(repository.connectedById, repository.provider).catch(error => {
    if (error instanceof AppError && error.status === 409) throw new AppError(409, `The ${label} connection for this repository has expired. The person who linked it needs to connect ${label} again.`);
    throw error;
  });
}

// Attaches one pull request to the tickets it names (plus `alsoTicketId` for a pasted link) and refreshes every copy already attached.
async function record(repository: { id: string; projectId: string; project: { key: string } }, remote: RemotePullRequest, alsoTicketId?: string) {
  const keys = ticketKeysIn(`${remote.title} ${remote.branch}`, repository.project.key);
  const named = keys.length ? await db.ticket.findMany({ where: { projectId: repository.projectId, key: { in: keys } }, select: { id: true } }) : [];
  const ticketIds = [...new Set([...named.map(ticket => ticket.id), ...(alsoTicketId ? [alsoTicketId] : [])])];
  const data = {
    number: remote.number, title: remote.title.slice(0, 300), url: remote.url.slice(0, 500), status: remote.status,
    branch: remote.branch.slice(0, 250), author: remote.author?.slice(0, 100) ?? null, updatedAt: remote.updatedAt,
  };
  const { count } = await db.pullRequest.createMany({ data: ticketIds.map(ticketId => ({ ticketId, repositoryId: repository.id, ...data })), skipDuplicates: true });
  await db.pullRequest.updateMany({ where: { repositoryId: repository.id, number: remote.number }, data });
  return count;
}

export async function listConnections(userId: string): Promise<HostConnection[]> {
  return Promise.all(HOSTS.map(async provider => ({ provider, available: hostAvailable(provider), connected: await isConnected(userId, provider) })));
}

// The repositories the signed-in person can link, read with their own code-host sign-in.
export async function listRemoteRepositories(userId: string, provider: unknown): Promise<RemoteRepository[]> {
  const host = codeHostSchema.parse(provider);
  return providers[host].listRepositories(await accessToken(userId, host));
}

export async function listRepositories(userId: string, projectId: string): Promise<LinkedRepository[]> {
  const { role } = await requireProject(userId, projectId, "project:read");
  const rows = await db.repository.findMany({ where: { projectId }, include: repositoryInclude, orderBy: [{ fullName: "asc" }, { id: "asc" }] });
  return rows.map(row => serializeRepository(row, role === "ADMIN"));
}

export async function linkRepository(userId: string, projectId: string, input: unknown): Promise<LinkedRepository> {
  const { provider, fullName } = linkRepositorySchema.parse(input);
  const { project } = await requireProject(userId, projectId, "project:manage");
  // Asking the host proves this person can read the repository, and gives its exact name and address.
  const remote = await providers[provider].getRepository(await accessToken(userId, provider), fullName);
  const row = await db.repository.create({
    data: { projectId, provider, fullName: remote.fullName, url: remote.url, connectedById: userId, webhookSecret: randomBytes(32).toString("hex") },
    include: repositoryInclude,
  });
  await audit({ workspaceId: project.workspaceId, actorId: userId, action: "repository.linked", target: `${row.fullName} to ${project.name}` });
  return serializeRepository(row, true);
}

// Unlinking also removes the repository's pull requests from tickets.
export async function unlinkRepository(userId: string, repositoryId: string) {
  const repository = await requireRepository(userId, repositoryId, "project:manage");
  await db.repository.delete({ where: { id: repository.id } });
  const project = await db.project.findUnique({ where: { id: repository.projectId }, select: { workspaceId: true, name: true } });
  if (project) await audit({ workspaceId: project.workspaceId, actorId: userId, action: "repository.unlinked", target: `${repository.fullName} from ${project.name}` });
  return { deleted: true };
}

// Reads the repository's recent pull requests: attaches the ones that name a ticket key and refreshes the ones already attached.
export async function syncRepository(userId: string, repositoryId: string): Promise<SyncResult> {
  const repository = await requireRepository(userId, repositoryId, "project:write");
  const remotes = await providers[repository.provider].listPullRequests(await repositoryToken(repository), repository.fullName);
  let linked = 0;
  for (const remote of remotes) linked += await record(repository, remote);
  return { scanned: remotes.length, linked };
}

export async function listPullRequests(userId: string, ticketId: string): Promise<TicketPullRequests> {
  const ticket = await requireTicket(userId, ticketId, "ticket:read");
  const [rows, repositories] = await Promise.all([
    db.pullRequest.findMany({ where: { ticketId: ticket.id }, include: pullRequestInclude, orderBy: [{ updatedAt: "desc" }, { id: "asc" }] }),
    db.repository.count({ where: { projectId: ticket.projectId } }),
  ]);
  return { pullRequests: rows.map(serializePullRequest), linkable: repositories > 0 };
}

// Attaches a pull request by its address. Its repository must already be linked to the ticket's project.
export async function linkPullRequest(userId: string, ticketId: string, input: unknown): Promise<TicketPullRequest> {
  const reference = parsePullRequestUrl(linkPullRequestSchema.parse(input).url);
  if (!reference) throw new AppError(400, "Paste the address of a GitHub or Bitbucket pull request.");
  const ticket = await requireTicket(userId, ticketId, "ticket:write");
  const repository = await db.repository.findFirst({
    where: { projectId: ticket.projectId, provider: reference.provider, fullName: { equals: reference.fullName, mode: "insensitive" } },
    include: { project: { select: { key: true } } },
  });
  if (!repository) throw new AppError(400, `${reference.fullName} is not linked to this project. A workspace admin can link it under Repositories.`);
  const remote = await providers[repository.provider].getPullRequest(await repositoryToken(repository), repository.fullName, reference.number);
  await record(repository, remote, ticket.id);
  const row = await db.pullRequest.findUniqueOrThrow({
    where: { ticketId_repositoryId_number: { ticketId: ticket.id, repositoryId: repository.id, number: remote.number } }, include: pullRequestInclude,
  });
  return serializePullRequest(row);
}

export async function unlinkPullRequest(userId: string, pullRequestId: string) {
  idSchema.parse(pullRequestId);
  const row = await db.pullRequest.findUnique({ where: { id: pullRequestId }, select: { id: true, ticketId: true } });
  if (!row) throw new AppError(404, "Pull request not found.");
  await requireTicket(userId, row.ticketId, "ticket:write");
  await db.pullRequest.delete({ where: { id: row.id } });
  return { deleted: true };
}

// A delivery from the code host. It carries no session: the signature made with the repository's secret is the proof.
export async function receiveWebhook(provider: CodeHost, headers: Headers, rawBody: string) {
  let body: unknown;
  try { body = JSON.parse(rawBody); } catch { throw new AppError(400, "Invalid JSON body."); }
  const host = providers[provider];
  const event = host.parseWebhook(headers, body);
  // Other events (GitHub's ping, pushes) are acknowledged and ignored.
  if (!event) return { ok: true, updated: 0 };
  const repositories = await db.repository.findMany({
    where: { provider, fullName: { equals: event.fullName, mode: "insensitive" } }, include: { project: { select: { key: true } } },
  });
  const trusted = repositories.filter(repository => validSignature(repository.webhookSecret, rawBody, headers.get(host.signatureHeader)));
  // The same answer whether the repository is unknown or the signature is wrong.
  if (!trusted.length) throw new AppError(401, "Unknown repository or invalid signature.");
  for (const repository of trusted) {
    const before = await db.pullRequest.findFirst({ where: { repositoryId: repository.id, number: event.pullRequest.number }, select: { status: true } });
    await record(repository, event.pullRequest);
    await announcePullRequest(repository, event.pullRequest, before?.status ?? null);
  }
  return { ok: true, updated: trusted.length };
}

// Chooses (or clears, with null) the channel a repository's pull request updates go to. Workspace admins only,
// and they must be in the channel, because the updates are posted in their name.
export async function setAnnounceChannel(userId: string, repositoryId: string, input: unknown) {
  const { channelId } = z.object({ channelId: idSchema.nullable() }).strict().parse(input);
  const repository = await requireRepository(userId, repositoryId, "project:manage");
  if (channelId) {
    const channel = await requireChannel(userId, channelId);
    const project = await db.project.findUniqueOrThrow({ where: { id: repository.projectId }, select: { workspaceId: true } });
    if (channel.workspaceId !== project.workspaceId) throw new AppError(404, "Channel not found.");
    if (channel.type === "DM" || channel.type === "GROUP_DM") throw new AppError(400, "Choose a channel, not a direct message.");
  }
  const updated = await db.repository.update({
    where: { id: repository.id }, data: { announceChannelId: channelId, announceById: channelId ? userId : null }, include: repositoryInclude,
  });
  const owner = await db.project.findUniqueOrThrow({ where: { id: repository.projectId }, select: { workspaceId: true } });
  await audit({ workspaceId: owner.workspaceId, actorId: userId, action: "repository.updates", target: `${repository.fullName}: ${updated.announceChannel ? `posts to #${updated.announceChannel.name}` : "stopped posting"}` });
  return { repository: serializeRepository(updated, true) };
}

// Posts "Pull request #12 merged" when a webhook moves a pull request to a new state. The client ID is fixed per
// pull request and state, so a repeated delivery posts once. A failed post (the poster left the channel, or it
// was archived) never fails the webhook.
async function announcePullRequest(repository: { id: string; provider: CodeHost; announceChannelId: string | null; announceById: string | null }, remote: RemotePullRequest, before: string | null) {
  if (!repository.announceChannelId || !repository.announceById || before === remote.status) return;
  const verb = remote.status === "MERGED" ? "merged" : remote.status === "DECLINED" ? "declined" : before === null ? "opened" : null;
  if (!verb) return;
  const label = CODE_HOSTS[repository.provider].label;
  const body = `Pull request #${remote.number} ${verb}: ${remote.title.slice(0, 200)}${remote.author ? ` by ${remote.author}` : ""}
${remote.url}`;
  try {
    await sendMessage(repository.announceById, repository.announceChannelId, { body, clientId: `pr-${repository.id}-${remote.number}-${remote.status}` }, { viaApp: label });
  } catch {
    console.error(`Could not post the ${label} pull request update to its channel.`);
  }
}
