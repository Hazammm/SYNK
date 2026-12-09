import Link from "next/link";
import { ArrowRight, Check, Clock3, FileText, Hash, Square, SquareCheck } from "lucide-react";
import Logo from "@/components/Logo";
import SynkAiMark from "@/components/SynkAiMark";
import { ThemeToggle } from "@/components/SynkShell";
import ScrollSpyNav from "./ScrollSpyNav";
import { BETA_NOTE, FAIR, PLAN, TRADEMARKS } from "./content";
import s from "./Sample3.module.css";

// Small product moments, drawn with the app's tokens. Decorative: the step text carries the meaning.
const Face = ({ hue, children }: { hue: number; children: string }) => <span className={s.face} data-hue={hue}>{children}</span>;
const Key = () => <code className={s.key}>SYN-128</code>;

function ChatMoment() {
  return <div className={s.card}>
    <p className={s.cardHead}><Hash size={14} /> launch</p>
    <div className={s.msg}><Face hue={1}>MC</Face><div><p className={s.who}>Maya Chen <time>10:42</time></p><p>Can <Key /> make Friday&apos;s demo?</p></div></div>
    <div className={s.msg}><Face hue={0}>DA</Face><div><p className={s.who}>Daniyal <time>10:44</time></p><p>Should be in review by Thursday.</p></div></div>
  </div>;
}

function BoardMoment() {
  return <div className={`${s.card} ${s.board}`}>
    {["In Progress", "Review", "Done"].map(column => <div key={column} className={s.column}>
      <p className={s.columnHead}>{column}</p>
      {column === "Review" && <div className={`${s.ticket} ${s.moving}`}><p><Key /><span className={s.tag}>High</span></p><b>Sprint burndown report</b><Face hue={0}>DA</Face></div>}
      {column === "In Progress" && <div className={s.ticket}><p><code className={s.keyMuted}>SYN-129</code></p><b>Ticket comments</b><Face hue={2}>RK</Face></div>}
      {column === "Done" && <div className={s.ticket}><p><code className={s.keyMuted}>SYN-121</code></p><b>Drag between columns</b><Face hue={1}>MC</Face></div>}
    </div>)}
  </div>;
}

function DocMoment() {
  return <div className={`${s.card} ${s.doc}`}>
    <p className={s.cardHead}><FileText size={14} /> Launch checklist</p>
    <h4>Before Friday</h4>
    <ul>
      <li><SquareCheck size={15} /> Pricing page live</li>
      <li><Square size={15} /> Final copy review (Maya)</li>
      <li><Square size={15} /> <Key /> Sprint burndown report</li>
    </ul>
  </div>;
}

function TimeMoment() {
  return <div className={s.card}>
    <div className={s.timer}><span className={s.pulse}><Clock3 size={15} /></span><div><p className={s.label}>Tracking</p><p><Key /> Sprint burndown report</p></div><output>01:24:06</output></div>
    <div className={s.week}>{[["Mon", 62], ["Tue", 80], ["Wed", 45], ["Thu", 92], ["Fri", 30]].map(([day, height]) => <div key={day}><i style={{ height: `${height}%` }} /><span>{day}</span></div>)}</div>
  </div>;
}

function AskMoment() {
  return <div className={s.card}>
    <p className={s.ask}>What&apos;s blocking the launch?</p>
    <div className={s.reply}><p className={s.who}><SynkAiMark size={16} /> Synk AI</p><p><Key /> is still In Progress, and the checklist has one open item. Maya asked about it in #launch this morning.</p></div>
    <div className={s.confirm}><span>Move <Key /> to Review?</span><b>Confirm</b><em>Cancel</em></div>
  </div>;
}

