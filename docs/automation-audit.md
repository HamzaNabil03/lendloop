# Automation audit (n8n and webhooks)

All three workflows were imported into a separate n8n 2.50.14 with its own database, key and port. No existing n8n instance was touched, and the daily reminder schedule was never activated.

| ID | Severity | File | Root cause | Fix | Skill | Verified by | Status |
|---|---|---|---|---|---|---|---|
| WH-01 | High | `convex/notifications.ts` | Convex runs scheduled actions at most once. A delivery that crashed left its event `pending` forever, unseen. | A sweep every 5 minutes counts it as a failed attempt and retries, within the normal retry limit. | webhook-handler-patterns | regression test WH-01 | Fixed |
| WH-03 | Medium | `convex/notifications.ts` | With the URL set but the secret missing, every notification was silently `skipped`. | Counts as a failure: retried, then shown. | webhook-security-signatures | regression test WH-03 | Fixed |
| WH-05 | Medium | `convex/admin.ts`, `components/AdminPanel.tsx` | A failed notification could not be sent again, and n8n's de-duplication would have dropped it. | The admin page lists failures with “Send again”. A redelivery gets a new `deliveryId`, which n8n de-duplicates on. | webhook-handler-patterns | regression test WH-05; live test with real n8n | Fixed |
| WH-06 | Medium | `convex/notifications.ts`, `convex/automation.ts` | If n8n answered 200 and then died, the event was lost while Convex showed `delivered`. | New state `confirmed`. Without n8n's report within 30 minutes the event becomes a visible failure. | webhook-handler-patterns | regression test WH-06 | Fixed |
| N8N-01 | Medium | `convex/automation.ts` | The query took 100 overdue loans and then dropped those already reminded, so loans past the first 100 could wait indefinitely. | Filters first, then limits (500), and reports `hasMore`, which makes the run fail visibly. | n8n-loops-official | regression test N8N-01 | Fixed |
| N8N-02 | Medium | `n8n/workflows/request-notification.json` | A correctly signed but unknown or incomplete event was accepted and emailed with “undefined” in it. | `Known event?` check; answers 400 with a reason. | n8n-error-handling-official | live test with real n8n | Fixed |
| N8N-03 | Medium | `n8n/workflows/overdue-reminders.json` | One failed write-back stopped the loop, and the remaining borrowers got no reminder. | The loop carries on and the run fails at the end. | n8n-error-handling-official, n8n-loops-official | live test: every write-back refused, all mails still sent | Fixed |
| WH-02 | Low | `convex/notifications.ts` | A 400 was retried as if it could succeed. | 400, 413 and 422 fail at once. | webhook-handler-patterns | regression test WH-02 | Fixed |
| WH-04 | Low | `convex/notifications.ts` | The webhook followed redirects, so a personal payload could be sent on to another host. | `redirect: "manual"`. | webhook-security-signatures | regression test WH-04 | Fixed |
| N8N-04 | Low | `n8n/workflows/*.json`, `n8n/docker-compose.yml` | n8n kept successful executions, including recipient addresses. | Successful runs are not stored; failed ones are deleted after 7 days. | n8n-credentials-and-security-official | Workflow settings read back from real n8n; pruning not observed | Fixed |
| N8N-05 | Low | `n8n/docker-compose.yml` | The Mailpit image had no version. | Pinned to v1.35.1. | owasp-security | Tag checked on Docker Hub; container not run | Fixed |

## Life of a notification

```
pending ──> delivered ──> confirmed          n8n reported the email
   │            └── 30 min without a report ──> failed
   ├── no answer or 5xx: retried, then ──> failed ── admin: Send again ──> pending
   ├── 400, 413, 422 ──> failed
   └── n8n not configured, or no usable address ──> skipped
```

## Live results

| Scenario | Result |
|---|---|
| Request and approval | One email, to the right person only; “sent” shown on the loan |
| Unsigned, wrong key, changed body, 15 minutes old | 401, no email |
| Signed, but unknown event or no recipient | 400, no email |
| Same delivery three times | One email |
| Mail server down, then Send again | Failure on the admin page; the email arrives after redelivery |
| Workflow fails | Operator alert sent |
| Reminders: one address refused | The others are sent; the run fails; only that loan stays listed |
| Reminders: run again the same day | Nobody is reminded twice |
| Reminders: every write-back refused | All emails still go out; the run fails |

## n8n review checklist

Nothing in the skill's must-fix group. Two points look like exceptions and are deliberate:

- The webhook node has no built-in authentication, because the next two nodes check the HMAC signature.
- `Compose message` feeds one node. It stays because it also drops the rest of the payload.

## Known limits

- If an email is sent but Convex cannot be told, a second run that day sends that reminder again.
- The scenarios used a manual trigger in place of the 09:00 schedule, which was imported but not seen firing.
- The Docker Compose file was not run: Docker is not installed on this machine.
