import type { MetadataRoute } from "next";

// Lets browsers install Synk as an app (Chrome and Edge "Install", iOS "Add to Home Screen").
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Synk",
    short_name: "Synk",
    description: "Team chat, issue tracking, docs and time tracking in one workspace.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0e2a22",
    theme_color: "#17785f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
