import Link from "next/link";
import { ArrowRight, Check, Clock3, FileText, Hash, KanbanSquare, KeyRound, ListChecks, MessageCircle, Plus, ScrollText } from "lucide-react";
import Logo, { LogoMark } from "@/components/Logo";
import SynkAiMark from "@/components/SynkAiMark";
import ScrollSpyNav from "./ScrollSpyNav";
import s from "./Landing.module.css";

// Competitor names appear as plain text only (no logos). Claims about them say what a team would
// use them for, never what they lack; claims about Synk describe features that exist today.

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "workspace", label: "One workspace" },
  { id: "guardrails", label: "Guardrails" },
  { id: "compare", label: "Compare" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
];

const MODULES = [
  { name: "Chat", icon: MessageCircle, instead: "Slack", line: "Channels, threads and direct messages, delivered live.", points: ["Type a ticket key and it links itself", "Guests see only the channels you choose", "Read and reply offline; it sends when you are back"] },
  { name: "Tickets", icon: KanbanSquare, instead: "Jira", line: "Boards, backlog and sprints, with burndown and velocity.", points: ["Drag tickets between columns", "Plan sprints from the backlog", "Burndown and velocity for every sprint"] },
  { name: "Docs", icon: FileText, instead: "Notion", line: "A tree of Markdown pages for every project.", points: ["Write, preview and nest pages", "Ticket keys link to the ticket", "Synk AI can draft a page for you"] },
  { name: "Time", icon: Clock3, instead: "Toggl", line: "A timer on any ticket and a weekly timesheet.", points: ["Start a timer from a ticket", "Add time by hand", "Hours by day, ticket and person"] },
];

const GUARDRAILS = [
  { icon: KeyRound, title: "Your permissions, never more", text: "Each turn, Synk AI gets a five-minute pass for one person, one workspace and one conversation. It sees only what that person can." },
  { icon: ListChecks, title: "It asks before it changes", text: "Edits to an existing ticket show every old and new value first. Nothing changes until you choose Confirm." },
  { icon: ScrollText, title: "Every action is logged", text: "Each call Synk AI makes is written to an action log, including previews and refusals." },
];

const COMPARE = [
  { topic: "Where work lives", apart: "Four apps, joined by integrations", synk: "One workspace, one set of records" },
  { topic: "Finding things", apart: "A separate search in each app", synk: "One search across messages, tickets and pages" },
  { topic: "Access", apart: "Members and permissions set up four times", synk: "One permission model for people and AI" },
  { topic: "AI", apart: "A separate assistant in each app, where offered", synk: "One AI across chat, tickets and docs" },
  { topic: "Cost", apart: "Four plans to choose and pay for", synk: "Free during beta" },
];

const FAQ = [
  { q: "Is Synk really free?", a: "Yes. Every feature is free for your whole team while Synk is in beta, and you don't need a card to sign up." },
  { q: "What can Synk AI see?", a: "Only what you can see. Each turn it gets a five-minute pass for one person, one workspace and one conversation, so it follows your permissions." },
  { q: "Will Synk AI change things without asking?", a: "Before it edits an existing ticket, it shows every old and new value and waits for you to choose Confirm. Every action it takes is written to an action log." },
  { q: "Can I invite people from outside my team?", a: "Yes. Invite them as guests and they see only the channels you choose." },
  { q: "How do I sign in?", a: "With your email and a password, or with Google, GitHub or Bitbucket. You can turn on two-factor sign-in in Settings." },
  { q: "Does it work on my phone?", a: "Yes. Synk works in your phone's browser and can be added to your home screen. Messages you write while offline send when you're back online." },
];

const FAQ_SCHEMA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

const PLAN = ["Chat, tickets, docs and time tracking", "Synk AI in every workspace", "Your whole team, plus guests", "Sign in with Google, GitHub or Bitbucket"];

