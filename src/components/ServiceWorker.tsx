"use client";

import { useEffect } from "react";

// Registers /sw.js once the page has loaded, in browsers that support it.
export default function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Not installable in this browser; Synk works the same without it.
    });
  }, []);
  return null;
}
