import Link from "next/link";
import { ArrowRight, Check, Plus } from "lucide-react";
import Logo, { LogoMark } from "@/components/Logo";
import { ThemeToggle } from "@/components/SynkShell";
import ScrollSpyNav from "./ScrollSpyNav";
import { AI_TOOLS, COMPARE, FAIR, FAQ, GUARDRAILS, MODULES, SECURITY, TRADEMARKS } from "./content";
import s from "./Sample4.module.css";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "platform", label: "Platform" },
  { id: "permissions", label: "Permissions" },
  { id: "ai", label: "Synk AI" },
  { id: "compare", label: "Compare" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
];

const SOURCES = ["Browser request", "Live update", "Synk AI tool call"];

const BETA_PLAN = [
  ["Price", "Free during beta"],
  ["Members", "Your whole team, plus guests"],
  ["Includes", "Chat, tickets, docs, time and Synk AI"],
  ["Sign-in", "Email, Google, GitHub or Bitbucket"],
  ["Card", "Not needed"],
];

// Sample 4, "Spec sheet": precise and technical, for teams that evaluate tools carefully. Leads with control and trust.
export default function Sample4({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <span className={s.status}><i aria-hidden="true" /> Public beta</span>
        <div className={s.headerActions}>
          <ThemeToggle />
          <Link href={signInHref} className={s.ghost}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Create a workspace</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Create a workspace" }} />

      <main>
        <section id="overview" className={s.hero}>
          <div className={s.heroText}>
            <p className={s.mono}>Synk / Team workspace / Free during beta</p>
            <h1>One workspace. One set of rules. <span>One AI that asks first.</span></h1>
            <p className={s.lede}>Synk does the jobs your team gives Slack, Jira, Notion and Toggl in one app, where every access rule holds everywhere: for people, for live updates and for AI.</p>
            <div className={s.actions}>
              <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Create a workspace <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link href={signInHref} className={`${s.ghost} ${s.large}`}>Sign in</Link>
            </div>
          </div>
          <figure className={s.flow}>
            <div className={s.sources}>{SOURCES.map(source => <p key={source}>{source}</p>)}</div>
            <div className={s.check}><p className={s.mono}>One check</p><code>can(action, facts)</code></div>
            <div className={s.db}><p className={s.mono}>Database</p><p>Same transaction as the change</p></div>
            <figcaption>Every request, from a person, a socket or the AI, passes the same permission function.</figcaption>
          </figure>
        </section>

        <section id="platform" className={s.section}>
          <header className={s.sectionHead}><p className={s.mono}>01 / Platform</p><h2>Four tools&apos; worth of work, one record system.</h2></header>
          <div className={s.specs}>
            <div className={`${s.specRow} ${s.specHeadRow}`}><span>Module</span><span>What it does</span><span>Instead of</span></div>
            {MODULES.map(m => <div key={m.id} className={s.specRow}>
              <span className={s.moduleName}>{m.name}</span>
              <span><b>{m.line}</b> {m.points.join(". ")}.</span>
              <span className={s.instead}>{m.instead}</span>
            </div>)}
          </div>
        </section>

        <section id="permissions" className={`${s.section} ${s.two}`}>
          <header className={s.sectionHead}>
            <p className={s.mono}>02 / Permissions</p>
            <h2>If you can&apos;t open it, it doesn&apos;t exist.</h2>
            <p>A ticket, page or project you cannot open looks exactly like one that was never created, in search, in links and in AI answers.</p>
          </header>
          <ol className={s.numbered}>{SECURITY.map(item => <li key={item}>{item}</li>)}</ol>
        </section>

        <section id="ai" className={s.section}>
          <header className={s.sectionHead}><p className={s.mono}>03 / Synk AI</p><h2>Six tools, your permissions, a log of every call.</h2></header>
          <div className={s.two}>
            <div className={s.tools}>
              {AI_TOOLS.map(tool => <div key={tool.name} className={s.tool}><code>{tool.name}</code><span>{tool.does}</span>{tool.name === "update_ticket" && <em>Asks first</em>}</div>)}
            </div>
            <ul className={s.rules}>{GUARDRAILS.map((rule, index) => <li key={rule.title}><span className={s.mono}>Rule 0{index + 1}</span><h3>{rule.title}</h3><p>{rule.text}</p></li>)}</ul>
          </div>
        </section>

        <section id="compare" className={s.section}>
          <header className={s.sectionHead}><p className={s.mono}>04 / Compare</p><h2>Separate tools, or Synk.</h2><p>{FAIR}</p></header>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th scope="col"><span className="sr-only">Topic</span></th><th scope="col">Separate tools</th><th scope="col"><span className={s.synkHead}><LogoMark size={15} /> Synk</span></th></tr></thead>
              <tbody>{COMPARE.map(row => <tr key={row.topic}><th scope="row">{row.topic}</th><td>{row.apart}</td><td><Check size={14} aria-hidden="true" /> {row.synk}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section id="pricing" className={`${s.section} ${s.two}`}>
          <header className={s.sectionHead}>
            <p className={s.mono}>05 / Pricing</p>
            <h2>Free during beta.</h2>
            <p>One plan with everything in it while Synk is in beta.</p>
            <div className={s.actions}><Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Create a workspace <ArrowRight size={16} aria-hidden="true" /></Link></div>
          </header>
          <dl className={s.plan}>{BETA_PLAN.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
        </section>

        <section id="faq" className={s.section}>
          <header className={s.sectionHead}><p className={s.mono}>06 / FAQ</p><h2>Questions teams ask first.</h2></header>
          <div className={s.faq}>{FAQ.map(item => <details key={item.q}><summary>{item.q}<Plus size={16} aria-hidden="true" /></summary><p>{item.a}</p></details>)}</div>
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
