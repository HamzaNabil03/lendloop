# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date range, approve or decline requests, and mark loans as returned. n8n sends the notifications and the overdue reminders.

| Layer | Choice |
|---|---|
| UI | Next.js 16 (App Router), React 19, TypeScript |
| Auth | Clerk |
| Data and backend logic | Convex (queries, mutations, HTTP actions, scheduler) |
| Automation | n8n (self-hosted with Docker, or n8n Cloud) |

## Contents

- [How it fits together](#how-it-fits-together)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Roles and rules](#roles-and-rules)
- [Automation with n8n](#automation-with-n8n)
- [Security and data-minimization decisions](#security-and-data-minimization-decisions)
- [Tests](#tests)
- [What I would change for production](#what-i-would-change-for-production)
- [Project layout](#project-layout)

## How it fits together

```mermaid
flowchart LR
  B[Browser<br/>Next.js + Clerk] -- "JWT on every call" --> C[(Convex<br/>functions + data)]
  C -- "signed webhook<br/>loan event" --> N[n8n]
  N -- "signed GET<br/>overdue loans" --> C
  N -- "signed POST<br/>delivery status" --> C
  N --> M[Email<br/>Mailpit locally]
```

1. The browser talks to Convex directly. Clerk issues a JWT, Convex validates it, and every function looks up the caller and checks what they may do.
2. When a loan changes state, the mutation writes an **outbox** row in the same transaction and schedules a delivery. The delivery sends a signed webhook to n8n and retries with backoff if n8n is unreachable.
3. n8n verifies the signature, emails the one person who needs to know, and reports the outcome back to Convex over a signed HTTP endpoint.
4. Once a day n8n asks Convex for overdue loans, emails each borrower, and writes each result back. The app shows this on the loan ("Reminder sent by email 2 days ago").

## Local setup

Prerequisites: Node.js 20.9 or newer, Docker, a free Clerk account and a free Convex account.

### 1. Install

```bash
npm ci
cp .env.example .env.local
```

### 2. Convex

```bash
npx convex dev
```

The first run asks you to log in and create a project, writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` to `.env.local`, regenerates `convex/_generated`, and keeps syncing functions. Leave it running.

### 3. Clerk

1. Create an application in the Clerk dashboard and copy the publishable key and secret key into `.env.local`.
2. Connect Clerk to Convex as described in the [Convex + Clerk guide](https://docs.convex.dev/auth/clerk): activate the Convex integration in Clerk and copy the **Frontend API URL**.
3. Give that URL to Convex. `convex/auth.config.ts` reads it:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
```

The token must carry the `name`, `email` and `email_verified` claims (the Convex integration includes them). The app stores them so that notifications can be addressed. Only an account with a verified address can be made an admin.

### 4. Shared secrets for n8n

Two secrets, one per direction, so that leaking one does not let an attacker forge traffic the other way:

```bash
npx convex env set CONVEX_TO_N8N_SECRET "$(openssl rand -hex 32)"
npx convex env set N8N_TO_CONVEX_SECRET "$(openssl rand -hex 32)"
npx convex env list   # copy both values for step 5
```

### 5. n8n and the mail catcher

```bash
cd n8n
cp .env.example .env                                  # set N8N_ENCRYPTION_KEY (openssl rand -hex 32)
cp credentials.example.json import/credentials.json   # paste the two secrets from step 4
docker compose up -d

docker compose exec n8n n8n import:credentials --input=/import/credentials.json
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=LendLoopErrors001
docker compose exec n8n n8n publish:workflow --id=LendLoopNotify001
docker compose exec n8n n8n publish:workflow --id=LendLoopRemind001
docker compose restart n8n

rm import/credentials.json    # the secrets now live encrypted inside n8n
```

Then open n8n at <http://localhost:5678>, create the owner account, and in **both** `LendLoop - Request notification` and `LendLoop - Overdue reminders` open the `Config` node and replace `https://YOUR-DEPLOYMENT.convex.site` with your deployment's HTTP Actions URL (shown in the Convex dashboard under Settings; it ends in `.convex.site`, not `.convex.cloud`). Publish the two workflows again.

Sent emails appear in Mailpit at <http://localhost:8025>.

If you import the workflow files through the n8n UI instead of the CLI, n8n assigns new IDs: select the three credentials on the nodes that need them and set `LendLoop - Error handler` as the error workflow in each workflow's settings.

### 6. Let Convex reach n8n

Convex runs in the cloud and cannot call `localhost`. Expose n8n through a tunnel, or use n8n Cloud:

```bash
cloudflared tunnel --url http://localhost:5678
# put the https URL into n8n/.env as WEBHOOK_URL, then: docker compose up -d
npx convex env set N8N_WEBHOOK_URL https://<tunnel-host>/webhook/lendloop-loan-event
```

Without `N8N_WEBHOOK_URL` the app still works; deliveries are marked `skipped` in the outbox.

### 7. Run

```bash
npm run dev
```

No Clerk account yet? `npx clerk@latest init --accountless` creates a temporary development app and writes its keys to `.env.local`. It also adds `/sign-in` and `/sign-up` pages that LendLoop does not need, because it signs people in through a dialog; delete them and the four `NEXT_PUBLIC_CLERK_SIGN_*` lines. The app still needs the Convex setup above.

To choose the host yourself, pass a name (`next start -H localhost`), not `127.0.0.1`: with the IP address Next.js forwards requests to itself and answers 500.

Open <http://localhost:3000>, sign in, and list a tool. Use a second account (or a private window) to request it.

### 8. Make yourself an admin

Roles are stored in Convex and can only be changed by someone with deploy access. Sign in once, then:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

For local testing you can create an admin instead of promoting yourself:

```bash
npm run seed:admin
```

It creates a test account in Clerk, gives it the admin role, and writes its email and password to `.env.admin`, which git ignores. Run it after steps 2 and 3. It refuses production keys. If Clerk asks for a code at sign-in, use `424242`, its fixed code for `+clerk_test` addresses.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT` | `.env.local` | Written by `npx convex dev` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk, browser side |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk, server side (route protection) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Issuer Convex accepts tokens from |
| `N8N_WEBHOOK_URL` | Convex env | Production URL of the notification webhook |
| `CONVEX_TO_N8N_SECRET` | Convex env + n8n credential | Signs webhooks Convex sends |
| `N8N_TO_CONVEX_SECRET` | Convex env + n8n credential | Verifies requests n8n sends |
| `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `GENERIC_TIMEZONE` | `n8n/.env` | n8n itself |

No secret is committed. `.env*` files, `n8n/.env` and `n8n/import/credentials.json` are git-ignored, and the exported workflows reference credentials by ID and name only.

## Roles and rules

Every rule below is enforced inside the Convex function. The UI hides what a user cannot do, but hiding is a convenience, not the control.

| Action | user | admin | Enforced in |
|---|---|---|---|
| See the public list (name and category of available tools) | signed out too | yes | `tools.listPublic` |
| See all tools with availability | yes | yes | `tools.list` |
| Create a listing | yes | yes | `tools.create` |
| Edit a listing | own only | own only | `tools.update` |
| Delete a listing | own only | **any** | `tools.remove` |
| Request to borrow | not own tools | not own tools | `loans.request` |
| Approve or decline a request | own tools only | own tools only | `loans.decide` |
| Cancel a pending request | own requests only | own requests only | `loans.cancel` |
| Mark a loan returned | own tools only | own tools only | `loans.markReturned` |
| View all loans | no | **yes** | `loans.listAll` |
| Mark a lender as Trusted Lender | no | **yes** | `admin.setTrustedLender` |
| See failed notifications and send them again | no | **yes** | `admin.redeliverNotification` |
| Change a role | no | no (CLI only) | `users.setRole` (internal) |

How it works:

- `convex/lib/auth.ts` has two entry points, `requireUser` and `requireAdmin`. Every public function except `tools.listPublic` and `users.store` starts with one of them.
- The role is a column in the `users` table. It is never read from the client, from a function argument, or from token claims a user could influence. New users always start as `user`.
- Ownership checks compare the document's `ownerId` or `borrowerId` with the caller's ID, loaded from the database inside the same transaction as the write.
- Admin powers are the three the brief names, plus sending a failed notification again. An admin cannot edit someone's listing or approve a loan on someone's behalf.
- Booking rules are re-checked at approval time inside the transaction, so two overlapping requests cannot both be approved.
- A tool that is overdue stays booked until it is marked returned. A request whose dates have passed can only be declined.
- One person can send 20 requests in 24 hours and list 100 tools.

## Automation with n8n

Exported workflows are in `n8n/workflows/`.

### 1. Request notification (`request-notification.json`)

Trigger: Convex calls the webhook when a request is created, approved, declined or cancelled, and when a loan is returned.

`Webhook → HMAC of raw body → signature valid and fresh? → known event? → respond 200 → skip already-handled events → compose message → send email → sign and write status back to Convex`

- An unsigned, wrongly signed, modified or stale request gets `401` and nothing else happens. A signed event that is unknown or incomplete gets `400`.
- Owners hear about new and cancelled requests; borrowers hear about decisions and returns.
- The email node retries 3 times. If it still fails, the workflow writes `failed` back to Convex (so the loan shows it), then fails the execution, which triggers the error workflow.

### 2. Overdue reminders (`overdue-reminders.json`)

Trigger: every day at 09:00 (`GENERIC_TIMEZONE`).

`Schedule → sign request → GET /n8n/overdue-loans → split → for each loan: send email → sign and POST /n8n/reminder-status`

- Loans are processed one at a time so the retry setting applies to each reminder.
- A reminder that fails is written back as `failed`. Convex keeps returning that loan until a reminder succeeds, so the next run (or a manual re-run) picks it up.
- After all loans are processed, the execution fails if any reminder failed, which triggers the error workflow.

### 3. Error handler (`error-handler.json`)

Both workflows name it as their error workflow. It emails the operator the workflow name, the failing node, the error message and a link to the execution. It includes no loan or user data.

### Signing, in both directions

| Direction | Signed string | Header | Replay protection |
|---|---|---|---|
| Convex → n8n | the raw request body | `X-LendLoop-Signature: sha256=<hex>` | `sentAt` inside the signed body must be within 5 minutes; `deliveryId` is de-duplicated across executions (automatic retries share it, "Send again" gets a new one) |
| n8n → Convex | `timestamp.METHOD.path.body` | `X-LendLoop-Timestamp`, `X-LendLoop-Signature: sha256=<hex>` | timestamp within 5 minutes; method and path are part of the signature; writes are idempotent |

Both use HMAC-SHA256. Convex verifies with `crypto.subtle.verify`, which compares in constant time. In n8n the secrets are stored as `Crypto` credentials (encrypted with `N8N_ENCRYPTION_KEY`), so they appear neither in the workflow JSON nor in environment variables that workflows can read.

### Idempotency

| Write | Key | Effect of a repeat |
|---|---|---|
| Outbox row | `loanId:event` | not inserted twice; each transition is sent once |
| Notification status | the same `eventId` | `recorded: false`, no second row |
| Reminder status | `loanId:overdue:YYYY-MM-DD` | `recorded: false`, no second row; a later `sent` replaces an earlier `failed` |

Convex mutations are serializable transactions, so "look up the key, then insert" cannot race. A reminder key is accepted only for the loan it names and for today or yesterday, and a notification status only for an `eventId` the app really emitted.

### Failures are visible

| Where it fails | What happens |
|---|---|
| n8n unreachable or returns an error | Convex retries after 1, 5, 15 and 60 minutes. After the fifth attempt the outbox row is `failed`, the loan shows "Notification failed" and an admin can send it again. `400`, `413` and `422` are not retried. |
| A delivery attempt crashes | A sweep every 5 minutes counts it as failed and retries it. |
| n8n accepts an event, then goes down | After 30 minutes without a report the event is `failed`. |
| Email cannot be sent | 3 tries in n8n, then `failed` is written to Convex, the execution is marked failed and the operator is emailed. |
| Convex unreachable from n8n | The HTTP node retries 3 times, then the execution fails and the operator is emailed. |
| `N8N_TO_CONVEX_SECRET` missing | The endpoints answer `401` to everything (fail closed). |

## Security and data-minimization decisions

**Access control**
- Authorization lives in Convex functions. `proxy.ts` only keeps signed-out visitors off `/dashboard` and `/admin`.
- Functions n8n uses are `internal`; the only way to reach them is `convex/http.ts`, after the signature check.
- Role changes are an internal mutation, callable only from the Convex CLI or dashboard.
- Authentication failures on the n8n endpoints all return the same `401` body.

**Input handling**
- Every argument has a Convex validator. Categories and conditions are closed lists shared by the schema and the UI.
- Text lengths, date format, real calendar dates, date order, past dates and a 30-day maximum are checked on the server.
- HTTP bodies are capped at 10 kB and parsed defensively; free-text fields from n8n are truncated.
- React escapes all output. No `dangerouslySetInnerHTML`.

**Data minimization**
- The public query returns `name` and `category` only. No IDs, owners or descriptions.
- Between users, a person appears as a first name plus the Trusted Lender badge. Emails are visible to admins only.
- A webhook carries one recipient (name and email), the tool name, the dates and the other party's first name. It never contains both parties' emails, user IDs or descriptions.
- The overdue endpoint returns only what a reminder needs, and skips loans already reminded today.
- The operator alert contains no user or loan data.
- Stored personal data is limited to name and email from Clerk.

**Secrets**
- Next.js holds only Clerk keys. Signing secrets exist in two places: Convex environment variables and n8n credentials.
- Separate secrets per direction.
- n8n's environment is not readable from workflows (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`).

**Transport and browser**
- Convex and Clerk are HTTPS only. Locally n8n is bound to `127.0.0.1` and reached through a TLS tunnel.
- Security headers are set in `next.config.ts` (HSTS, `nosniff`, frame denial, referrer and permissions policies). `proxy.ts` adds a strict, nonce-based Content Security Policy.

**Known trade-offs**
- n8n's signature comparison uses the IF node's string equality, which is not constant-time. The risk is low for a 256-bit HMAC over a network, and it kept the secret inside an n8n credential instead of exposing it to a Code node. The Convex side is constant-time.
- Convex does not resend an event n8n accepted, because the email may have gone out. If n8n does not confirm it within 30 minutes, it is marked `failed`, and an admin can send it again.
- Dates are UTC calendar days.
- Tool lists show the newest 200; see below.

## Tests

```bash
npm test          # 40 tests with convex-test (Convex functions against an in-memory backend)
npm run lint
npm run typecheck
npm run build
```

The tests cover: the public query's shape, sign-in requirement, every ownership and admin rule in the table above, booking validation and overlap, signature rejection (missing, wrong key, stale, replayed on another path, unconfigured secret), the overdue payload, idempotent write-backs, the outbound webhook's signature and minimal payload, and retry-then-visible-failure. `regressions.test.ts` covers the defects found in the December 2026 audit, and `outbox.test.ts` covers recovery and redelivery. Results, including tests against real Convex and n8n, are in [docs/test-report.md](docs/test-report.md).

## What I would change for production

1. **Pagination and denormalized availability.** Lists stop at the newest 200 tools. Paginate them, and keep an `availableFrom`-style field on the tool so listing does not read its loans.
2. **Rate limiting on the HTTP endpoints.** Requests and listings already have per-user limits.
3. **Real email.** A transactional provider with a verified domain, bounce handling, an unsubscribe preference for reminders, and verified email addresses enforced in Clerk.
4. **n8n hardening.** Queue mode with Postgres and workers, credentials from an external secrets store, the webhook behind an allow-list or mTLS, SSO and RBAC for editors, pinned image digests.
5. **Secret rotation.** Accept two secrets per direction during a rotation window, and add a key ID to the signature header.
6. **Nonce store.** Record request IDs for the five-minute window to make replays impossible rather than harmless.
7. **Account lifecycle.** A Clerk webhook to sync profile changes and deletions, plus data export and erasure.
8. **Alerting.** Notify someone when notifications fail, instead of only showing them on the admin page.
9. **Time zones.** Store a neighborhood time zone and compute "today" and due dates in it.
10. **CI.** Lint, typecheck, tests and a secret scanner on every pull request; preview deployments per branch.

## Project layout

```
app/                    Next.js routes: / (public), /dashboard, /admin
components/             Client components
components/story/       The 3D scroll story on the landing page (three.js, loaded on demand)
convex/
  schema.ts             Tables and indexes
  lib/auth.ts           requireUser / requireAdmin
  lib/hmac.ts           HMAC-SHA256 sign and verify
  lib/dates.ts          Date validation and overlap
  tools.ts loans.ts admin.ts users.ts    Public functions
  notifications.ts      Outbox and signed webhook delivery with retries
  automation.ts         Internal functions behind the n8n endpoints
  http.ts               Signed HTTP endpoints for n8n
  crons.ts              Recovers stuck notifications every 5 minutes
  convex.config.ts      Typed environment variables
  *.test.ts             Tests
n8n/
  docker-compose.yml    n8n + Mailpit
  workflows/            Exported workflow JSON
  credentials.example.json
scripts/seed-admin.mjs  Creates a test admin for local development
docs/                   Audit reports and test results
proxy.ts                Clerk route protection and CSP (Next.js 16 name for middleware)
```
