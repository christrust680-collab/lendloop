# Interview walkthrough

Read the actual source alongside this guide. Do not present AI-assisted work as entirely hand-written. Run the live tests before submitting, and be prepared to explain and modify each component without assistance.

## 90-second explanation

LendLoop has a Next.js App Router UI and a Convex backend. Clerk supplies authenticated identity; the user's application role is stored in Convex, not accepted from frontend input. The public query returns only available tool names and categories. The browser subscribes to authorized views, so the lender sees incoming requests and the borrower sees their status change.

The key domain decision is that a pending request does not reserve a tool. Approval checks existing approved loans in a transaction. Two clients trying to approve overlapping dates cannot both legitimately succeed. Dates are inclusive UTC calendar dates. The lender records return.

A loan update and its notification event are committed together. A Convex cron claims unprocessed events using a lease and sends a signed payload to n8n. n8n verifies the payload, makes a signed callback, and only responds after a durable mock notification is recorded. The callback deduplicates by event key and checks the expected recipient. A daily n8n workflow queries overdue loans and writes one reminder per borrower/loan/day, rechecking status at writeback. Errors are retried and visible in Convex outbox or n8n failed executions. This demonstrates access control, privacy minimization, reliable asynchronous integration and documentation.

## Walk through a real event

1. Alice and Bob sign in. `users.ensure` maps their verified tokens to application users. No role input is accepted.
2. Alice creates a garden tool. `tools.create` derives owner ID from auth, validates text and inserts.
3. Bob requests it; `loans.request` verifies dates, rejects borrowing your own tool, rejects overlapping pending duplicates and conflicting approved loans, then inserts pending loan + version-1 outbox event.
4. Alice's incoming request view receives a reactive update. Her approval triggers `loans.change`, verifies lender ownership, rechecks calendar and creates version-2 outbox event.
5. `automation.claim` leases events. `delivery.dispatch` sends signed envelopes. n8n verifies and writes back via `/automation/record`. `automation.record` validates the event key/recipient and commits one activity row. `finish` validates receipt, then marks event sent.
6. If Bob still holds the tool after end day, daily n8n workflow calls `/automation/overdue`, receives minimal paged results, sends one reminder callback per item. After return, the mock reminder callback checks status again and skips a now-ineligible loan.
7. A third user cannot read the loan or change its status, even with a guessed ID. An admin may view it but cannot perform a participant action unless they are themselves a participant.

## Questions worth rehearsing

| Interview question | Defensible answer |
|---|---|
| Why Clerk and Convex? | Required by the exercise. Clerk manages identity; Convex provides transactional indexed functions and reactive data. Separate identity from application authorization. |
| Why not just hide buttons based on role? | Clients can call functions directly. The backend derives identity and checks owner/role and allowed transitions on every operation. |
| What if two requests overlap? | Approval queries the same tool's loans within a transaction, then writes approval. Convex resolves concurrent read/write conflicts by retrying; the second mutation rechecks availability. |
| Why outbox vs calling n8n in a mutation? | Network delivery cannot be atomic with a database write. Persisting an event in the same transaction protects it from loss when the request commits. External work uses a leased action, with bounded retries. |
| What if n8n succeeds but the response is lost? | The same event is retried with a newly signed envelope and identical event key. Receipt mutation returns duplicate; no second mock notification. |
| Is this exactly-once delivery? | No. Transport is at-least-once, bounded retries. The *mock database effect* is idempotent. Real providers need a separate delivery protocol and reconciliation. |
| What is HMAC protecting? | Integrity/authenticity of timestamp and payload, not confidentiality. TLS protects data in transit. Direction-specific secrets reduce cross-protocol reuse. |
| Why both timestamp and event key? | Timestamp rejects old or implausibly future signatures; the event key deduplicates legitimate retries and replays within the window. |
| How do you prevent forged reminder updates? | Verify shared-secret signature, validate operation, match key/day/borrower against current loan and skip if no longer overdue. |
| How do you handle errors? | HTTP Request retry settings, n8n error workflow and failed executions, Convex lease/backoff/dead-letter state, operator requeue. UI reports safe business errors. |
| What data is exposed publicly? | Names/categories only; all user-specific fields and owner details excluded from public query. |
| What did you test? | Unit tests, workflow Code-node logic under Node, backend using convex-test identity simulations, TypeScript, build with placeholder keys. Live Clerk/Convex/n8n integration requires actual accounts. |
| What would you improve? | Pagination/availability indexing, tenant boundaries, alerting, more e2e tests, dedicated signing infrastructure, operational controls described in production notes. |

## Practice exercises

- Explain how to add a lender cancellation after approval without corrupting loan history.
- Change the maximum booking window in `rules.ts` and update a test.
- Add a test for a stale outbox attempt attempting to mark a later attempt successful.
- Compare storing a role in Clerk public metadata against this server-owned role table.
- Explain why a signed callback still validates resource identity and state.
- In n8n, inspect each node and explain what happens if it fails or receives a duplicate.
- Demonstrate running the app with a mobile viewport and both lender/borrower accounts.

## Submission honesty

The employer explicitly allows LLM-assisted code. This implementation was generated with AI assistance; independently review, test and customize it before attaching your repository. Describe what you personally verified and learned, and disclose AI assistance honestly. Do not claim to have deployed or tested anything not actually run. If sending an AI-generated application draft, follow the job's required keyword and exact AI disclosure instruction as applicable, without misleadingly describing a human applicant as an LLM.
