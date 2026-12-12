import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { display } from "@/lib/fonts";
import styles from "./Legal.module.css";

const PAGES = [
  { href: "/privacy", label: "Privacy", title: "Privacy policy" },
  { href: "/terms", label: "Terms", title: "Terms of use" },
];

// The shared frame for the privacy policy and the terms, in the home page's Studio Blocks style: the logo home,
// a switch between the two pages, and the text on one white card with the date it last changed.
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className={`${styles.page} ${display.variable}`} data-theme="light">
      <header className={styles.top}>
        <Link href="/" aria-label="Synk home" className={styles.brand}><LogoMark size={26} /><span>Synk</span></Link>
        <nav aria-label="Legal">
          {PAGES.map(page => <Link key={page.href} href={page.href} aria-current={page.title === title ? "page" : undefined}>{page.label}</Link>)}
        </nav>
      </header>
      <main className={styles.body}>
        <p className={styles.updated}>Last updated {updated}</p>
        <h1>{title}</h1>
        {children}
      </main>
      <footer className={styles.footer}>
        <Link href="/">Home</Link>
        <Link href="/login">Sign in</Link>
        <a href="https://github.com/Hazammm/SYNK/issues" rel="noreferrer">Contact us on GitHub</a>
      </footer>
    </div>
  );
}
