import SettingsView from "@/features/account/SettingsView";
import { getAccount } from "@/features/account/service";
import { requireLoginSession } from "@/lib/session";
import { requireWorkspaceUser } from "@/lib/workspace-context";

export const instant = false;

export default async function WorkspaceSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ section?: string; inviteDelivery?: string; welcomeEmail?: string }>;
}) {
  const { workspaceId } = await params;
  const user = await requireWorkspaceUser(workspaceId);
  const { sessionId } = await requireLoginSession();
  const account = await getAccount(user.id, sessionId);
  const search = await searchParams;
  return <SettingsView
    initialSection={search.section}
    initialAccount={account}
    workspace={{ id: workspaceId, role: user.role, userId: user.id }}
    inviteDeliveryFailed={search.inviteDelivery === "failed"}
    welcomeEmailFailed={search.welcomeEmail === "failed"}
  />;
}
