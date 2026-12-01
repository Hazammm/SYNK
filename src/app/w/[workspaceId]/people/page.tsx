import PeopleDirectory from "@/features/people/PeopleDirectory";
import { requireWorkspaceUser } from "@/lib/workspace-context";

export const instant = false;

// ?q= opens the directory already filtered, for example from a person in the search results.
export default async function WorkspacePeoplePage({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<{ q?: string }> }) {
  const { workspaceId } = await params;
  const user = await requireWorkspaceUser(workspaceId);
  const initialQuery = ((await searchParams).q ?? "").slice(0, 100);
  return <PeopleDirectory workspaceId={workspaceId} viewerId={user.id} canManage={user.role === "ADMIN"} initialQuery={initialQuery} />;
}
