# Demo script (about 9 minutes)

Presented in the **Campus Eats (Demo)** workspace: a made-up student team building an app for ordering lunch ahead. Two weeks before launch, one bug is in the way.

## Before you start

1. Build or rebuild the workspace (see [Building the workspace](#building-the-workspace)), so the dates are fresh and earlier rehearsals are gone.
2. Sign in at [synkai.up.railway.app](https://synkai.up.railway.app) and switch to **Campus Eats (Demo)**.
3. Ask Synk AI one question to check it answers. The free Gemini tier has a small daily limit, so do not rehearse the AI part many times on the day.
4. Keep screenshots or a recording of the AI and payment parts, in case the network, the model or Stripe is down.
5. Check that **Settings**, **Workspace admin**, **Plan** shows **Free** with an **Upgrade to Pro** button. If a rehearsal left the workspace on Pro, cancel that subscription immediately in the Stripe dashboard (test mode, **Subscriptions**), or rebuild the workspace.

## The walkthrough

| Time | Show | Do | Say |
|---|---|---|---|
| 0:00 | The problem | **Overview** | "Teams keep chat, tickets, docs and timesheets in four tools, and the links between them get lost. Synk keeps them in one place, with one set of permissions." |
| 0:45 | Chat | **Home**, **#launch**. Point out the mention, the poll, the pinned decision and the **Pages** panel. Reply to Ayesha. | "Ayesha is asking me to train the cafeteria staff. The decision and the checklist sit next to the conversation." |
| 1:45 | Chat to ticket | Open **#support** and send: `Students report a bug: the order total is wrong`. Open **Board**. | "A workflow rule watches this channel. The word 'bug' just opened a ticket, and nobody filled in a form." |
| 2:45 | Issue tracking | On **Board**, open **EAT-6**. Show the comments and due date, then press **Start timer**. Open **Reports** for the burndown. | "This is our launch blocker. I can log time on it right here, and the sprint report builds itself." |
| 4:00 | Docs and time | **Docs**, **Project brief**: click a ticket key. Then **Time**. | "A ticket key is the same ticket everywhere: in chat, on the board and in a page." |
| 4:45 | Synk AI reads | Open **Synk AI**: `Summarise #launch from the last 3 days` | "It only reads channels I have joined, and it names who said what." |
| 5:30 | Synk AI changes something | `Move EAT-6 to Review`. Read the card aloud, then press **Confirm**. | "The AI never changes an existing ticket by itself. It shows the exact change and waits for me." |
| 6:30 | Permissions | **Settings**, **Workspace admin**, **Audit log**. | "Synk AI uses the same permission checks as I do. Twenty attempts to get around them are in our tests, and all are blocked." |
| 7:00 | Billing | Same page, **Plan**: point at the Synk AI messages used today, press **Upgrade to Pro**, pay on Stripe's page with `4242 4242 4242 4242`, any future date and any CVC. Back in Synk, wait a few seconds for **Pro**. | "Free workspaces get 50 Synk AI messages a day. Payment happens on Stripe's own page, so card numbers never reach our server, and the plan only changes when Stripe's signed message arrives. This is Stripe's test mode, so no real money moves." |
| 8:00 | Urdu | **Settings**, **Appearance**, **Language**, **اردو**. Switch back. | "Menus switch to Urdu and the whole layout reads right to left." |
| 8:25 | Close | Back to **#launch** | "One workspace, one record of the work, and an assistant that cannot do more than you can." |

## Questions to expect

- **How is this different from Slack and Jira together?** A ticket, a message and a page share one database and one permission check, so nothing has to be synchronised.
- **What stops the AI from leaking data?** It has no database access. Every tool call goes back through the app with the signed-in person's identity, and text inside tickets is treated as data, not instructions.
- **What happens if the AI is down?** Everything else keeps working; it runs as a separate service.
- **How did you test it?** Unit, integration and browser tests on every pull request; the numbers are in [testing.md](testing.md).
- **Why test mode for payments?** Stripe does not accept businesses registered in Pakistan yet. The integration is complete; going live means swapping the three test keys for live ones.
- **What if Stripe's message arrives twice or late?** Every message is checked against Stripe's signature, then the subscription is read back from Stripe, so the plan always matches Stripe's current state.
- **How far does it scale?** One server today. Live chat rooms and rate limits are kept in memory; [setup.md](setup.md#single-instance-limits) lists what more servers would need.

## Building the workspace

`scripts/demo-workspace.mts` adds the workspace to an account that already exists. The teammates are fictional and have no password, so nobody can sign in as them.

```powershell
$env:DEMO_OWNER_EMAIL = "you@example.com"; npm run demo:workspace
```

It runs against `DATABASE_URL`. If the workspace is already there, the script stops. Set `DEMO_RESET` to `1` to delete it, **including anything added to it since**, and build it again.
