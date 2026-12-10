import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/features/legal/LegalPage";

export const metadata: Metadata = { title: "Terms of use · Synk", description: "The rules for using Synk.", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="5 December 2026">
      <p>These terms apply when you use Synk, a team workspace for chat, issue tracking, docs and time tracking. By creating an account or using Synk, you agree to them.</p>

      <h2>Your account</h2>
      <p>Give accurate details, keep your password safe, and tell us if you think someone else has used your account. You are responsible for what happens in your account. You must be old enough to agree to these terms where you live.</p>

      <h2>Workspaces</h2>
      <p>The person who creates a workspace, and the admins they choose, manage it: who can join, what members and guests can see, how long messages are kept, and whether the workspace is exported or deleted. If you join someone else&apos;s workspace, its admins can see and manage what you post there.</p>

      <h2>Your content</h2>
      <p>You keep ownership of what you post. You give Synk permission to store, show and process it only so that the service works for you and your workspace, including sending it to Synk AI when you ask it something. Do not post anything you do not have the right to share.</p>

      <h2>Acceptable use</h2>
      <ul>
        <li>No illegal content, harassment, hate, or content that exploits anyone.</li>
        <li>No malware, spam, or attempts to break, overload or get around Synk&apos;s security and permissions.</li>
        <li>No using Synk AI, the API or webhooks to do what you are not allowed to do yourself.</li>
      </ul>
      <p>We may suspend accounts or remove content that breaks these rules.</p>

      <h2>Synk AI</h2>
      <p>Synk AI can be wrong. Check its answers before relying on them. It asks you to confirm before it changes an existing ticket, and it can only do what your permissions allow.</p>

      <h2>Connected services</h2>
      <p>When you connect GitHub, Bitbucket, Google Drive or Google Calendar, your use of those services is also covered by their own terms. You can disconnect them at any time.</p>

      <h2>The service</h2>
      <p>Synk is in beta and is offered as it is, without warranties. It may change, be unavailable at times, or stop. Keep your own copies of anything important, for example with the workspace export. As far as the law allows, we are not liable for lost data, profits or indirect losses from using Synk.</p>

      <h2>Ending</h2>
      <p>You can stop using Synk at any time and ask us to delete your account. We may close accounts that break these terms.</p>

      <h2>Changes and contact</h2>
      <p>If these terms change, the date at the top will change too, and continuing to use Synk means you accept the new version. The <Link href="/privacy">privacy policy</Link> explains how your data is handled. Questions: <a href="https://github.com/Hazammm/SYNK/issues" rel="noreferrer">open an issue on GitHub</a>.</p>
    </LegalPage>
  );
}
