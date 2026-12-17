# Verification and acceptance

## Executed locally

| Check | Result |
|---|---|
| Dependency installation and lockfile generation | Passed |
| Unit tests | 6 tests passed (date ranges, state rules, input, HMAC tamper/staleness, workflow graph integrity, exported Code-node interoperability) |
| Simulated Convex tests (convex-test, Vitest) | 6 tests passed (concurrent approvals, stale delivery leases, wrong recipient, anonymous projection, authenticated ownership/admin checks, conflicts/loan transitions, signed HTTP, overdue writebacks and outbox retry/receipt behavior) |
| TypeScript | Passed |
| Production npm audit | 0 reported vulnerabilities after pinning transitive PostCSS 8.5.35 via npm override; not an independent security assessment |
| Next.js production build | Passed with syntactically valid placeholder Clerk/Convex configuration |

The simulated backend does not establish a real Clerk session, deploy Convex functions, run Convex hosted cron, import or execute a full n8n workflow, or exercise an actual HTTPS tunnel. The exported n8n Code-node JavaScript was executed under Node with simulated inputs. Docker was not available in the build workspace, so the Compose image, n8n node parameter compatibility, workflow graph execution/pagination order, import IDs, schedule and runtime environment permissions have not been verified against a running n8n instance. Live UI navigation, mobile screenshots and accessibility audits were not run.

## Finish before sending the application

1. Configure real Clerk development keys, JWT template and actual Convex URLs/issuer; run Convex codegen and keep generated binding changes. Ensure Next.js sign-in modal works and signed-in users are recognized by Convex.
2. Configure n8n as described in README, import all three workflow files, select error workflow in both, publish/activate both, and verify HTTPS production webhook can reach your localhost or hosted n8n.
3. Using separate browser sessions, sign in as Alice (lender), Bob (borrower), Eve (unrelated) and optionally Admin. Test the following matrix with synthetic data. Do not expose actual credentials.

| Scenario | Expected |
|---|---|
| Anonymous view; inspect public query response | Only available tool names and categories; no owner details |
| Create/edit/soft-delete unencumbered listing as Alice | Success; category and condition validation |
| Alice lists tool; Bob requests valid dates | Pending; incoming view only for Alice, My requests only Bob |
| Alice attempts duplicate approvals / approves conflicting date ranges | First approval wins; conflicting approval rejected |
| Bob attempts approve, Eve attempts decline or edit | Rejected by backend |
| Bob cancels own pending request; Alice declines other pending request | State changes and outbox events |
| Alice marks approved loan returned; Bob tries | Only lender allowed |
| Admin sees all loans, removes any listing, marks lender trusted | Allowed; loan records retained; no impersonation |
| Borrow request created; wait for scheduler | n8n starts, signed callback stores a single request activity, outbox sent |
| Request event delivered twice | Activity count unchanged; writeback returns duplicate |
| Send deliberately invalid/expired signed envelope to n8n | Rejected; no record inserted |
| Disable webhook temporarily or set wrong test secret | Retry visible in Convex outbox/n8n; restore config, then successful retry or operator requeue |
| Set a test approved loan's end date in the past via development dashboard (start date must be earlier), execute daily workflow manually | One overdue reminder recorded for the borrower |
| Re-run daily workflow same UTC day | No duplicate activity |
| Return loan before overdue writeback | Callback skipped; no new reminder |
| Test more than 100 overdue fixtures if evaluating pagination | Page cursors processed; no missing or duplicate records |
| Simulate workflow failure via unreachable endpoint | Execution failed, error workflow invoked for active production runs; retry visible |
| Narrow browser to 375px, verify sign-in, filters, forms, actions and keyboard focus | Usable layout, no horizontal overflow except intentional scrolling tabs |

Use the Convex Dashboard, n8n Executions and browser tabs to verify the outcomes. If importing workflow IDs changes the errorWorkflow association, select it again in Settings. Never commit test user information or signing secrets.

## Test and submission notes

- `npm ci` installs the exact lockfile dependencies. The application targets Node 22+.
- Build with your actual development keys and a matching Convex deployment before using your own repo.
- For secure demo hosting, configure a restricted HTTPS webhook route and protect the n8n UI. Check container tag availability in your Docker runtime.
- Upload the GitHub repository only once you have personally reviewed the diff, passed tests, and completed the live checklist. If any step remains unverified, tell the hiring team.
## Live development verification — December 17, 2026

- Clerk authentication tested with separate lender and borrower accounts.
- Tool listing, loan request, approval and return flows tested.
- Convex-to-n8n webhook delivery verified.
- Request and approval notification receipts recorded in Convex.
- Overdue reminder tested using an approved development loan with past dates.
- Production dependency audit reported zero vulnerabilities.
- Next.js production build completed successfully.