const STEPS = [
  { id: "talk", verb: "Talk", instead: "Slack", title: "It starts as a message.", text: "Maya asks in #launch whether SYN-128 will make Friday's demo. The ticket key becomes a link, so anyone can open the ticket without leaving the channel.", Moment: ChatMoment },
  { id: "track", verb: "Track", instead: "Jira", title: "The ticket is already on the board.", text: "SYN-128 has its priority, owner and sprint. When the work is ready, drag it to Review.", Moment: BoardMoment },
  { id: "write", verb: "Write", instead: "Notion", title: "The plan links straight back.", text: "The launch checklist mentions SYN-128, and the mention opens the ticket. Docs live next to the work they describe.", Moment: DocMoment },
  { id: "time", verb: "Time", instead: "Toggl", title: "The hours land on the same record.", text: "Daniyal starts a timer from the ticket. His week adds up by day, ticket and person, with nothing copied across.", Moment: TimeMoment },
  { id: "ask", verb: "Ask", instead: "All four", title: "Synk AI can see the whole story.", text: "Ask what's blocking the launch and Synk AI reads the channel, the ticket and the page in one go. It suggests the change; you confirm it.", Moment: AskMoment },
];

const RELAY = ["The question", "The ticket", "The plan", "The hours"];

const SECTIONS = [
  { id: "overview", label: "Overview" },
  ...STEPS.map(({ id, verb }) => ({ id, label: verb })),
  { id: "pricing", label: "Pricing" },
];

// Sample 3, "Follow one ticket": warm and story-led. One ticket travels through all four tools while the picture follows the scroll.
export default function Sample3({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <Link href="/" aria-label="Synk home" className={s.logo}><Logo size={22} /></Link>
        <div className={s.headerActions}>
          <ThemeToggle />
          <Link href={signInHref} className={s.ghost}>Sign in</Link>
          <Link href="/create-workspace" className={s.cta}>Try Synk free</Link>
        </div>
      </header>
      <ScrollSpyNav sections={SECTIONS} styles={s} cta={{ href: "/create-workspace", label: "Try free" }} />

      <main>
        <section id="overview" className={s.hero}>
          <h1>Stop chasing one task across <span>four apps.</span></h1>
          <p className={s.lede}>A question in Slack, a ticket in Jira, a plan in Notion, the hours in Toggl. In Synk it&apos;s one workspace, and one record follows the work from the first message to the last hour.</p>
          <div className={s.actions}>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Try Synk free <ArrowRight size={16} aria-hidden="true" /></Link>
            <a href="#talk" className={`${s.ghost} ${s.large}`}>Follow a ticket</a>
          </div>
          <p className={s.note}>{BETA_NOTE}</p>
          <div className={s.relay}>
            <ol aria-label="Where one task usually goes">
              {STEPS.slice(0, 4).map((step, index) => <li key={step.id} data-step={step.id}><b>{step.instead}</b><span>{RELAY[index]}</span></li>)}
            </ol>
            <p className={s.relayBar}><span>In Synk, all four are</span> <Key /></p>
          </div>
        </section>

        <section className={s.story} aria-label="One ticket, start to finish">
          <div className={s.steps}>
            {STEPS.map(({ id, verb, instead, title, text, Moment }, index) => <article key={id} id={id} className={s.step} data-step={id}>
              <p className={s.stepTag}><span>{index + 1}</span>{verb}<em>{instead === "All four" ? "Across all four" : `Instead of ${instead}`}</em></p>
              <h2>{title}</h2>
              <p>{text}</p>
              <div className={s.inline} aria-hidden="true"><Moment /></div>
            </article>)}
          </div>
          <div className={s.stageWrap} aria-hidden="true">
            <div className={s.stage}>{STEPS.map(({ id, Moment }) => <div key={id} className={s.frame} data-step={id}><Moment /></div>)}</div>
          </div>
        </section>

        <section id="pricing" className={s.pricing}>
          <div className={s.priceCard}>
            <h2>Free during beta.</h2>
            <p>Every feature, for your whole team. No card needed.</p>
            <ul>{PLAN.map(item => <li key={item}><Check size={16} aria-hidden="true" />{item}</li>)}</ul>
            <Link href="/create-workspace" className={`${s.cta} ${s.large}`}>Try Synk free <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <p className={s.fair}>{FAIR}</p>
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
