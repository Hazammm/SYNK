import AuthPage from "@/components/AuthPage";
import { authErrorMessage } from "@/lib/auth-errors";
import { oidcEnabled, oidcName } from "@/lib/oidc-provider";

export const instant = false;

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ invite?: string; error?: string }>;
}) {
  const params = await searchParams;
  const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const codeHosts = [
    ...(process.env.GITHUB_ID && process.env.GITHUB_SECRET ? [{ id: "github", name: "GitHub" }] : []),
    ...(process.env.BITBUCKET_ID && process.env.BITBUCKET_SECRET ? [{ id: "bitbucket", name: "Bitbucket" }] : []),
    ...(oidcEnabled() ? [{ id: "oidc", name: oidcName() }] : []),
  ];
  return (
    <AuthPage
      inviteToken={params.invite ?? ""}
      authError={authErrorMessage(params.error)}
      googleEnabled={googleEnabled}
      codeHosts={codeHosts}
    />
  );
}
