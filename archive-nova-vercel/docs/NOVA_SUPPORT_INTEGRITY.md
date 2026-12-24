# NovaCare: ticket integrity and mobile layout

2026-12-24 — isolated development; no production changes.

## Findings and changes

- Reproduced a false duplicate rejection when a requester opened two distinct problems with the same subject. The old rate limiter fingerprinted only the subject. Exact retries now return their existing ticket during a 15-second window, with an actor-scoped transaction lock. Distinct reports retain the same four-new-tickets/hour quota.
- Reply deduplication is scoped to the ticket, actor, role, and text, with 12 new replies/hour; a successfully retried identical reply does not spend another slot. The ticket row stays locked from authorization/status check through the message and status update. An arriving user reply cannot undo a concurrent staff close.
- Preserve existing staff/owner permissions, support history and audit metadata. No new subject/body fingerprints in rate-limit records; the actual conversation still remains in the support tables. Ticket codes no longer truncate IDs longer than six digits.
- Frontend ignores outdated ticket/account responses, clears private state on an auth identity change, guards duplicate submits, keeps the typed draft on failure, and makes errors visible inside the composer. Auth identity-change coverage is code review only; full real Auth QA remains outstanding.
- The first mobile screenshots exposed the composer being rendered inline behind fixed navigation, and oversized messages. A native modal top layer, readable wrapped text, bounded mobile thread/list sizing, and navigation to the selected thread fix the issue without changing the original design.

## Evidence

- All 56 source migrations applied in both sequential and grouped local PostgreSQL fixtures, 67 public tables protected by RLS, 160 public policies.
- Synthetic rollback fixture proves duplicate retry, distinct same-subject tickets, replies on two distinct tickets, owner/staff access, cross-account denial, direct staff spoof rejection, closure, rate limit, no duplicate quota use, and suspended account write denial.
- Four parallel identical creates and four parallel identical replies each produce one row; close committed while a late reply waited on the row lock, then reply was rejected with TICKET_CLOSED. Verified in both migration modes.
- 52 Chromium assertions at 320/390/430/1366 CSS pixels using local fictional Supabase REST/Auth responses (not hosted Auth), including delayed detail responses, visible errors, native modal, duplicate submit suppression, closed-ticket reply state, overflow and preservation of input after rate limit. Screenshots inspected at 320px; normal long text and malformed/unbroken stress input tested.
- TypeScript and Next.js full build passed.

## Deployment gate

Migration 20261224170000_nova_support_integrity.sql is staged after prior fourteen pending QA migrations. Apply only to authorized isolated ArchiveNova QA (after approval and preceding migrations), then run hosted-qa-support.sql on empty synthetic QA; it rolls back all fixture data. No production migration or real-user tests. No additional paid services. Checklist counts remain unchanged pending completion of comprehensive integration tests.
