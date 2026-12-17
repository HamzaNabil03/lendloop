# Implementation status

**Readiness: PARTIALLY READY.** The code is complete and tested as far as this machine allows. What is left needs accounts and credentials. 39 issues: 0 critical, 3 high, 17 medium, 19 low. All are fixed.

| Area | Status |
|---|---|
| Listings, requests, approvals, returns, admin | Working, tested live in a browser |
| Convex schema, rules, scheduled sweep | Working on a local backend; not deployed to a cloud project |
| Clerk route protection and token checks | Working with a real Clerk development app; sign-up tested, the rest of the journey not yet |
| n8n workflows | Working in a local n8n; `convexSiteUrl` and SMTP still hold placeholder values |

## Before going live

1. Create the Clerk app and the Convex project and fill in `.env.local` (README, steps 2 and 3).
2. In Clerk, require a verified email address. Promotion to admin depends on it.
3. Set the two signing secrets, import the workflows and set `convexSiteUrl` (README, steps 4 to 6).
4. Replace Mailpit with a real mail provider, and `ops@lendloop.local` in the error workflow with a real inbox.
5. Request one tool with two accounts, check the email, then activate the reminder schedule.

## Updating an existing deployment

Deploy Convex first, then import the request workflow again. Until then n8n keeps de-duplicating on the old id, so “Send again” has no effect. New schema fields are optional, so existing data stays valid. Existing users get their verified state the next time they open the app, and can be made admin only after that.
