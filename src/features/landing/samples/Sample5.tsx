import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Logo from "@/components/Logo";
import { ThemeToggle } from "@/components/SynkShell";
import ScrollSpyNav from "./ScrollSpyNav";
import { FAIR, MODULES, PLAN, TRADEMARKS } from "./content";
import s from "./Sample5.module.css";

const STATEMENTS = [
  ...MODULES.map(m => ({ id: m.verb.toLowerCase(), verb: m.verb, instead: `Instead of ${m.instead}`, line: m.line, points: m.points })),
  { id: "ask", verb: "Ask", instead: "Across all of it", line: "One AI for your chat, tickets and docs.", points: ["Catches you up on a channel", "Finds and files tickets", "Asks before it edits a ticket"] },
];

const SECTIONS = [
  { id: "overview", label: "Overview" },
  ...STATEMENTS.map(({ id, verb }) => ({ id, label: verb })),
  { id: "free", label: "Free" },
];

// Sample 5, "Manifesto": very little on the page and every word large. One idea per screen.
export default function Sample5({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <div className={s.headerActions}>
          <ThemeToggle />
          <Link href={signInHref} className={s.link}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Start free</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Start free" }} />

      <main>
        <section id="overview" className={s.hero}>
          <p className={s.small}>Synk · Free during beta</p>
          <h1>Work in one place<span>.</span></h1>
          <div className={s.heroRow}>
            <p className={s.lede}>Chat, tickets, docs and time tracking, with one AI across your work. For teams done juggling four apps.</p>
            <div className={s.actions}>
              <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Start free <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link href={signInHref} className={s.link}>Sign in <ArrowRight size={14} aria-hidden="true" /></Link>
            </div>
          </div>
          <div className={s.equation} role="img" aria-label="Slack, Jira, Notion and Toggl, in one: Synk">
            <ul aria-hidden="true">{MODULES.map(m => <li key={m.id}>{m.instead}</li>)}</ul>
            <span className={s.brace} aria-hidden="true" />
            <p aria-hidden="true">synk<span>.</span></p>
          </div>
        </section>

        {STATEMENTS.map(({ id, verb, instead, line, points }) => <section key={id} id={id} className={s.statement}>
          <h2>{verb}<span>.</span></h2>
          <div>
            <p className={s.instead}>{instead}</p>
            <p className={s.line}>{line}</p>
            <ul>{points.map(point => <li key={point}>{point}</li>)}</ul>
          </div>
        </section>)}

        <section id="free" className={s.free}>
          <h2>Free<span>.</span></h2>
          <div>
            <p className={s.line}>While Synk is in beta. Every feature, your whole team, no card.</p>
            <ul>{PLAN.map(item => <li key={item}>{item}</li>)}</ul>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Start free <ArrowRight size={16} aria-hidden="true" /></Link>
            <p className={s.fair}>{FAIR}</p>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={s.footerRow}>
          <Logo size={20} />
          <nav aria-label="Footer">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href={signInHref}>Sign in</Link>
          </nav>
        </div>
        <p className={s.trademarks}>{TRADEMARKS}</p>
      </footer>
    </div>
  );
}
