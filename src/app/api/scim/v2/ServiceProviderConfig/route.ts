import { scim } from "../scim-response";

// What Synk's SCIM server supports: users only, PATCH, a userName filter, and bearer tokens.
export async function GET(request: Request) {
  return scim(request, async () => ({
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
    patch: { supported: true }, bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 }, changePassword: { supported: false }, sort: { supported: false }, etag: { supported: false },
    authenticationSchemes: [{ type: "oauthbearertoken", name: "Bearer token", description: "The SCIM token from Settings, Workspace admin." }],
  }));
}
