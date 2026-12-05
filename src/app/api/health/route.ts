import { connection } from "next/server";
import { db } from "@/lib/db";

// Health check for Railway and the uptime monitor: 200 when the server can reach the database, 503 when it cannot.
// Public, and says nothing beyond "ok" or "unavailable".
export async function GET() {
  await connection(); // checked on every request, never prerendered
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
