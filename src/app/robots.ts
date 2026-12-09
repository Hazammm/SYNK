import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

// Search engines may index the public pages; workspaces, invites and the API stay out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/w/", "/api/", "/join/", "/welcome", "/reset-password"] },
    sitemap: new URL("/sitemap.xml", siteUrl).toString(),
  };
}
