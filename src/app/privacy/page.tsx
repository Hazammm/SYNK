import type { Metadata } from "next";
import LegalPage from "@/features/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy policy · Synk", description: "What Synk collects, why, who it is shared with, and how to delete it.", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="22 December 2026">
      <p>Synk is a team workspace for chat, issue tracking, docs and time tracking. This page explains what Synk stores about you, why, and what you can do about it.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> your name, email address, and your password stored only as a secure hash. If you sign in with Google, GitHub, Bitbucket or your company&apos;s single sign-on, we receive your name, email address and profile picture from that service.</li>
        <li><strong>What you add to a workspace:</strong> messages, files, tickets, pages, time entries, reactions and profile details such as your title, status and time zone.</li>
        <li><strong>Connected services:</strong> if you connect GitHub, Bitbucket, Google Drive or Google Calendar, we store the access token that service gives us, used only for the feature you turned on: linking repositories, attaching Drive files, showing &ldquo;In a meeting&rdquo; while an event is on your calendar, or putting your due dates in a calendar that Synk makes in your Google account. Turning due dates off deletes that calendar.</li>
        <li><strong>Security records:</strong> your sign-in sessions and an audit log of admin actions in each workspace.</li>
      </ul>

      <h2>How we use it</h2>
      <p>Only to run Synk for you and your team: showing your workspace, delivering messages and notifications, sending emails you asked for (invitations, password resets, mentions and due date reminders you missed), and keeping accounts secure. We do not sell your data, show ads, or use it to track you across other sites.</p>

      <h2>Synk AI</h2>
      <p>When you ask Synk AI something, your message and the workspace details it needs to answer (such as matching tickets or channel messages you can already see) are sent to Google&apos;s Gemini model to produce the reply. Synk AI can only read and change what you are allowed to. On Google&apos;s free tier, Google may use this content to improve its services, so avoid sending anything confidential to Synk AI.</p>

      <h2>Who else handles your data</h2>
      <ul>
        <li><strong>Railway</strong> hosts the app, database and files, in the United States.</li>
        <li><strong>Mailtrap</strong> sends Synk&apos;s emails.</li>
        <li><strong>Google</strong> runs Synk AI, and Google, GitHub and Bitbucket handle sign-in when you choose them.</li>
        <li><strong>Your workspace admins</strong> can manage members, export the workspace, set how long messages are kept, and search messages for investigations. Each search is recorded in the audit log. They are also told when you leave Synk with a timer running, unless they turn this off.</li>
      </ul>

      <h2>Cookies and storage</h2>
      <p>Synk uses a sign-in cookie to keep you signed in and a cookie for your chosen language. Your theme, drafts and messages waiting to send offline are kept in your browser. There are no advertising or analytics cookies.</p>

      <h2>Keeping and deleting data</h2>
      <p>Your data stays until you or a workspace admin deletes it, or until the workspace&apos;s message retention removes old messages. You can edit your profile, sign out of other sessions and leave a workspace from Settings. To delete your account and everything only you own, contact us using the link below.</p>

      <h2>Security</h2>
      <p>Connections use HTTPS, passwords are hashed, two-factor sign-in is available, and every request is checked against your permissions. No system is perfectly secure, so please use a strong, unique password.</p>

      <h2>Changes and contact</h2>
      <p>If this policy changes, the date at the top will change too. Questions or requests: <a href="https://github.com/Hazammm/SYNK/issues" rel="noreferrer">open an issue on GitHub</a>.</p>
    </LegalPage>
  );
}
