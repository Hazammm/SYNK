"use client";

import Link from "next/link";

const INK = "#1b1f1c";
const button = { display: "inline-flex", alignItems: "center", minHeight: 50, padding: "0 22px", border: `2px solid ${INK}`, borderRadius: 14, font: "inherit", fontWeight: 600, textDecoration: "none", cursor: "pointer" } as const;

// Shown only if the root layout itself fails, so it cannot rely on the app's styles or fonts.
// Inline colours keep it in the home page's Studio Blocks style: cream paper, ink outlines, a green shadow.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ display: "grid", placeContent: "center", gap: 16, minHeight: "100dvh", margin: 0, padding: 24, background: "#f6f1e7", color: INK, fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <title>Something went wrong · Synk</title>
        <h1 style={{ margin: 0, fontSize: 40, fontWeight: 800, letterSpacing: "-0.03em" }}>Something went wrong</h1>
        <p style={{ margin: 0, color: "#474d49" }}>Synk couldn&apos;t load. Try again in a moment.</p>
        <p style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14, margin: "12px 0 0" }}>
          <button type="button" onClick={() => retry()} style={{ ...button, background: INK, color: "#f6f1e7", boxShadow: "5px 5px 0 #17785f" }}>Try again</button>
          <Link href="/" style={{ ...button, background: "#fff", color: INK }}>Back to home</Link>
        </p>
      </body>
    </html>
  );
}
