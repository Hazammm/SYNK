import { createScimUser, listScimUsers } from "@/features/workspaces/scim";
import { scim } from "../scim-response";

export async function GET(request: Request) {
  return scim(request, auth => listScimUsers(auth, new URL(request.url).searchParams));
}

export async function POST(request: Request) {
  return scim(request, async auth => createScimUser(auth, await request.json()), 201);
}
