import Link from "next/link";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import Logo, { LogoMark } from "@/components/Logo";
import { BoardWindow, RecordStory } from "@/components/ProductPeek";
import SynkAiMark from "@/components/SynkAiMark";
import { ThemeToggle } from "@/components/SynkShell";
import ScrollSpyNav from "./ScrollSpyNav";
import { BETA, BETA_NOTE, COMPARE, FAIR, GUARDRAILS, MODULES, PLAN, SECURITY, TRADEMARKS } from "./content";
import s from "./Sample1.module.css";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "why", label: "Why one workspace" },
  { id: "ai", label: "Synk AI" },
  { id: "compare", label: "Compare" },
  { id: "security", label: "Security" },
  { id: "pricing", label: "Pricing" },
];

// Sample 1, "One workspace": the current editorial style, sharpened around one message.
export default function Sample1({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <div className={s.headerActions}>
          <ThemeToggle />
          <Link href={signInHref} className={s.ghost}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Create a free workspace</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Start free" }} />

      <main>
        <section id="overview" className={s.hero}>
          <p className={s.pill}><i aria-hidden="true" />{BETA}</p>
          <h1>One workspace instead of <span>four.</span></h1>
          <p className={s.lede}>Synk brings your team&apos;s chat, tickets, docs and time tracking into one app, with an AI that works across them. Everything you would otherwise split between Slack, Jira, Notion and Toggl.</p>
          <div className={s.actions}>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Create a free workspace <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href={signInHref} className={`${s.ghost} ${s.large}`}>Sign in</Link>
          </div>
          <p className={s.note}>{BETA_NOTE}</p>
          <div className={s.window}><div className={s.windowScroll}><BoardWindow /></div></div>
        </section>

        <section id="why" className={s.section}>
          <div className={s.head}>
            <p className={s.kicker}>Why one workspace</p>
            <h2>Four apps means four of everything.</h2>
            <p>Four accounts, four searches, four sets of permissions and four places a decision can hide. In Synk a key like <code>SYN-128</code> is the same ticket in chat, on the board, in a page and on your timesheet.</p>
          </div>
          <div className={s.merge}>
            <ul className={s.apart} aria-label="What teams use today">
              {MODULES.map(m => <li key={m.id}><b>{m.instead}</b><span>{m.job}</span></li>)}
            </ul>
            <span className={s.arrow} aria-hidden="true"><ArrowRight size={18} /></span>
            <div className={s.together}>
              <p className={s.togetherHead}><LogoMark size={22} /> Synk</p>
              <ul>{MODULES.map(m => <li key={m.id}><Check size={15} aria-hidden="true" /><div><b>{m.name}</b><span>{m.line}</span></div></li>)}</ul>
              <p className={s.aiRow}><SynkAiMark size={16} /> Synk AI works across chat, tickets and docs</p>
            </div>
          </div>
        </section>

        <section id="ai" className={`${s.section} ${s.split}`}>
          <div>
            <div className={s.head}>
              <p className={s.kicker}>Synk AI</p>
              <h2>One AI for the whole workspace.</h2>
              <p>Ask Synk AI to catch you up on a channel, find the ticket behind a decision or draft the spec. It reads chat, tickets and docs in one conversation, because they live in one place.</p>
            </div>
            <ul className={s.points}>
              {GUARDRAILS.map(g => <li key={g.title}><span aria-hidden="true"><Check size={15} /></span><div><h3>{g.title}</h3><p>{g.text}</p></div></li>)}
            </ul>
          </div>
          <div className={s.visual}><RecordStory /></div>
        </section>

        <section id="compare" className={s.section}>
          <div className={s.head}>
            <p className={s.kicker}>Compare</p>
            <h2>Your stack today, and with Synk.</h2>
            <p>{FAIR}</p>
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th scope="col"><span className="sr-only">Topic</span></th><th scope="col">Slack, Jira, Notion and Toggl</th><th scope="col"><span className={s.synkHead}><LogoMark size={16} /> Synk</span></th></tr></thead>
              <tbody>{COMPARE.map(row => <tr key={row.topic}><th scope="row">{row.topic}</th><td>{row.apart}</td><td>{row.synk}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section id="security" className={s.section}>
          <div className={s.securityBox}>
            <div className={s.head}>
              <span className={s.shield} aria-hidden="true"><ShieldCheck size={20} /></span>
              <h2>Access rules that hold everywhere.</h2>
              <p>The same check runs for a browser request, a live update and an AI tool call, inside the same database transaction as the change.</p>
            </div>
            <ul className={s.checks}>{SECURITY.map(item => <li key={item}><Check size={16} aria-hidden="true" /><span>{item}</span></li>)}</ul>
          </div>
        </section>

        <section id="pricing" className={`${s.section} ${s.pricingWrap}`}>
          <div className={s.pricing}>
            <div>
              <p className={s.kicker}>Pricing</p>
              <h2>Free during beta.</h2>
              <p>Every feature, for your whole team, while Synk is in beta. No card needed.</p>
              <div className={s.actions}>
                <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Create a free workspace <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
            <ul className={s.plan}>{PLAN.map(item => <li key={item}><Check size={16} aria-hidden="true" />{item}</li>)}</ul>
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
