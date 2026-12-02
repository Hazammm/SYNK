import { Suspense, type ReactNode } from "react";
import SynkShell from "@/components/SynkShell";
import { PageLoading } from "@/components/Status";
import { requireWorkspaceUser } from "@/lib/workspace-context";
import { listWorkspaces } from "@/features/workspaces/service";
import { I18nProvider } from "@/i18n/I18nProvider";
import { getLocale } from "@/i18n/locale";

export const instant = false;

export default async function WorkspaceRouteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const user = await requireWorkspaceUser(workspaceId);
  const [workspaces, locale] = await Promise.all([listWorkspaces(user.id), getLocale()]);

  return (
    <I18nProvider locale={locale}>
    <Suspense fallback={<PageLoading as="main" full label="Loading your workspace…" />}>
      <SynkShell
        userName={user.name ?? "Member"}
        workspaceId={workspaceId}
        workspaceName={user.workspaceName}
        role={user.role}
        workspaces={workspaces}
      >
        {children}
      </SynkShell>
    </Suspense>
    </I18nProvider>
  );
}

