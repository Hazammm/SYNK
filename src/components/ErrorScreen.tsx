import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "./Logo";
import { display } from "@/lib/fonts";
import s from "./ErrorScreen.module.css";

// Full-page 404 and error screens, in the same Studio Blocks style as the home page.
// When a page passes its own action (Try again), that becomes the main button and Back to home steps back.
export default function ErrorScreen({ code, title, message, children }: { code: string; title: string; message: string; children?: ReactNode }) {
  return (
    <div className={`${s.page} ${display.variable}`} data-theme="light">
      <header className={s.header}><Link href="/" aria-label="Synk home" className={s.brand}><LogoMark size={26} /><span>Synk</span></Link></header>
      <main className={s.main}>
        <p className={s.code}>{code}</p>
        <h1>{title}</h1>
        <p className={s.message}>{message}</p>
        <div className={s.actions}>
          {children}
          <Link href="/" className={`${s.button} ${children ? s.secondary : s.primary}`}>Back to home</Link>
        </div>
      </main>
    </div>
  );
}

export const retryClass = `${s.button} ${s.primary}`;
