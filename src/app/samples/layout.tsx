import type { Metadata } from "next";

// Landing page samples, kept out of search results while a design is chosen.
export const metadata: Metadata = { title: "Synk landing samples", robots: { index: false, follow: false } };

export default function SamplesLayout({ children }: LayoutProps<"/samples">) {
  return children;
}
