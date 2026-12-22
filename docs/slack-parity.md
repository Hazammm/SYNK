# Slack parity features

This work closes the gaps found in the Synk vs Slack comparison and the review notes. Every feature below has a server check, so hiding a button is never the only protection.

## Chat

| Feature | How it works |
|---|---|
| Threads inbox | **Threads** in the chat sidebar lists threads you started or replied in, most recently active first. |
| Also send to channel | The thread composer has "Also send to #channel". The reply shows in the channel too, labelled "replied to a thread". |
| Save for later | The bookmark on a message saves it. **Saved for later** in the sidebar lists your saved messages; opening one jumps to it. |
| Copy link | Copies `/w/<workspace>/chat/<channel>?message=<id>`. Opening the link scrolls to the message and highlights it. |
| Mark unread | Marks a message and everything after it as unread for you. |
| Channel settings | The channel's creator and workspace admins can rename it, make it announcement-only, make it private, archive or unarchive it, and remove members. The default channel can't be archived, made private or have members removed. |
| Announcement-only | Only admins and the creator post new messages; everyone can still reply in threads. |
| Archive | History stays readable, but nobody can post until it is unarchived. |
| Mute | The bell in the channel header. A muted conversation only alerts you when you are @mentioned by name. |
| Forward | The arrow on a message opens a picker of the conversations you belong to. The copy says "Forwarded from #channel", naming the channel only if it is public. You must be able to read the original, and the target's posting rules apply. Polls and deleted messages can't be forwarded. |
| Drafts | Text you leave unsent is saved a second after you stop typing and comes back when you reopen the conversation. **Drafts** in the sidebar lists them; sending the message, or emptying the box, removes the draft. Drafts are stored on the server, so they follow you between devices. |
| Starred | The star in the channel header puts a channel or direct message in a **Starred** section at the top of your sidebar. Stars are personal. |
| Slash commands | `/away`, `/back`, `/status [emoji] text`, `/status clear`, `/mute`, `/unmute`, `/leave` and `/invite @Full Name` (or an email address), next to `/remind`, `/topic`, `/shrug` and `/clear`. Each uses an existing endpoint, so the usual permission checks apply. |
| Mentions | `@Full Name` works for names with spaces, as do `@channel` and `@here`. |
| Presence | Green dots show who is online as soon as chat opens, not only people who connect afterwards. Away people show as offline. |

## Alerts and notifications

* Alerts now include chat: mentions, direct messages, thread replies and reactions, next to ticket alerts. They can be filtered by kind.
* New alerts arrive live. With **Desktop notifications** on (Settings, Notifications), the browser shows a notification while Synk is in the background.
* **Pause notifications** (30 minutes to tomorrow morning) and **Focus mode** (pause plus a "Focusing" status) stop pop-ups. Alerts are still kept in the list.
* Each kind of alert can be turned off, including thread replies and reactions.
* **Keyword alerts** (Settings, Notifications): up to 10 words or phrases. A message containing one as a whole word, in a channel you are in, alerts you. Muted channels are skipped, and a message that already alerted you (a mention, `@channel`) does not alert twice. They follow the Mentions switch.
* **Quiet hours**: a daily window in the time zone on your profile, which may cross midnight. Alerts are kept in your list but nothing pops up.
* **Due date reminders** (Settings, Notifications): the assignee of an open ticket is reminded 14, 10 and 7 days before it is due, every day of the last week and once the day after, from 9:00 in their time zone. They follow quiet hours and pauses, and can be turned off.
* **Email me what I missed**: mentions, direct messages and due date reminders still unread 10 minutes later (`MISSED_EMAIL_MINUTES`) are emailed, several in one email, each only once. Nothing is sent while you are paused or in quiet hours, for channels you have left, or for alerts older than two days. On by default; it does nothing until email delivery is configured.

## People and profiles

