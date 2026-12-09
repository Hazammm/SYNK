import Link from "next/link";
import { ArrowRight, Check, Clock3, FileText, Hash, KanbanSquare, ListChecks, MessageCircle, ScrollText, KeyRound } from "lucide-react";
import Logo, { LogoMark } from "@/components/Logo";
import SynkAiMark from "@/components/SynkAiMark";
import ScrollSpyNav from "./ScrollSpyNav";
import { BETA, COMPARE, FAIR, GUARDRAILS, MODULES, PLAN, TRADEMARKS } from "./content";
import s from "./Sample2.module.css";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "workspace", label: "One workspace" },
  { id: "guardrails", label: "Guardrails" },
  { id: "compare", label: "Compare" },
  { id: "pricing", label: "Pricing" },
];

const MODULE_ICONS = { chat: MessageCircle, tickets: KanbanSquare, docs: FileText, time: Clock3 };
const GUARD_ICONS = [KeyRound, ListChecks, ScrollText];

// Sample 2, "AI first": always dark, product-led, with Synk AI as the headline.
export default function Sample2({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className={s.page} data-theme="dark">
      <div className={s.glow} aria-hidden="true" />
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <div className={s.headerActions}>
          <Link href={signInHref} className={s.ghost}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Start free</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Start free" }} />

      <main>
        <section id="overview" className={s.hero}>
          <p className={s.pill}><SynkAiMark size={15} /> Synk AI · {BETA}</p>
          <h1>Ask once. <span>Synk AI checks your chat, tickets and docs.</span></h1>
          <p className={s.lede}>Your team&apos;s chat, tickets, docs and time tracking live in one workspace, so Synk AI can find the thread, update the ticket and write the page in one conversation. It works with your permissions, never more.</p>
          <div className={s.actions}>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Start free <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href={signInHref} className={`${s.ghost} ${s.large}`}>Sign in</Link>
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
          <div className={s.head}>
            <h2>One workspace, so one AI can see it all.</h2>
            <p>Most teams spread this across four apps. Synk keeps it together, which is why one assistant can work across it.</p>
          </div>
          <ul className={s.bento}>
            {MODULES.map(m => {
              const Icon = MODULE_ICONS[m.id];
              return <li key={m.id} data-module={m.id}>
                <p className={s.instead}>Instead of {m.instead}</p>
                <span className={s.icon} aria-hidden="true"><Icon size={18} /></span>
                <h3>{m.name}</h3>
                <p>{m.line}</p>
                <ul>{m.points.map(point => <li key={point}><Check size={13} aria-hidden="true" />{point}</li>)}</ul>
              </li>;
            })}
          </ul>
        </section>

        <section id="guardrails" className={s.section}>
          <div className={s.head}>
            <h2>Powerful, and on a short leash.</h2>
            <p>Synk AI can file tickets, update them and write pages. It does all of it through the same access rules as you.</p>
          </div>
          <ul className={s.guards}>
            {GUARDRAILS.map((g, index) => {
              const Icon = GUARD_ICONS[index];
              return <li key={g.title}><span aria-hidden="true"><Icon size={18} /></span><h3>{g.title}</h3><p>{g.text}</p></li>;
            })}
          </ul>
        </section>

        <section id="compare" className={s.section}>
          <div className={s.head}>
            <h2>Four tools, or one.</h2>
            <p>{FAIR}</p>
          </div>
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
