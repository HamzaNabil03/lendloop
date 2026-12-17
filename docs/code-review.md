# Code review

Reviewed on 2026-12-16. 39 issues: 0 critical, 3 high, 17 medium, 19 low. All are fixed. Security issues are in [security-audit.md](security-audit.md) and automation issues in [automation-audit.md](automation-audit.md); this page has the rest.

The original code was in good shape: authorization lived in the Convex functions, webhooks were signed in both directions, and notifications used a transactional outbox. The problems were in edge cases and in the UI.

| ID | Severity | File | Root cause | Fix | Skill | Verified by | Status |
|---|---|---|---|---|---|---|---|
| UI-01 | High | `components/ToolForm.tsx` | Editing a listing failed for everyone: the form sent the whole listing (`_id`, `status`) and Convex refuses unknown arguments. The unit tests called the function directly and missed it. | The form keeps only the four editable fields. | frontend-design | Reproduced on a real Convex backend, then fixed; browser e2e edits a listing | Fixed |
| BIZ-01 | High | `convex/loans.ts` | A tool that was overdue and not returned counted as free, so it could be lent to a second person. | An unreturned loan holds the tool until it is marked returned (`heldRange`), checked on request and on approval. | convex-authz | regression test BIZ-01 (failed before the fix) | Fixed |
| BIZ-02 | Medium | `convex/loans.ts` | A request whose dates had passed could still be approved; the borrower was then chased as overdue for a tool never received. | Approval is refused once the end date has passed. Declining still works, and the UI says so. | convex-authz | regression test BIZ-02 | Fixed |
| AUTH-03 | Medium | `components/useCurrentUser.ts` | If the user row could not be written, the dashboard showed “Loading” forever. | The failure goes to the error page, which offers a retry. | convex-setup-auth | Code review; failure not simulated | Fixed |
| CVX-02 | Medium | `convex/tools.ts` | List queries read whole tables, so cost grew with the data until Convex would refuse the query. | Lists read the newest 200 tools; the UI says when the limit is reached. | convex-authz | Unit tests; live queries | Fixed |
| NEXT-02 | Medium | `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx` | No error or not-found pages. One failing query blanked the screen. | Added all three. | next-best-practices | 404 tested live; error pages not seen under a real failure | Fixed |
| UI-02 | Medium | `components/ConfirmButton.tsx` | Delete and Remove acted on the first click. | A native dialog names the item and the consequence. | frontend-design | Browser e2e, including Escape | Fixed |
| UI-03 | Medium | `components/useFeedback.tsx` | Nothing confirmed that a request or decision had worked. | Every action reports its result in a live region. | frontend-design | Browser e2e | Fixed |
| UI-05 | Medium | `components/Dashboard.tsx` | Tabs had no arrow keys or panel link, and reload or Back lost the tab. | Full tab pattern; the tab is in the URL. | frontend-design | Browser e2e; axe | Fixed |
| UI-07 | Medium | `app/globals.css` | Field and button borders had about 1.3:1 contrast, touch targets were small, and iOS zoomed into fields. | Darker borders; 44 px targets and 16 px fields on touch screens. | frontend-design | Screenshots; not tried on a real phone | Fixed |
| AUTH-01 | Low | `app/dashboard/page.tsx`, `app/admin/page.tsx` | Pages relied only on the proxy's route list, which Clerk has deprecated. | Each page calls `auth.protect()`. The data was already protected in Convex. | clerk-nextjs-patterns | live test with the real Clerk middleware | Fixed |
| AUTH-02 | Low | `app/layout.tsx` | `ClerkProvider` wrapped `<html>`; Clerk's current guidance is inside `<body>`. | Moved. | clerk-setup | Build; browser | Fixed |
| AUTH-04 | Low | `convex/users.ts` | Clerk sends an empty name for nameless accounts, giving “Hello, ”. | Falls back to “Neighbor”. | convex-setup-auth | regression test AUTH-04 | Fixed |
| CVX-01 | Low | `convex/schema.ts` | Finding a tool's active loan read all its past loans. | Index `by_tool_and_status` replaces `by_tool`. | convex-authz | Deployed to a real backend | Fixed |
| CVX-03 | Low | `convex/convex.config.ts` | Environment variables were untyped and table names left implicit. | Typed `env`; explicit table names in every database call. | convex-authz | Typecheck; ESLint | Fixed |
| NEXT-01 | Low | `app/dashboard/page.tsx`, `app/admin/page.tsx` | Whole pages were client components without titles. | Server pages with metadata around client components. | next-best-practices | Build | Fixed |
| NEXT-03 | Low | `app/page.tsx` | The public list appeared only after JavaScript ran. | Rendered on the server, then live; falls back if Convex is slow. | next-best-practices | Tools found in the HTML; fallback seen during a timeout | Fixed |
| NEXT-04 | Low | `app/providers.tsx` | Without configuration the build failed with an error that did not name the variable. | The error names the variable and the command to run. | next-best-practices | Code review | Fixed |
| UI-04 | Low | `components/AdminPanel.tsx` | Admin tables looked empty while loading. | Separate loading and empty states. | frontend-design | Screenshots | Fixed |
| UI-06 | Low | `components/format.ts` | Raw dates such as 2026-12-05 to 2026-12-08. | “Dec 5 – 8, 2026”. | frontend-design | Screenshots | Fixed |
| TEST-01 | Low | `tsconfig.test.json` | Both TypeScript configs excluded the tests. | Third config, part of `npm run typecheck`. | next-best-practices | Typecheck | Fixed |
| LINT-01 | Low | `eslint.config.mjs` | No linter. | ESLint with the Next.js and Convex rules, zero warnings allowed. | next-best-practices | `npm run lint` | Fixed |

## Decided not to change

- **Dates are UTC calendar days.** Near midnight, “today” can differ from the neighbor's clock.
- **A page left open over midnight shows yesterday's status** until the data changes or it is reloaded. The related Convex lint rule is off, with this reason, in `eslint.config.mjs`.
- **An owner can mark a loan returned before it starts.** It is the only way to free a tool after approving by mistake.
- **An admin cannot remove a tool that is on loan.** The loan has to be closed first.
- **`createRouteMatcher` stays** as an early redirect, as Clerk advises for existing projects. Protection no longer depends on it.
- **My requests and Incoming requests are not paginated.**
