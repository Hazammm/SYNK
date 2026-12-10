"use client";

import Link from "next/link";

// Shown only if the root layout itself fails, so it cannot rely on the app's styles or fonts.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ display: "grid", placeContent: "center", gap: 16, minHeight: "100dvh", margin: 0, padding: 24, background: "#0a0c0b", color: "#eceeed", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <title>Something went wrong · Synk</title>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Something went wrong</h1>
        <p style={{ margin: 0, color: "#9ea6a2" }}>Synk couldn&apos;t load. Try again in a moment.</p>
        <p style={{ display: "flex", justifyContent: "center", gap: 10, margin: "8px 0 0" }}>
          <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: "0 22px", border: 0, borderRadius: 999, background: "#2fb891", color: "#06120e", font: "inherit", fontWeight: 600, cursor: "pointer" }}>Try again</button>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 22px", border: "1px solid #3a403d", borderRadius: 999, color: "#eceeed", fontWeight: 600, textDecoration: "none" }}>Back to home</Link>
        </p>
      </body>
    </html>
  );
}
