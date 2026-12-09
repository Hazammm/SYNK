import Link from "next/link";
import Logo from "@/components/Logo";
import { SAMPLES } from "@/features/landing/samples";

// A list of the landing samples, each with its sign-in pairing.
export default function SamplesIndex() {
  return (
    <main style={{ width: "min(100% - 48px, 760px)", margin: "0 auto", padding: "64px 0" }}>
      <Logo size={24} />
      <h1 style={{ margin: "32px 0 8px", fontSize: 32, letterSpacing: "-.03em" }}>Landing page samples</h1>
      <p style={{ margin: 0, color: "var(--muted)", fontSize: 16 }}>Five directions for the public page, each paired with a different side panel on the sign-in page.</p>
      <ol style={{ display: "grid", gap: 12, margin: "32px 0 0", padding: 0, listStyle: "none" }}>
        {SAMPLES.map(sample => <li key={sample.id} style={{ padding: 20, border: "1px solid var(--border)", borderRadius: 16, background: "var(--surface)" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{sample.id}. {sample.name}</h2>
          <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>{sample.idea}</p>
          <p style={{ margin: "4px 0 0", color: "var(--muted)" }}>Sign-in panel: {sample.panel}</p>
          <p style={{ display: "flex", gap: 16, margin: "12px 0 0", fontWeight: 600 }}>
            <Link href={`/samples/${sample.id}`} style={{ color: "var(--accent-text)" }}>Landing page</Link>
            <Link href={`/samples/${sample.id}/sign-in`} style={{ color: "var(--accent-text)" }}>Sign-in page</Link>
          </p>
        </li>)}
      </ol>
    </main>
  );
}
