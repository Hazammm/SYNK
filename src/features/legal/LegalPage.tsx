import Link from "next/link";
import Logo from "@/components/Logo";
import styles from "./Legal.module.css";

// The shared frame for the privacy policy and the terms: the logo home, a title, the date it last changed,
// and links between the two pages.
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/" aria-label="Synk home"><Logo size={20} /></Link>
        <nav aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </header>
      <main className={styles.body}>
        <h1>{title}</h1>
        <p className={styles.updated}>Last updated {updated}</p>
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
