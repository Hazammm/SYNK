import { connection } from "next/server";
import { api } from "@/lib/errors";
import { requireUser } from "@/lib/session";

// Public identifiers for the Dropbox and OneDrive pickers; null hides that option in the composer.
export async function GET() {
  // Read per request: outside api() so Next.js never prerenders it at build time.
  await connection();
  return api(async () => {
    await requireUser();
    return { dropboxAppKey: process.env.DROPBOX_APP_KEY || null, oneDriveClientId: process.env.ONEDRIVE_CLIENT_ID || null };
  });
}