* Profile: title, phone, location, time zone, pronouns and a profile photo (PNG, JPEG, GIF or WebP, up to 2 MB, checked by its content, not its name). Photos are only shown to people who share a workspace.
* Status: an emoji and text, presets (In a meeting, Working from home, On vacation and others), a time to clear it, and "Set yourself as away". The status shows in the profile menu and the directory.
* **People** in the sidebar: a directory with search and filters by title, location and online now. It shows each person's local time and a Message button.

## Search and navigation

* **Ctrl+K** (⌘K on a Mac) opens a quick switcher for pages, channels, direct messages and people. Enter on "Search everything" opens the full results.
* Message search understands `from:@name` (or `from:"Full Name"`), `in:#channel`, `before:YYYY-MM-DD`, `after:YYYY-MM-DD`, `has:link` and `has:file`. With any of these, only messages are searched.
* Message results link to the message itself.
* Workspace search also finds **files** by name, in channels you have joined, and **people** in the workspace by name, email or title. A person result opens the People directory filtered to them.

## Files

* Drag files onto the composer, or paste a screenshot, to upload them. The **+** menu still works.
* Files can be up to 25 MB, or whatever `MAX_UPLOAD_MB` sets (1 to 100).
* A PDF has a preview link that opens it in the browser's own PDF viewer in a new tab. The server previews it only if the file really starts with the PDF signature; anything else, including an HTML file renamed to `.pdf`, still downloads. Other files download as before.

## Security

**Two-factor sign-in** (Settings, Password and security) uses an authenticator app (TOTP, RFC 6238, 6 digits, 30 seconds).

* Turning it on needs a code from the app.
* You get 8 one-time recovery codes. They are stored hashed, and each works once.
* The secret is stored encrypted with a key derived from `NEXTAUTH_SECRET`.
* The sign-in page asks for the code only after the password is right.
* Turning it off needs both the password and a code.
* It applies to password sign-in; Google and code-host sign-in rely on that provider's own two-step verification.

## Workspaces

Sign-up asks "What will you use Synk for?" (optional).

**Workspace admin** (Settings, admins only) has:

* **Guests**: an admin can invite someone as a guest in one channel (Members, **Invite as**). Guests see and join only the channels they were added to, have no project access unless given it, and cannot browse or create channels or invite people.
* **Rename**: changes the workspace name.
* **Who can invite**: lets every member invite people, not only admins.
* **Usage**: members, active members, messages in the last 7 and 30 days, tickets created and completed, and messages per day for two weeks.
* **Export data**: a JSON file of members, public channels and their messages, and projects with their tickets. Private channels and direct messages are left out.
* **Message retention**: delete messages older than a number of days (1 to 3650). A **legal hold** pauses deletion until it is turned off. Deleted messages cannot be recovered.
* **Search all messages**: admins can search every message, private channels and direct messages included, for investigations. Each search is written to the audit log.
* **Audit log**: who removed members, sent or revoked invitations, changed workspace or channel settings, removed someone from a channel, created a project or changed its access, linked or unlinked a repository, added or removed an app, or downloaded the export. Admins only; the newest 200 are shown.

## Huddles

* A huddle in any channel or direct message is an audio call. In it you can **turn your camera on** or **share your screen** (the browser asks which screen or window). Sharing replaces your camera while it runs, and the camera comes back when you stop.
* Video shows as tiles above the huddle bar. Calls are peer to peer, so they work best for small groups of about 4.

## Clips and the app

* **Clips**: in a message, **+** then **Record an audio clip** or **Record a video clip**. Recording stops at two minutes, or when you press **Stop and attach**; the clip is sent like any file and plays inside the message. Audio and video attachments play in place.
* **Install Synk**: Synk has a web app manifest and a service worker, so Chrome and Edge offer **Install**, and iOS offers **Add to Home Screen**. It opens in its own window.
* **Offline**: a channel you have opened keeps its last loaded messages when the connection drops, and messages you send wait in an outbox and go out when you are back online (each once, even if the first try reached the server). Other pages show an offline notice. Signing out clears both.
* **Push notifications**: with VAPID keys set, Settings, Notifications, **Push notifications** sends mentions, direct messages and ticket alerts to that device even when Synk is closed. Paused alerts and quiet hours apply, and nothing pops up while a Synk tab is on screen.
* **Apps** lists the built-in integrations (incoming webhooks, GitHub, Bitbucket, Google Drive, Synk AI, email, the installable app), whether this server has them set up, and where to find each one.

