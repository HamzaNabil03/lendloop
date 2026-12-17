# Test report

Run on 2026-12-16, Windows 11, Node 22.23.2. **Live** means real software on this machine: a local Convex backend, n8n 2.50.14, the Clerk middleware in a production build, and Edge. **Mocked** means the in-memory backend of `convex-test`.

## Checks in the repository

| Command | Before | After |
|---|---|---|
| `npm run lint` | No linter | Pass, 0 warnings |
| `npm run typecheck` | Pass, tests not covered | Pass, tests covered |
| `npm test` (mocked) | 24 passed | 40 passed |
| `npm run build` | Failed without configuration; not tried with it | Pass with the environment set. It still needs `NEXT_PUBLIC_CONVEX_URL` and Clerk keys |
| `npm audit` | 0 vulnerabilities | 0 vulnerabilities |

Eight regression tests were first run against the **original** code and all eight failed, which confirms the defects. Three lines of the original suite changed: the test token now has Clerk's `emailVerified` claim, and two exact payload checks include the new `hasMore` and `deliveryId` fields. No test was removed.

## Live tests

These ran from scripts outside the repository.

| Suite | Result | Real | Replaced |
|---|---|---|---|
| Convex authentication, authorization, races, HMAC | 41 of 41 | Convex backend, RS256 tokens | Clerk's token issuer |
| Convex and n8n round trip | 15 of 15 | Convex, n8n, SMTP | Mail provider |
| Overdue reminders | 3 of 3 scenarios | Convex, n8n, SMTP | Schedule trigger |
| Route protection, CSP and headers | 18 of 18 | Clerk middleware, production build | Clerk's key server |
| Browser journey | 13 of 13 | Edge, Next.js dev server, Convex | Clerk's browser components |
| Accessibility and layout | 21 of 21: 0 axe violations, no sideways scrolling | 7 pages at 375, 768 and 1280 px | Clerk's browser components |

In the last combined run, three checks failed because of the test scripts: one selector also matched Next's development overlay, and the n8n suite counted mail from the suite before it. Both scripts were corrected and run again; the table shows those results.

## Real Clerk development app (2026-12-17)

A temporary Clerk app replaced the local keys, with a production build and the local Convex backend.

| Check | Result |
|---|---|
| Signed-out visit to `/dashboard` and `/admin` | Sent to Clerk |
| Clerk's own script under the strict CSP | Loads |
| Sign-up and sign-in dialogs | Open; 0 CSP violations after the SEC-06 fix |
| Sign-up, completed by the owner | Account saved in Convex with role `user`, a verified email and an intact Arabic name |
| Forged token naming Clerk's real key | Refused with 401 by Convex |
| Lint, typecheck, build after the fix | Pass |

Convex gets its token from a Clerk JWT template named `convex` here. The README's Convex integration is a different way to send the same claims, and was not tested.

`npm test` could not run on this day: Windows Smart App Control blocked the unsigned `rolldown` file that Vitest needs. The last result, 40 passed, is from before the one-line change in `proxy.ts`, which those tests do not cover.

## Not tested

- Borrowing, approving and admin work with real Clerk accounts
- A deployed Convex project, real email delivery, or n8n reached through a tunnel
- `docker compose up`
- The 09:00 schedule firing
- Safari, Firefox and physical phones
- The error pages under a real failure