// The public home page: always dark and product-led, with Synk AI as the headline.
export default function Landing() {
  return (
    <div className={s.page} data-theme="dark">
      <div className={s.glow} aria-hidden="true" />
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <div className={s.headerActions}>
          <Link href="/login" className={s.ghost}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Start free</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Start free" }} />

      <main>
        <section id="overview" className={s.hero}>
          <p className={s.pill}><SynkAiMark size={15} /> Synk AI · Free during beta</p>
          <h1>Ask once. <span>Synk AI checks your chat, tickets and docs.</span></h1>
          <div className={s.actions}>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Start free <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="/login" className={`${s.ghost} ${s.large}`}>Sign in</Link>
          </div>

          <div className={s.demo} aria-hidden="true">
            <div className={s.demoBar}><span /><span /><span /><b><SynkAiMark size={14} /> Synk AI</b></div>
            <div className={s.demoBody}>
              <p className={s.ask}>What&apos;s still blocking the launch, and who owns it?</p>
              <div className={s.sources}>
                <span><Hash size={12} /> #launch · 14 messages</span>
                <span><KanbanSquare size={12} /> 3 tickets</span>
                <span><FileText size={12} /> Launch checklist</span>
              </div>
              <div className={s.reply}>
                <p className={s.who}><SynkAiMark size={18} /> Synk AI</p>
                <p>Two things are left before launch:</p>
                <ol>
                  <li><code>SYN-128</code> <b>Sprint burndown report</b> is still In Progress. Daniyal owns it.</li>
                  <li>The <u>Launch checklist</u> page has one open item: <b>final copy review</b> (Maya).</li>
                </ol>
                <p>Maya asked in #launch this morning whether SYN-128 makes Friday&apos;s demo.</p>
              </div>
              <div className={s.confirm}>
                <p><SynkAiMark size={14} /> Synk AI wants to change <code>SYN-128</code></p>
                <dl><div><dt>Status</dt><dd><s>In Progress</s> → <strong>Review</strong></dd></div></dl>
                <p className={s.buttons}><span className={s.primary}>Confirm</span><span className={s.secondary}>Cancel</span></p>
              </div>
            </div>
          </div>
        </section>

        <section id="workspace" className={s.section}>
          <div className={s.head}><h2>One workspace, so one AI can see it all.</h2></div>
          <ul className={s.bento}>
            {MODULES.map(({ name, icon: Icon, instead, line, points }) => <li key={name}>
              <p className={s.instead}>Instead of {instead}</p>
              <span className={s.icon} aria-hidden="true"><Icon size={18} /></span>
              <h3>{name}</h3>
              <p>{line}</p>
              <ul>{points.map(point => <li key={point}><Check size={13} aria-hidden="true" />{point}</li>)}</ul>
            </li>)}
          </ul>
        </section>

        <section id="guardrails" className={s.section}>
          <div className={s.head}><h2>Powerful, and on a short leash.</h2></div>
          <ul className={s.guards}>
            {GUARDRAILS.map(({ icon: Icon, title, text }) => <li key={title}><span aria-hidden="true"><Icon size={18} /></span><h3>{title}</h3><p>{text}</p></li>)}
          </ul>
        </section>

        <section id="compare" className={s.section}>
          <div className={s.head}><h2>Four tools, or one.</h2></div>
          <div className={s.compare}>
            {COMPARE.map(row => <div key={row.topic} className={s.compareRow}>
              <p className={s.topic}>{row.topic}</p>
              <p className={s.apart}>{row.apart}</p>
              <p className={s.synk}><LogoMark size={16} /> {row.synk}</p>
            </div>)}
          </div>
        </section>

        <section id="pricing" className={s.section}>
          <div className={s.price}>
            <p className={s.pill}><i aria-hidden="true" /> Public beta</p>
            <h2>Free while we&apos;re in beta.</h2>
            <p>Every feature, for your whole team. No card needed.</p>
            <ul>{PLAN.map(item => <li key={item}><Check size={15} aria-hidden="true" />{item}</li>)}</ul>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Create your workspace <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </section>

        <section id="faq" className={s.section}>
          <div className={s.head}><h2>Questions, answered.</h2></div>
          <div className={s.faq}>
            {FAQ.map(({ q, a }) => <details key={q}><summary>{q}<Plus size={18} aria-hidden="true" /></summary><p>{a}</p></details>)}
          </div>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_SCHEMA }} />
        </section>
      </main>

      <footer className={s.footer}>
        <Logo size={20} />
        <nav aria-label="Footer">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://github.com/Hazammm/SYNK/issues" target="_blank" rel="noreferrer">Contact</a>
          <Link href="/login">Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
