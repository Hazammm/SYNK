import type { NextConfig } from "next";

// What pages may load. Scripts: Synk's own, Next.js's inline bootstrap and theme script, and the Dropbox and
// OneDrive pickers. Images: any https address, for link previews and sign-in profile pictures. Connections: Synk's
// own address (its API and live chat). Nothing may frame Synk. API responses set their own, stricter policy (for
// example, PDF previews), so this one applies to pages only.
const dev = process.env.NODE_ENV !== "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://www.dropbox.com https://js.live.net`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "frame-src 'self' https://www.dropbox.com https://*.live.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // A stray lockfile in a parent folder would otherwise be picked as the workspace root.
  turbopack: { root: __dirname },
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
        // Browsers ignore this over plain http (local development) and keep to https for a year once they see it.
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    }, {
      source: "/((?!api/).*)",
      headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy }],
    }];
  },
};

export default nextConfig;
