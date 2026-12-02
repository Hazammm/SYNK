import { connection } from "next/server";

const headers = { "Content-Type": "application/scim+json", "Cache-Control": "no-store" };

// Discovery: IdPs read this before they have a token. User endpoints still require the SCIM bearer token.
export async function GET() {
  await connection();
  return new Response(JSON.stringify({
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
    patch: { supported: true }, bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 }, changePassword: { supported: false }, sort: { supported: false }, etag: { supported: false },
    authenticationSchemes: [{ type: "oauthbearertoken", name: "Bearer token", description: "The SCIM token from Settings, Workspace admin." }],
  }), { status: 200, headers });
}
