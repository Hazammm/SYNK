import { notFound } from "next/navigation";
import AuthAside from "@/components/AuthAside";
import AuthPage from "@/components/AuthPage";
import { SAMPLES } from "@/features/landing/samples";
import { oidcEnabled, oidcName } from "@/lib/oidc-provider";

export const instant = false;

export function generateStaticParams() {
  return SAMPLES.map(({ id }) => ({ sample: id }));
}

// The real sign-in page with the sample's side panel, so each pairing can be judged as visitors will see it.
export default async function SampleSignIn({ params }: PageProps<"/samples/[sample]/sign-in">) {
  const { sample } = await params;
  const found = SAMPLES.find(({ id }) => id === sample);
  if (!found) notFound();
  const codeHosts = [
    ...(process.env.GITHUB_ID && process.env.GITHUB_SECRET ? [{ id: "github", name: "GitHub" }] : []),
    ...(process.env.BITBUCKET_ID && process.env.BITBUCKET_SECRET ? [{ id: "bitbucket", name: "Bitbucket" }] : []),
    ...(oidcEnabled() ? [{ id: "oidc", name: oidcName() }] : []),
  ];
  return (
    <AuthPage
      inviteToken=""
      authError=""
      googleEnabled={!!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}
      codeHosts={codeHosts}
      aside={<AuthAside><found.Panel /></AuthAside>}
    />
  );
}
