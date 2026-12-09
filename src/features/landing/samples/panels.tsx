import { Check, Clock3, Command, FileText, Hash, KanbanSquare, Search, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import SynkAiMark from "@/components/SynkAiMark";
import { BETA, CHANGELOG, GUARDRAILS } from "./content";
import p from "./panels.module.css";

// Side panels for the sign-in page, one strategy per sample. People on this page have already
// chosen Synk, so none of them repeats the landing page pitch: they reward returning users,
// prove the core idea in one glance, or tell new users what they can trust.

// 1. What's new: real releases. Returning users see momentum; new users see a product that ships.
export function ChangelogPanel() {
  return (
    <div className={p.card}>
      <p className={p.eyebrow}><Sparkles size={14} aria-hidden="true" /> What&apos;s new in Synk</p>
      <h2 className={p.title}>Shipped this month</h2>
      <ol className={p.timeline}>
        {CHANGELOG.map(item => <li key={item.title}><time>{item.date}</time><div><b>{item.title}</b><p>{item.text}</p></div></li>)}
      </ol>
      <p className={p.foot}><i aria-hidden="true" />{BETA}</p>
    </div>
  );
}

// 2. Proof in one glance: a single question answered from chat, tickets and docs together.
export function AiAnswerPanel() {
  return (
    <div className={p.ai}>
      <h2 className={p.title}>Ask once. Get the whole picture.</h2>
      <p className={p.sub}>Synk AI answers from your chat, tickets and docs together, because they live in one workspace.</p>
      <div className={p.thread} aria-hidden="true">
        <p className={p.ask}>What&apos;s still blocking the launch?</p>
        <ul className={p.steps}>
          <li><Hash size={12} /> Read #launch</li>
          <li><KanbanSquare size={12} /> Searched tickets</li>
          <li><FileText size={12} /> Opened Launch checklist</li>
        </ul>
        <div className={p.answer}>
          <p className={p.who}><SynkAiMark size={16} /> Synk AI</p>
          <p>Two things are left:</p>
          <ul>
            <li><code>SYN-128</code> Sprint burndown report is still <b>In Progress</b> with Daniyal.</li>
            <li>The <u>Launch checklist</u> has one open item: final copy review.</li>
          </ul>
          <p>Maya asked about SYN-128 in #launch this morning.</p>
        </div>
        <div className={p.offer}>
          <p>Move <code>SYN-128</code> to Review?</p>
          <span className={p.primary}>Confirm</span><span className={p.secondary}>Cancel</span>
        </div>
      </div>
    </div>
  );
}

// 3. Welcome back: short, true tips that make a returning user faster today.
const TIPS = [
  { icon: Command, title: "Jump anywhere", text: <>Press <kbd>Ctrl</kbd> <kbd>K</kbd> to open any page, channel or person.</> },
  { icon: KanbanSquare, title: "Link a ticket by typing it", text: <>Write a key like <code>SYN-128</code> in chat or a page and it becomes a link.</> },
  { icon: Search, title: "Ask what you missed", text: <>Ask Synk AI &ldquo;what did I miss in #design today?&rdquo;</> },
  { icon: Clock3, title: "Time without a timesheet", text: <>Start a timer from a ticket and your week fills in as you work.</> },
  { icon: UserPlus, title: "Bring in a client", text: <>Invite a guest to just the channels they need.</> },
];

export function TipsPanel() {
  return (
    <div className={p.card}>
      <p className={p.eyebrow}><Sparkles size={14} aria-hidden="true" /> Welcome back</p>
      <h2 className={p.title}>Five things worth knowing</h2>
      <ul className={p.tips}>
        {TIPS.map(({ icon: Icon, title, text }) => <li key={title}><span aria-hidden="true"><Icon size={16} /></span><div><b>{title}</b><p>{text}</p></div></li>)}
      </ul>
    </div>
  );
}

// 4. Trust: what Synk AI will and will not do, for teams deciding whether to let an AI in.
export function PromisesPanel() {
  return (
    <div className={p.promises}>
      <p className={p.mono}>SYNK AI · THREE RULES</p>
      <h2 className={p.title}>An AI you can let into your workspace.</h2>
      <ol>
        {GUARDRAILS.map((rule, index) => <li key={rule.title}><span className={p.num}>0{index + 1}</span><div><b>{rule.title}</b><p>{rule.text}</p></div></li>)}
      </ol>
      <p className={p.footMono}><ShieldCheck size={14} aria-hidden="true" /> Sessions can be revoked at any time, and a password change signs out every other device.</p>
    </div>
  );
}

// 5. A note from the founder: an early-stage company's most honest asset is the person behind it.
export function FounderNotePanel() {
  return (
    <figure className={p.letter}>
      <p className={p.eyebrow}>A note from the founder</p>
      <blockquote>
        <p>Most teams run on four apps: one to talk, one to track work, one to write things down and one to log hours. Each is good at its job. Together they scatter your work across four searches and four sets of permissions.</p>
        <p>Synk puts all of it in one workspace, with an AI that works across it and sees only what you can.</p>
        <p>We are in beta, and Synk is free while we are. If something is missing, tell us.</p>
      </blockquote>
      <figcaption><span className={p.sign}>Hazam</span><span>Founder, Synk</span></figcaption>
      <p className={p.badges}><span><Check size={13} aria-hidden="true" /> {BETA}</span><span><Check size={13} aria-hidden="true" /> No card needed</span></p>
    </figure>
  );
}
