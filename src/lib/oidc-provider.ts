import type { OAuthConfig } from "next-auth/providers/oauth";

type OidcProfile = { sub: string; email?: string; email_verified?: boolean; name?: string; preferred_username?: string; picture?: string };

// Single sign-on with any OpenID Connect identity provider (Okta, Microsoft Entra ID, Auth0, Keycloak, Google
// Workspace). Off until OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET are set. The callback URL to register
// with the provider is <NEXTAUTH_URL>/api/auth/callback/oidc.
export const oidcName = () => process.env.OIDC_NAME || "single sign-on";
export const oidcEnabled = () => Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID && process.env.OIDC_CLIENT_SECRET);

export function oidcProvider(): OAuthConfig<OidcProfile> {
  const issuer = process.env.OIDC_ISSUER!.replace(/\/$/, "");
  return {
    id: "oidc", name: oidcName(), type: "oauth", issuer,
    wellKnown: `${issuer}/.well-known/openid-configuration`,
    clientId: process.env.OIDC_CLIENT_ID, clientSecret: process.env.OIDC_CLIENT_SECRET,
    authorization: { params: { scope: "openid email profile" } },
    idToken: true, checks: ["pkce", "state"],
    // The company's identity provider vouches for the address, so an existing Synk account with it signs in.
    allowDangerousEmailAccountLinking: true,
    profile: profile => ({ id: profile.sub, name: profile.name ?? profile.preferred_username ?? profile.email ?? null, email: profile.email?.toLowerCase() ?? null, image: profile.picture ?? null }),
  };
}
