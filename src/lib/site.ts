// The site's public address, used for absolute links in metadata, robots.txt and the sitemap.
export const siteUrl = new URL(process.env.NEXTAUTH_URL ?? "http://localhost:3000");
