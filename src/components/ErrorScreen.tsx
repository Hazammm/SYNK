import Link from "next/link";
import type { ReactNode } from "react";
import Logo from "./Logo";
import s from "./ErrorScreen.module.css";

// Full-page 404 and error screens, in the same dark style as the home page.
export default function ErrorScreen({ code, title, message, children }: { code: string; title: string; message: string; children?: ReactNode }) {
  return (
    <div className={s.page} data-theme="dark">
      <div className={s.glow} aria-hidden="true" />
      <header className={s.header}><Link href="/" aria-label="Synk home"><Logo size={22} /></Link></header>
      <main className={s.main}>
        <p className={s.code}>{code}</p>
        <h1>{title}</h1>
        <p className={s.message}>{message}</p>
        <div className={s.actions}>
          {children}
          <Link href="/" className={s.home}>Back to home</Link>
        </div>
      </main>
    </div>
  );
}

export const retryClass = s.retry;
