import { connection } from "next/server";
import { errorResponse } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { authenticateScim, type ScimAuth } from "@/features/workspaces/scim";

const headers = { "Content-Type": "application/scim+json", "Cache-Control": "no-store" };

// Runs a SCIM request: checks the bearer token, then answers in SCIM's JSON shape, errors included.
export async function scim(request: Request, action: (auth: ScimAuth) => Promise<unknown>, status = 200) {
  await connection(); // per request, never prerendered
  try {
    const auth = await authenticateScim(request.headers.get("authorization"));
    rateLimit(`scim:${auth.workspaceId}`, 300);
    const body = await action(auth);
    return body === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(body), { status, headers });
  } catch (error) {
    const plain = errorResponse(error);
    const { error: detail } = await plain.json() as { error: string };
    return new Response(JSON.stringify({ schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"], detail, status: String(plain.status) }), { status: plain.status, headers });
  }
}
