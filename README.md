# LendLoop

Borrow what you need. Lend what you don't.

A mobile-friendly neighborhood lending board built for the Fluence full-stack take-home exercise. The implementation uses Next.js App Router, React, TypeScript, Clerk, Convex and n8n. This repository uses synthetic data only.

Status: Implemented and tested in a live development environment using Clerk, Convex, Next.js and self-hosted n8n through Docker. The core lending lifecycle, signed webhook delivery, mock notification receipts and overdue reminders have been verified. TypeScript checks and the production build passed, and the production dependency audit reported zero vulnerabilities. The source code is publicly available on GitHub. Detailed verification results are documented in docs/VERIFICATION.md. A publicly hosted application demo is not included.

## Quick start

Prerequisites: Node.js 22+, npm, Docker with Compose v2, Git, a Clerk development application, a Convex development project, and a public HTTPS webhook tunnel or reverse proxy. Do not use real healthcare or other sensitive data. Keep the n8n editor restricted to the local machine.

### 1. Install and configure authentication

```bash
npm ci
cp .env.example .env.local
```

1. Create a Clerk development application. Copy its **publishable** and **secret** keys to the corresponding variables in `.env.local`.
2. In Clerk, configure the Convex integration / JWT template named **convex**, with audience **convex**; copy the issuer domain (the Clerk frontend API, including HTTPS). Follow the [Convex + Clerk guide](https://docs.convex.dev/auth/clerk). Use one issuer for this demo.
3. From the repository root, run `npx convex dev`. Follow the CLI instructions to log in and create/select a development deployment. The CLI may update `.env.local` with `NEXT_PUBLIC_CONVEX_URL` and deployment metadata. If the first push reports a missing issuer, set the following variable in the Convex dashboard for that development deployment, then restart the CLI:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://YOUR_CLERK_ISSUER
```

4. Confirm `NEXT_PUBLIC_CONVEX_URL` points to your actual `https://...convex.cloud` endpoint. Convex's HTTP actions have a separate `https://...convex.site` endpoint; find both in the deployment settings. The checked-in generated bindings are bootstrap bindings; Convex CLI regenerates them from the deployed schema. Commit the resulting generated files.
5. Leave `npx convex dev` running. In another terminal, run:

```bash
npm run dev
```

Open http://localhost:3000. Sign in twice using separate browser profiles to create two synthetic test users. The application creates a user record after authentication. In Convex Dashboard → Data → users, find the exact identity string for the account you want to make admin. In the deployment's Functions tab, run the **internal** `users:promote` mutation with `{"identity":"<exact identity from users table>"}`. This is an operator-only action, not available to browser clients. Never promote arbitrary public users.

### 2. Configure n8n and the signed integration

```bash
cp n8n/.env.example n8n/.env
openssl rand -hex 32   # run three times; use distinct values
```

Fill in the n8n environment file with two independent directional signing secrets and a third independent encryption key. Set `CONVEX_SITE_URL` (NOT the .cloud URL), and configure `WEBHOOK_URL` as the public HTTPS base URL.

This Compose file binds n8n to 127.0.0.1:5678. For hosted Convex to call it, set up a public HTTPS tunnel/reverse proxy that forwards **only** `/webhook/lendloop-request` to http://127.0.0.1:5678; do not expose the n8n editor, API or credentials. For this development configuration, the editor runs locally over HTTP with secure cookies disabled. In production use HTTPS, secure cookies and a private admin interface.

```bash
docker compose --env-file n8n/.env up -d
```

Open http://localhost:5678, create your local n8n owner account, then import these files via the n8n editor's Import from File option, in this order:

1. `n8n/03-error-handler.json`
2. `n8n/01-request-notification.json`
3. `n8n/02-overdue-reminders.json`

In each of the two business workflows, open Settings and select **LendLoop · Automation failure log** as its error workflow (imported workflow IDs may be remapped). Save and publish/activate both business workflows. The error workflow is triggered by failures, not a public webhook. Confirm the scheduled timezone is UTC, daily at 09:00. Use the request webhook's **production URL**, not the temporary test URL.

Set the **same** directional secrets on Convex (paste actual values, never commit them). Prefer the dashboard so secrets do not appear in shell history. Set these in the same Convex deployment:

| Convex variable | Value |
|---|---|
| CLERK_JWT_ISSUER_DOMAIN | Clerk JWT issuer domain |
| CONVEX_TO_N8N_SECRET | Same as n8n variable |
| N8N_TO_CONVEX_SECRET | Same as n8n variable |
| N8N_REQUEST_WEBHOOK_URL | https://your-tunnel.example/webhook/lendloop-request |

n8n Code nodes use Node's built-in crypto module and read signing secrets from environment variables. The Compose file explicitly enables that access for an isolated, trusted single-owner demo instance. Do not share its workflow-editing access; production should use an isolated signer/custom credential-backed integration and keep general Code-node environment access blocked. No provider credentials are needed because notifications are **durable mock notifications**. If adding email/Slack, store credentials in n8n's credential store (never workflow JSON).

### 3. Test before deploying

```bash
npm test
npm run test:integration
npm run typecheck
npm run build
```

Live steps: see [verification checklist](docs/VERIFICATION.md). To regenerate workflow exports: `python3 n8n/generate.py`. To stop n8n: `docker compose --env-file n8n/.env down` (leave its named volume intact).

### 4. Publish source on GitHub

Create your own empty repository named lendloop, unpack the archive, open this directory and run:

```bash
git init
git add .
git status --short
git diff --cached --stat
git commit -m "Implement LendLoop lending board and signed workflows"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/lendloop.git
git push -u origin main
```

Review staged files carefully; never commit .env.local, n8n/.env, keys, account data, build outputs or node_modules. The repository is ready to publish but not pushed on your behalf. For a public demo deploy Convex separately with its own environment, then configure a Next.js host (e.g. Vercel) with the corresponding Clerk/Convex environment values. The hosted frontend is optional for the assignment.

## Architecture

```
Browser / Next.js App Router
       | Clerk identity token
       v
Convex queries & mutations ---- users / tools / loans
       |                        authorization + conflict checks
       | same transaction      outbox table
       v
Convex minute cron -> lease -> Node action
       | HTTPS signed request
       v
n8n request workflow -> verify -> sign writeback -> Convex HTTP
                                                     |
n8n daily UTC schedule -> signed overdue query ------+
       | paginate and sign each reminder             |
       +----------------> signed record writeback --> activity table
                                                     |
Browser reactive queries <---------------------------+
```

- Clerk proves identity; Convex determines roles from a server-owned users table using the verified token identifier. Every private query and mutation performs server-side checks.
- Public query emits only names and categories for currently available tools, never IDs, owners, descriptions, users or loans. Signed-in users can see display names (not email addresses), descriptions and availability.
- Date ranges are inclusive and use UTC calendar days. A loan is overdue after its end day. Active overdue loans block subsequent approvals until returned. A lender marks return; borrower can cancel pending requests.
- Indexed reads plus Convex transactional mutations prevent overlapping approved loans; pending requests are not reservations. Rejected approval leaves the request pending for decision/cancellation. Owners can edit their listing, but removal is blocked while active or pending loans exist. Admin can remove any listing via soft deletion, preserving history and allowing existing approved loans to be returned or pending loans declined/cancelled.
- Admin can read all loans, remove listings and assign Trusted Lender status. Admin does not automatically impersonate a borrower/lender or change requests involving other people.
- Every committed request creation or status change inserts an outbox event atomically with its loan change. A minute cron claims events under a three-minute lease. Six failed attempts lead to a visible failed state; operator can inspect via dashboard and call internal `automation:requeue`. Stale worker completions cannot overwrite a new lease.
- HMAC-SHA256 authenticates both directions using distinct secrets. Envelope: `{timestamp, payload, signature}`; timestamp Unix milliseconds, payload a literal JSON string; sign UTF-8 bytes of `timestamp.payload`. Verify exact bytes and reject signatures older or more than five minutes in the future. Operations are explicitly bound inside the signed payload. HTTPS protects transport. The request webhook checks the HMAC before recording anything.
- Mock notification means an atomic activity row (not email or Slack). It records the intended recipient, event type and time in Convex, and recent summaries appear on loan cards. Request events use `request:<loanId>:<version>`; daily reminders use `reminder:<loanId>:<YYYY-MM-DD>`. The callback checks the expected event/recipient/loan before inserting. The database transaction checks uniqueness; duplicate retries return success without duplicate activity. Return races are handled by checking the current loan status at callback.
- Overdue workflow requests paginated results, sends signed mock writebacks and follows the next cursor. HTTP nodes retry three times; an exhausted failure appears in n8n Executions and the failure-handler workflow. Manually retry a failed daily run on the same UTC date; idempotent records protect previously completed items. The next daily run will reconsider still-overdue loans. The request workflow sends 2xx only after callback succeeds; dispatcher also checks a receipt.
- Only loan IDs, intended internal recipient IDs, status, version-derived event keys and dates needed for automation are transmitted. No names, email addresses or free text are sent to n8n.

## Project structure

| Path | Purpose |
|---|---|
| app/ | App Router pages, Clerk/Convex providers, responsive UI |
| convex/schema.ts | Schema and indexes |
| convex/users.ts, tools.ts, loans.ts | Authenticated data access and lifecycle |
| convex/lib/ | Identity, domain validation and signing |
| convex/automation.ts, delivery.ts, crons.ts, http.ts | Durable delivery, secure endpoints and receipts |
| convex/_generated/ | Bootstrap bindings, regenerated by CLI |
| n8n/ | Three importable workflows and reproducible export generator |
| docker-compose.yml | Local n8n deployment |
| tests/ | Domain, signature, workflow code and simulated backend tests |
| docs/ | Implementation walkthrough, production considerations and live verification |

## Production considerations

This is a take-home implementation, not a healthcare-compliant system. See [production notes](docs/PRODUCTION.md) for controls and tradeoffs and [interview guide](docs/INTERVIEW.md) for the architectural reasoning.

## References

- [Clerk integration](https://docs.convex.dev/auth/clerk)
- [Convex HTTP actions](https://docs.convex.dev/functions/http-actions)
- [Convex testing](https://docs.convex.dev/testing/convex-test)
- [n8n environment security](https://docs.n8n.io/hosting/configuration/environment-variables/security/)
- [n8n error handling](https://docs.n8n.io/flow-logic/error-handling/)
