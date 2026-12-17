# Security audit

Method: the five-step workflow of the `owasp-security` skill (OWASP Top 10:2025, ASVS 5.0), plus `convex-authz`, `webhook-security-signatures` and Clerk's skills. Severity follows exploitability. No critical or high security issue was found.

## Entry points

| Entry point | Who can reach it | Control |
|---|---|---|
| Convex public functions | Anyone | Every one except `tools.listPublic` needs a session; ownership or role is checked against the database |
| `/n8n/*` HTTP endpoints | Anyone | HMAC-SHA256 over time, method, path and body; 5-minute window; constant-time check |
| n8n webhook | Anyone with the URL | HMAC over the raw body; 5-minute window; event check |
| Next.js pages | Anyone | Clerk session for `/dashboard` and `/admin`; no data without Convex |

## Findings

| ID | Severity | File | Root cause | Fix | Skill | Verified by | Status |
|---|---|---|---|---|---|---|---|
| SEC-01 | Medium | `convex/users.ts` | `setRole` looked users up by email without checking that it was verified. Where Clerk allows unverified addresses, an impostor could be promoted by mistake. | Clerk's `email_verified` claim is stored; promotion needs it to be true. Mail is never sent to an explicitly unverified address. | owasp-security, clerk | regression test SEC-01; live test with a signed token | Fixed |
| SEC-02 | Medium | `convex/loans.ts`, `convex/tools.ts` | Request, cancel, repeat: each round emailed the owner, without limit. | At most 20 requests per person per 24 hours (cancelled ones count) and 100 listings per person. | owasp-security | regression test SEC-02 | Fixed |
| SEC-03 | Medium | `convex/admin.ts`, `convex/users.ts`, `convex/tools.ts` | Admin actions left no trace. | Append-only `auditLog`, written in the same transaction. Ids only. | owasp-security | regression test SEC-03 | Fixed |
| SEC-04 | Low | `proxy.ts`, `next.config.ts` | No Content-Security-Policy and no HSTS. | Strict nonce-based CSP through Clerk's own option, plus HSTS. | owasp-security, clerk-nextjs-patterns | live test: every script has the nonce, injected handler blocked | Fixed |
| SEC-05 | Low | `convex/http.ts` | Rejected n8n requests were not logged. | Structured log with the reason; callers still see only 401. | owasp-security, webhook-security-signatures | Code review; live 401 tests | Fixed |
| SEC-06 | Low | `proxy.ts` | The new CSP (SEC-04) blocked a `data:` image that Clerk's sign-in form uses. Missed at first because Clerk's components were replaced in the browser tests. | `img-src` allows `data:`. | clerk-nextjs-patterns | Real Clerk dialogs: 1 violation before, 0 after | Fixed |

## OWASP Top 10:2025

| Category | Result |
|---|---|
| A01 Broken access control | 41 live checks passed, including other people's tools and loans, admin functions and role claims in the token |
| A02 Misconfiguration | CSP and HSTS added (SEC-04) |
| A03 Supply chain | Lockfile; 0 known vulnerabilities; Mailpit pinned (N8N-05) |
| A04 Cryptography | HMAC-SHA256 with one secret per direction; secret values are not in the client bundle |
| A05 Injection | No raw HTML, `eval` or queries built from input; every argument is validated |
| A06 Insecure design | Request and listing limits added (SEC-02) |
| A07 Authentication | Forged, expired, unsigned, wrong-issuer and wrong-audience tokens refused, live |
| A08 Integrity | Signed webhooks; changed bodies refused in both directions |
| A09 Logging | Audit log and rejection log added (SEC-03, SEC-05) |
| A10 Exceptional conditions | Fails closed without secrets; lost deliveries become visible (WH-01, WH-06) |

## Remaining, accepted

| Severity | What | Why |
|---|---|---|
| Low | n8n compares signatures with normal string equality, not in constant time | Not practical to exploit for a 256-bit HMAC over a network. The alternative puts the secret into a Code node |
| Low | A signed request can be replayed for 5 minutes | Handlers are idempotent, so a replay changes nothing |
| Low | The n8n endpoints have no rate limit | Unsigned calls are refused before any database work |
| Info | HSTS does not include subdomains | That could break other services on the same domain; the owner should decide |
| Info | MFA, password rules and session length | Set in the Clerk dashboard, not in this repository |
