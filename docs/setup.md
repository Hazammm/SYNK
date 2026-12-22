# Setup, configuration and deployment

This guide covers everything needed to run, configure, test and deploy Synk. For an overview of the project, see the [README](../README.md).

## Prerequisites

- **Node.js 22.12 or later** and npm. CI tests on Node 22.
- **PostgreSQL.** The included `compose.yaml` runs PostgreSQL 16 in Docker. You can use your own server instead.
- **Docker.** Needed for the Compose database and for the optional AI agent.

## Local setup

```bash
npm ci
cp .env.example .env            # PowerShell: Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# Paste the output into NEXTAUTH_SECRET in .env.
docker compose up -d --wait postgres
npm run db:generate
npm run db:migrate
npm run dev
```

Open http://localhost:3000 and choose **New to Synk? Create a workspace**. The person who creates a workspace becomes its admin. Admins manage invitations and members under **Settings > Members**. Sending invitations requires email delivery to be configured (see [Email delivery](#email-delivery-mailtrap)).

Development mode needs only `DATABASE_URL`, `NEXTAUTH_URL` and a `NEXTAUTH_SECRET` of at least 32 characters. The server refuses to start without them.

Two addresses must be set carefully, especially on Windows:

- **Use `127.0.0.1` in `DATABASE_URL`, not `localhost`.** The Compose database listens on IPv4 only (`127.0.0.1:5432`). On Windows, `localhost` may try IPv6 first, and the delay can make Prisma transactions time out when they start. The value in `.env.example` already uses `127.0.0.1`.
- **Port 5432 already taken?** Start the database on another port with `POSTGRES_PORT`, for example `POSTGRES_PORT=5434 docker compose up -d postgres` (PowerShell: `$env:POSTGRES_PORT=5434` first), and use that port in `DATABASE_URL`.
- **`NEXTAUTH_URL` must match the browser origin exactly, including the port.** It stays `http://localhost:3000`, separate from the database address. Browser writes (except Google invite acceptance, which relies on a SameSite=Lax profile cookie) and the Socket.IO server compare the `Origin` header against it. Do not switch between `localhost` and `127.0.0.1` in the browser.

The Compose database password (`synk_local_only`) is for local development only. If you use your own PostgreSQL, set its connection string in `DATABASE_URL`.

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

