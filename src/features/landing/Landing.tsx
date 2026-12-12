import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { LogoMark } from "@/components/Logo";
import styles from "./Landing.module.css";

// Display face for the home page only; the app keeps Geist.
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", axes: ["opsz"] });

// Competitor names appear as plain text only (no logos). Claims about Synk describe features that exist today.
const TABS = [["Slack", "chat"], ["Jira", "tickets"], ["Notion", "docs"], ["Toggl", "time"]];

const MODULES = [
  { name: "Chat", tone: styles.mint, text: "Channels, threads and DMs. Polls for the important stuff, like the launch day snack." },
  { name: "Tickets", tone: styles.butter, text: "A board for every project, sprints, and a burndown chart that shows if you'll make the deadline." },
  { name: "Docs", tone: styles.white, text: "Briefs, notes and checklists as Markdown pages, kept next to the tickets they're about." },
  { name: "Time", tone: styles.mint, text: "Start a timer on a ticket. See who worked on what this week, and export it as CSV." },
];

const RULES = [
  { tone: styles.mint, title: "It sees what you see", text: "Your permissions, never more, on a five-minute pass for each question." },
  { tone: styles.butter, title: "It asks first", text: "Before it edits a ticket, you see the old and new values and choose Confirm." },
  { tone: styles.white, title: "It keeps receipts", text: "Every action, preview and refusal is written to an action log." },
];

const STEPS = [
  { title: "Make a workspace", text: "Sign up with email, Google, GitHub or Bitbucket." },
  { title: "Invite your team", text: "Send invites by email. Add your supervisor or client as a guest." },
  { title: "Start a project", text: "You get a board, a backlog and a docs tree. Add your first ticket." },
];

const FAQ = [
  { q: "Can our supervisor see everything?", a: "Only if you want. Add them as a guest and they see just the channels you choose." },
  { q: "Does it work on our phones?", a: "Yes, in the browser, and you can add it to your home screen. Offline messages send later." },
  { q: "Is it in Urdu?", a: "Menus and settings come in English or Urdu (اردو). Messages show as you wrote them." },
  { q: "Will Synk AI do our work for us?", a: "It finds things and handles the busywork, like filing tickets and drafting pages. The real work is still yours." },
];

const FAQ_SCHEMA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

const START = "/create-workspace";

// The public home page: warm, playful and aimed at small teams, with Synk AI's limits stated plainly.
export default function Landing() {
  return (
    <div className={`${styles.page} ${display.variable}`} data-theme="light">
      <header className={styles.header}>
        <Link href="/" aria-label="Synk home" className={styles.brand}><LogoMark size={26} /><span>Synk</span></Link>
        <nav aria-label="Main" className={styles.nav}>
          <a href="#tabs">Product</a>
          <a href="#ai">Synk AI</a>
          <a href="#steps">Get started</a>
          <a href="#price">Pricing</a>
        </nav>
        <div className={styles.headerActions}>
          <Link href="/login" className={styles.textLink}>Sign in</Link>
          <Link href={START} className={`${styles.button} ${styles.primary} ${styles.small}`}>Start free</Link>
        </div>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.badge}>Free while we&apos;re in beta</p>
            <h1>Group projects, minus the <span className={styles.nowrap}>group-chat</span> chaos.</h1>
            <p className={styles.lead}>Synk gives your team one place for chat, tickets, docs and hours, plus Synk AI to find things and do the boring bits. It asks before it changes anything.</p>
            <div className={styles.actions}>
              <Link href={START} className={`${styles.button} ${styles.primary}`}>Make a workspace</Link>
              <a href="#tabs" className={`${styles.button} ${styles.secondary}`}>See what&apos;s inside</a>
            </div>
          </div>

          <div className={styles.stickers} aria-hidden="true">
            <div className={`${styles.sticker} ${styles.white} ${styles.bubble}`}><b>Sara · #support</b><p>bug: checkout is blank after 5 pm</p></div>
            <div className={`${styles.sticker} ${styles.butter} ${styles.right}`}><code>EAT-6 · High · Bilal</code><p><strong>Checkout fails when the cafeteria is closed</strong></p></div>
            <div className={`${styles.sticker} ${styles.mint}`}><b>Timer on EAT-6</b><p className={styles.timer}>01:52:14</p></div>
            <div className={`${styles.sticker} ${styles.white} ${styles.right} ${styles.ai}`}>
              <b>Synk AI</b>
              <p>Only EAT-6 blocks launch. Move it to Review?</p>
              <p className={styles.fakeButtons}><span>Confirm</span><span>Cancel</span></p>
            </div>
          </div>
        </section>

        <section id="tabs" className={styles.section}>
          <h2>Close four tabs. Open one.</h2>
          <ul className={styles.tabs} aria-label="Tools Synk replaces">
            {TABS.map(([tool, job]) => <li key={tool}><s>{tool}, for {job}</s><span aria-hidden="true">×</span></li>)}
            <li className={styles.synkTab}>Synk, for all four</li>
          </ul>
          <ul className={styles.modules}>
            {MODULES.map(({ name, tone, text }) => <li key={name} className={tone}><h3>{name}</h3><p>{text}</p></li>)}
          </ul>
        </section>

        <section id="ai" className={styles.section}>
          <div className={styles.aiBox}>
            <h2>Synk AI helps out. It doesn&apos;t take over.</h2>
            <p className={styles.aiLead}>Ask it what&apos;s blocking the launch, to file a bug from chat or to draft the retro. Three house rules keep it honest.</p>
            <ol className={styles.rules}>
              {RULES.map(({ tone, title, text }, index) => <li key={title}><span className={`${styles.number} ${tone}`}>{index + 1}</span><h3>{title}</h3><p>{text}</p></li>)}
            </ol>
          </div>
        </section>

        <section id="steps" className={styles.section}>
          <h2>Set up before the next meeting.</h2>
          <ol className={styles.steps}>
            {STEPS.map(({ title, text }, index) => <li key={title}><span className={styles.stepNumber}>{index + 1}</span><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </section>

        <section id="price" className={styles.section}>
          <div className={styles.price}>
            <p className={styles.free}>Free</p>
            <div className={styles.priceText}>
              <h2>While we&apos;re in beta, all of it is free.</h2>
              <p>Every feature, Synk AI included, for your whole team and your guests. No card.</p>
            </div>
            <Link href={START} className={`${styles.button} ${styles.primary}`}>Make a workspace</Link>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="faq-title">
          <h2 id="faq-title" className={styles.visuallyHidden}>Questions</h2>
          <div className={styles.faq}>
            {FAQ.map(({ q, a }) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
          </div>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_SCHEMA }} />
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <p className={styles.wordmark} aria-hidden="true">Synk</p>
          <nav aria-label="Footer" className={styles.footerNav}>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <a href="https://github.com/Hazammm/SYNK/issues" target="_blank" rel="noreferrer">Contact</a>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