## API, outgoing webhooks and workflows

Workspace admins manage these on the **Apps** page.

* **API tokens**: a script calls `GET /api/v1/channels` and `POST /api/v1/messages` with `Authorization: Bearer <token>`. Its posts are labelled with the token's name. A token is shown once and can be deleted.
* **Outgoing webhooks**: each new message in a public channel is sent as JSON to an https address. The body is signed (`X-Synk-Signature: sha256=<HMAC-SHA256 of the body>`), and private network addresses are refused.
* **Workflow rules**: when a message in a channel contains a word, post a message in another channel (`{author}` and `{text}` are filled in) or create a ticket on a board. Rules run as the admin who made them. Posts by apps and workflows never set off rules or outgoing webhooks, so rules cannot loop.

## Integrations and identity

Each is hidden until its settings are present (see [setup](setup.md)); the **Apps** page shows which are ready.

* **Single sign-on**: any OpenID Connect provider adds a **Continue with** button on the sign-in page. Only addresses the provider has verified are accepted, and an existing Synk account with the same address signs in.
* **SCIM**: in Workspace admin, **Turn on SCIM** makes a bearer token for the identity provider, which then adds, renames, deactivates and removes members at `/api/scim/v2/Users`. Changes are made, and audited, as the admin who made the token.
* **Email into a channel**: in channel settings, **Get address** gives the channel an address. Emails sent to it are posted there (subject, sender and text), labelled "via Email". A retried delivery posts once.
* **Dropbox and OneDrive**: **+** in a message, then **Share from Dropbox** or **Share from OneDrive**, puts links to the chosen files in the message.
* **Google Calendar for due dates**: Settings, Notifications, **Due dates in Google Calendar** (also offered once in a popup) adds a "Synk due dates" calendar with an all-day event per open ticket that has a due date. Turning it off deletes that calendar.
* **Google Calendar**: Settings, Status, **Connect Google Calendar**. While an event is on, the status reads "In a meeting" until it ends; a status you set yourself is never replaced.

## Languages and apps

* **Urdu**: Settings, Appearance, **Language**. Menus, navigation and settings switch to Urdu and the layout reads right to left. Messages are shown as written, and text not yet translated stays in English.
* **Desktop and phone apps**: `apps/desktop` (Tauri, Windows, macOS and Linux) and `apps/mobile` (Capacitor, Android and iOS) open your Synk server in their own window. See [apps/README.md](../apps/README.md). They are not published to app stores.

## Pages in channels

The **Pages** button in a channel's header opens a panel of project pages pinned to that conversation. Anyone in the channel who can open a page can pin it; each person only sees pages whose project they can open.

## Synk AI and chat

* `read_channel` lets Synk AI read up to 100 recent messages in a channel you have joined, so "what did I miss in #design today?" gets a short summary naming who said what. Direct messages are never read.
* Search results given to Synk AI carry a link to each message, page or ticket, so answers about chat history say where they came from.

## Code hosts in chat

A workspace admin can choose a channel for each linked repository (**Board**, **Repositories**, **Post updates to**). When the code host's signed webhook reports a pull request opened, merged or declined, Synk posts one line there, labelled with the code host's name. A repeated delivery posts once, edits to an open pull request post nothing, and a sync does not post old pull requests.

## Not included, and why

| Feature | Reason |
|---|---|
| Large calls | Huddles connect everyone directly (peer to peer), which suits small groups of about 4. Bigger calls, and people behind strict firewalls, need a media server (SFU) and TURN hosting. |
| Paid plans | Need a payment provider and pricing decisions. |
| SAML single sign-on | OpenID Connect covers the same identity providers; SAML needs a separate XML signing stack. |
| App store releases | The desktop and phone wrappers build locally; publishing needs store accounts and signing. |