`.env.example` includes every variable below except `HOSTNAME_BIND` and `SEED_DEMO_PASSWORD`, which you add yourself when you need them. `TRUSTED_PROXY_IPS` and the AI variables (`AI_SERVICE_URL`, `AI_SERVICE_SECRET`, `LLM_MODEL`, `GOOGLE_API_KEY`) are present but commented out; uncomment them to use them.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. The default matches Compose. |
| `NEXTAUTH_URL` | Yes | The exact origin in the browser. Used for same-origin checks, the socket origin and links in emails. |
| `NEXTAUTH_SECRET` | Yes | Secret for signing and encrypting sessions, and for signing agent tokens. At least 32 characters. |
| `PORT` | No | HTTP port. Default `3000`. |
| `HOSTNAME_BIND` | No | Address to listen on. Default `0.0.0.0`. Read by `server.ts`. |
| `MAX_UPLOAD_MB` | No | Largest file a person can upload, 1 to 100 MB. Defaults to 25. |
| `MISSED_EMAIL_MINUTES` | No | How long a mention, direct message or due date reminder stays unread before it is emailed (a reminder only on the day it was sent). Defaults to 10. Needs email delivery. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | Turn on web push (Settings, Notifications, **Push notifications**). Generate them with `npx web-push generate-vapid-keys`. `VAPID_SUBJECT` is a `mailto:` contact for the push services. Hidden when unset. |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | No | Single sign-on with an OpenID Connect provider (Okta, Microsoft Entra ID, Auth0, Keycloak). Register `<NEXTAUTH_URL>/api/auth/callback/oidc` as its callback. `OIDC_NAME` labels the sign-in button. |
| `DROPBOX_APP_KEY`, `ONEDRIVE_CLIENT_ID` | No | Show **Share from Dropbox** and **Share from OneDrive** in the composer. Both are public app identifiers. |
| `INBOUND_EMAIL_DOMAIN` with `MAILGUN_WEBHOOK_SIGNING_KEY` or `POSTMARK_INBOUND_SECRET` | No | Email into a channel. Route the domain's mail to `/api/inbound/email/mailgun` (signed) or to `https://synk:<secret>@<host>/api/inbound/email/postmark`. |
| `TEST_DATABASE_URL` | For integration and e2e tests | A disposable, migrated test database. The tests refuse to run without it. |
| `MAILTRAP_API_TOKEN` | Production (or the SMTP set) | Mailtrap Email Sending API token. Takes precedence over SMTP. |
| `MAIL_FROM` | With either email mode | Sender address, verified in Mailtrap. |
| `MAILTRAP_HOST`, `MAILTRAP_PORT`, `MAILTRAP_USER`, `MAILTRAP_PASS` | Instead of the API token | Mailtrap SMTP delivery. All four are required, with `MAIL_FROM`. There is no default port: `MAILTRAP_PORT` must be set (`.env.example` uses `2525`). Port `465` uses TLS. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No; set both or neither | Google sign-in, and Google Calendar for due dates (hidden without them). |
| `GITHUB_ID`, `GITHUB_SECRET` | No | GitHub sign-in, and linking GitHub repositories to projects. |
| `BITBUCKET_ID`, `BITBUCKET_SECRET` | No | Bitbucket sign-in, and linking Bitbucket repositories to projects. |
| `TRUSTED_PROXY_IPS` | Behind a reverse proxy | Comma-separated exact addresses of your proxies, so rate limits apply to each client rather than to the proxy. |
| `AI_SERVICE_URL` | For the AI agent | Where Next.js reaches the agent, for example `http://127.0.0.1:8000`. |
| `AI_SERVICE_SECRET` | For the AI agent | Bearer secret shared by both services. At least 32 characters. |
| `GOOGLE_API_KEY` | For the AI agent | Google AI Studio key for the default Gemini model. |
| `LLM_MODEL` | No | Model as `<provider>:<model>`, or several separated by commas, tried in order. Defaults to a list of free Gemini models, best first. |
| `SEED_DEMO_PASSWORD` | Only for `npm run db:seed` | Password for the demo accounts. |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | No | Turn on the Free and Pro plans, paid through Stripe. See [Billing with Stripe](#billing-with-stripe-optional). |

## Email delivery (Mailtrap)

Synk sends invitations, welcome emails and password-reset links through Mailtrap. Two modes are supported:

- **API (preferred):** set `MAILTRAP_API_TOKEN` and `MAIL_FROM`. Use a Mailtrap Email Sending API token and a sender address or domain verified in Mailtrap. If both API and SMTP settings are present, the API is used.
- **SMTP:** set `MAILTRAP_HOST`, `MAILTRAP_PORT`, `MAILTRAP_USER`, `MAILTRAP_PASS` and `MAIL_FROM`. All five are required; `MAILTRAP_PORT` must be a whole number from 1 to 65535.

How each environment behaves:

- **Production:** `npm start` refuses to run without one complete email configuration.
- **Development, password reset:** if email is not configured, the reset link is printed to the server console instead of being sent.
- **Invitations:** sending one always needs email configured, even in development. Without it the request fails with `503`.
- **Welcome emails:** if one cannot be delivered, the account is still created and the failure is reported after signup.

A Mailtrap Email Testing inbox captures messages for inspection but does not deliver them to real mailboxes.

## Sign-in providers

Email and password sign-in always works. Each OAuth button appears on `/login` only after both values of its pair are set. Restart the server after changing them.

The GitHub and Bitbucket apps also power repository linking, described under [GitHub and Bitbucket](#github-and-bitbucket).

### Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create or select a project and configure the OAuth consent screen. If the app is in testing mode, add your Google account as a test user.
2. Create an OAuth client ID of type **Web application**.
3. Add `http://localhost:3000` as an authorized JavaScript origin, and `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI.
4. Put the values into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Setting only one of the two is a configuration error.

To offer **Due dates in Google Calendar** (Settings, Notifications), also enable the Google Calendar API for the same Google Cloud project, and add the scope `https://www.googleapis.com/auth/calendar.app.created` under Google Auth Platform, Data access. It lets Synk manage only calendars it created itself ("Synk due dates"), so it cannot see anyone's other events. Without Google sign-in the feature is hidden.

Unverified Google emails are rejected. An existing account with the same verified email signs in and is linked to Google. A new Google user can create a workspace, or accept a pending invitation sent to their Google email. For production, add the production origin and callback URL to the OAuth client.

### GitHub and Bitbucket

| Provider | Where to create the app | Callback URL (local) | Variables |
|---|---|---|---|
| GitHub | GitHub OAuth app | `http://localhost:3000/api/auth/callback/github` | `GITHUB_ID`, `GITHUB_SECRET` |
| Bitbucket | Bitbucket OAuth consumer with the `account` and `email` scopes (plus `repository` and `pullrequest` for linking) | `http://localhost:3000/api/auth/callback/bitbucket` | `BITBUCKET_ID`, `BITBUCKET_SECRET` |

In production, replace `http://localhost:3000` with your `NEXTAUTH_URL`. Bitbucket sign-in requires a confirmed primary email on the account. A new user who signs in with GitHub or Bitbucket is taken to the workspace setup form.

The same two apps let workspace admins link repositories, so pull requests appear on tickets. For that, the Bitbucket consumer also needs the **Repositories: Read** and **Pull requests: Read** permissions. See [code-hosts.md](code-hosts.md).

## AI agent service (optional)

The agent is a separate Python LangGraph service that runs in Docker. Create a key in [Google AI Studio](https://aistudio.google.com/apikey), then add to `.env`:

```bash
AI_SERVICE_URL="http://127.0.0.1:8000"
AI_SERVICE_SECRET=""   # at least 32 characters; generate it like NEXTAUTH_SECRET
GOOGLE_API_KEY=""
```

```bash
npm run agent:up       # build and start the agent container
npm run agent:test     # agent tests with a scripted model; no API key needed
npm run agent:eval     # 30-prompt accuracy evaluation against the real model
```

Before the first evaluation, create its output folder: `mkdir -p agent/evals/results` (PowerShell: `New-Item -ItemType Directory -Force agent/evals/results`). The evaluation needs both `GOOGLE_API_KEY` and `AI_SERVICE_SECRET`, and writes `report.md` and `results.json` there.

The agent listens on `127.0.0.1:8000`. It receives only `AI_SERVICE_SECRET`, `GOOGLE_API_KEY`, `LLM_MODEL`, `NEXTJS_API_URL` and `AGENT_DATA_DIR`. It never receives the database URL or `NEXTAUTH_SECRET`. `NEXTJS_API_URL` defaults to `http://host.docker.internal:3000`, because the Next.js server runs on the host. Model memory is stored in the `synk_agent` Docker volume.

Without these settings, the rest of Synk works normally and the panel says the assistant is not set up. Free Gemini tiers cap daily requests, which can stop a full evaluation run. See [ai-agent.md](ai-agent.md) and [ai-agent-eval.md](ai-agent-eval.md).

## Billing with Stripe (optional)

With Stripe set up, each workspace is on the **Free** plan (50 Synk AI messages in any 24 hours) or **Pro** (no limit). An admin upgrades under **Settings**, **Workspace admin**, **Plan**: Synk opens a Stripe Checkout page, and Stripe tells Synk about the payment through a signed webhook. Card changes, invoices and cancelling happen in Stripe's billing portal. Without these settings there are no plans and nothing is limited.

1. In the [Stripe dashboard](https://dashboard.stripe.com), work in **test mode** or a **sandbox**, where no real money moves.
2. **Product catalog**: add a product called Synk Pro with a recurring monthly price. Copy the price ID (`price_...`) into `STRIPE_PRICE_ID`.
3. **Developers**, **API keys**: copy the secret key (`sk_test_...`) into `STRIPE_SECRET_KEY`.
4. **Developers**, **Webhooks**: add the endpoint `<NEXTAUTH_URL>/api/billing/webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Copy its signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.
5. **Settings**, **Billing**, **Customer portal**: save the settings once, so the portal can open.

In test mode, pay with card `4242 4242 4242 4242`, any future date and any CVC. Stripe's [test cards](https://docs.stripe.com/testing) also cover declines and failed renewals. Every webhook call is checked against its signature, and the subscription is then read back from Stripe, so repeated or out-of-order events still end in the right plan. A failed renewal keeps Pro while Stripe retries the card (`past_due`); the workspace goes back to Free when Stripe gives up or the subscription ends.

## Demo seed data (optional)

Set `SEED_DEMO_PASSWORD` in `.env`. It must be at least 10 characters and at most 72 UTF-8 bytes. Then run:

```bash
npm run db:seed
```

The seed creates:

- **Accounts:** `admin@synk.test`, `member@synk.test` and `outsider@synk.test`, all using that password.
- **Workspace "Synk Demo"** for the admin and member. It has a `general` channel with a welcome message and a project `FYP` (key `SYN`) that both can edit.
- **Tickets and a sprint:** ticket `SYN-101`, plus an active `Sprint 4` with finished and open tickets so reports and the overview have data.
- **Docs and time:** three docs pages and four time entries.
- **A separate workspace** for the outsider account.

Seeding is opt-in and can be run again safely: existing data is skipped and existing passwords are kept. It refuses to run when `NODE_ENV=production`.

## Testing

```bash
npm run lint
npm run typecheck
npm test               # unit tests
npm run build
```

### Integration and end-to-end tests

Both suites need a **disposable, migrated PostgreSQL database**. They create their own records in it. Never point them at a production database. Compose creates only the `synk` database, so create the test database once:

```bash
docker compose exec postgres createdb -U synk synk_test
```

Point both variables at the test database, migrate it, and run the suites:

```bash
export DATABASE_URL='postgresql://synk:synk_local_only@127.0.0.1:5432/synk_test'
export TEST_DATABASE_URL="$DATABASE_URL"
npm run db:migrate
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

PowerShell:

```powershell
$env:DATABASE_URL = 'postgresql://synk:synk_local_only@127.0.0.1:5432/synk_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
```

Keep `DATABASE_URL` pointed at the test database too. The tests use `TEST_DATABASE_URL`, but the app server that Playwright starts uses `DATABASE_URL`. By default, Playwright starts the development server, unless a local server is already running. Stop any running `npm run dev` first: Playwright reuses a server already listening on port 3000, and that server keeps whatever `DATABASE_URL` it was started with.

### Production-mode browser tests

To test the production build, as CI does:

```bash
npm run build
E2E_SERVER_COMMAND="npm start" npm run test:e2e
# PowerShell: $env:E2E_SERVER_COMMAND = "npm start"; npm run test:e2e
```

`npm start` refuses to run without email settings. Placeholder Mailtrap SMTP values are enough, because the browser tests do not need emails to be delivered.

### Coverage, load test and walkthrough

`npm run test:coverage` runs the unit and integration tests with coverage, as CI does, and fails below 80% of server-code lines. `npm run test:load` measures API response times and `npm run test:walkthrough` times the sign-up-to-first-AI-ticket flow; both need a running server. See [testing.md](testing.md) for what they measure and the latest results.

### CI parity

The `Chat foundation` workflow ([`.github/workflows/chat-ci.yml`](../.github/workflows/chat-ci.yml)) has two jobs:

- **agent:** builds the agent image and runs pytest inside it, with no API key.
- **verify:** uses Node 22 with a `postgres:16-alpine` service. It runs `npm ci`, `db:generate`, `db:migrate`, lint, typecheck, unit and integration tests together with coverage (`test:coverage`), and `build`. Then it runs Playwright on Chromium against `npm start`, with placeholder Mailtrap SMTP values.

## Production runtime

```bash
npm ci
npm run db:migrate
npm run build          # also runs prisma generate
npm start
```

- **Use the custom Node server, not `next start`.** `npm start` runs `server.ts`, which hosts Next.js and Socket.IO in one process and shares the permission layer between them.
- **Hosting.** Use a persistent Node host with PostgreSQL and HTTPS. The reverse proxy must forward WebSocket upgrades. A serverless-only deployment cannot run the custom socket server.
- **Proxies.** Set `TRUSTED_PROXY_IPS` to the exact addresses of your reverse proxies, so rate limits apply to each client. Each proxy must append to `X-Forwarded-For`. The header is ignored on connections from any other address. On a platform whose proxy has no fixed address, set `CLIENT_IP_HEADER` to the header it writes the client address into instead: `x-real-ip` on Railway, `cf-connecting-ip` on Cloudflare, `fly-client-ip` on Fly.io. Only do this when every request reaches the app through that proxy, since it overwrites the header; values that are not a single IP address are ignored.
- **Required settings.** The server refuses to start without `DATABASE_URL`, `NEXTAUTH_URL`, a `NEXTAUTH_SECRET` of at least 32 characters, and email settings. Keep all secrets in environment variables.
- **Security headers.** The app sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and `Strict-Transport-Security` (one year) on every response, and a Content-Security-Policy on pages (`next.config.ts`). The policy allows only Synk's own scripts and connections plus the Dropbox and OneDrive pickers, images from any https address (link previews, profile pictures), and no framing, plugins or `eval`; scripts still need `'unsafe-inline'` for Next.js's inline bootstrap. API responses set their own stricter policies, such as the PDF preview. `tests/e2e/security-headers.spec.mts` fails if any main screen triggers a policy violation.

### Deploying to Railway

The live site, [synkai.up.railway.app](https://synkai.up.railway.app), runs on [Railway](https://railway.com) as three services in one project:

| Service | Source | Settings |
|---|---|---|
| **Postgres** | Railway's PostgreSQL template | Nothing to set |
| **web** | This repository, `main` branch | Build `npm run build`; pre-deploy `npx prisma migrate deploy`; start `npm start`; health check `/api/health`; a volume at `/app/.uploads` for files; public domain on port 3000 |
| **agent** | This repository, root directory `/agent` | Start `uvicorn synk_agent.api:create_app --factory --host 0.0.0.0 --port 8000`; health check `/health`; a volume at `/data`; no public domain |

Variables on **web**:

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `NEXTAUTH_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` (follows the domain if it is renamed) |
| `NEXTAUTH_SECRET` | A random value of 48 or more characters, set in the dashboard |
| `PORT`, `HOSTNAME_BIND` | `3000` and `::` |
| `CLIENT_IP_HEADER` | `x-real-ip`, so rate limits apply to each visitor rather than to Railway's proxy |
| `AI_SERVICE_URL` | `http://${{agent.RAILWAY_PRIVATE_DOMAIN}}:8000` |
| `AI_SERVICE_SECRET` | `${{agent.AI_SERVICE_SECRET}}` |
| `MAILTRAP_*`, `MAIL_FROM` | Your Mailtrap settings, set in the dashboard |
| `GOOGLE_*`, `GITHUB_*`, `BITBUCKET_*` | Optional sign-in apps, see below |

Variables on **agent**: `AI_SERVICE_SECRET` (random, 48 or more characters), `GOOGLE_API_KEY`, `LLM_MODEL`, `NEXTJS_API_URL=http://${{web.RAILWAY_PRIVATE_DOMAIN}}:${{web.PORT}}`, `AGENT_DATA_DIR=/data`, `PORT=8000` (Railway's health check uses it), and `RAILWAY_RUN_UID=0` so the agent can write to its volume.

Once the [Railway GitHub App](https://github.com/apps/railway-app) has access to the repository, every push to `main` redeploys both services. Without it, Railway can build the public repository but is not told about pushes, so each deploy has to be started in the dashboard. Migrations run before the new version takes traffic. Secrets are entered in the Railway dashboard, never committed.

**Monitoring.** `/api/health` answers `{"status":"ok"}` only when the server can reach the database (503 otherwise); Railway uses it to decide when a new version can take traffic. The **Uptime** GitHub Actions workflow calls it and loads the sign-in page, retrying three times; a failed run emails the repository owner. It is scheduled every 15 minutes, but GitHub runs scheduled workflows on a best-effort basis and has left gaps of 5 to 14 hours, so use an outside uptime service for prompt alerts. Turn on email alerts for crashed and failed deployments in Railway under **Account** → **Notifications**.

The database is backed up every night by a fourth service, **db-backup**, which saves a compressed copy to the `synk-backups` bucket and keeps 14. How it works and how to restore a backup: [ops/db-backup/README.md](../ops/db-backup/README.md).

For sign-in on the live site, register these callback URLs. GitHub and Bitbucket allow one callback per app, so use separate apps for local development and production.

| Provider | Callback URL |
|---|---|
| Google | `https://synkai.up.railway.app/api/auth/callback/google`, with `https://synkai.up.railway.app` as a JavaScript origin |
| GitHub | `https://synkai.up.railway.app/api/auth/callback/github` |
| Bitbucket | `https://synkai.up.railway.app/api/auth/callback/bitbucket` |

To let anyone sign in with Google, publish the OAuth consent screen ("In production") with the homepage `https://synkai.up.railway.app`, the [privacy policy](https://synkai.up.railway.app/privacy) and the [terms](https://synkai.up.railway.app/terms). Plain sign-in needs no Google review; Google Drive and Calendar access (including the due date calendar) show an "unverified app" notice until Google verifies the app.

### Single-instance limits

This version supports one Node instance. Rate limits, Socket.IO rooms, live session revocation, the agent's one-turn-at-a-time lock and who has a Synk tab open (used for timers left running) are all held in process memory. Running more than one instance would need:

- a Socket.IO adapter;
- a shared rate-limit store;
- session revocation that reaches every instance.

Saved messages are authoritative, and live delivery is at-least-once, not exactly-once. If the process fails after a message is saved but before it is published, clients get the message when they reload history after reconnecting.

### Sessions

- **Lifetime.** NextAuth JWT cookies are backed by `LoginSession` rows. Each session lasts 7 days from sign-in, and cookies use the secure flag when `NEXTAUTH_URL` is HTTPS.
- **Revocation.** Signing out, "sign out of other sessions", changing the password and resetting the password all delete the matching rows and disconnect the matching live sockets. Removing a member from a workspace, or a member leaving, removes their live channel subscriptions.
- **Maintenance.** Expired `LoginSession` rows are not cleaned up automatically. Remove them periodically.

Account deletion is not implemented.

## Password reset policy

- **Forgot password?** on the login page requests a single-use link that expires after 15 minutes. Only a SHA-256 hash of the token is stored.
- Each account receives at most one reset email every 5 minutes. Earlier links keep working until they expire or a reset succeeds.
- The response is the same whether or not the email exists. The account is processed after the response is sent.
- Accounts that only use OAuth sign-in do not receive reset links.
- A successful reset changes the password, invalidates every reset link and signs the user out everywhere, including live chat sockets.
- Requests are rate-limited per IP: 5 forgot-password requests and 10 reset attempts per 15 minutes.
- Passwords must be at least 10 characters and at most 72 UTF-8 bytes.
