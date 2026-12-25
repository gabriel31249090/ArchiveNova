# Work and engagement integrity — 24/12/2026

Scope: development branch and disposable local PostgreSQL only.

## Defects reproduced before the patch
- A signed-in author could directly assign arbitrary kudos/reads and moderation state to their own work, bypassing the publication/management RPCs. Direct chapter updates also allowed changing derived word totals.
- Adding/removing/re-adding kudos produced repeated notifications.
- A real reader's direct comment insert did not update the work's comment count under author-only work update RLS.
- The work visibility function in later migrations omitted the bidirectional block check introduced by the earlier social implementation.

## Changes
- Restrict direct write privileges on works, chapters, authorship links and kudos. Keep public/authorized reads and existing publish/update/add chapter/schedule/delete/moderation RPCs. Use narrowly scoped, trigger-only owner-privileged counter functions so comments/bookmarks/kudos correctly update derived aggregates. Lock the work row before aggregate recount, and recount comments after chapter removal. No historic data is silently rewritten.
- Restore normal reader block checks while retaining owner/staff access and disabled-by-default age guard. No changes to anonymous public reading, the age flag or moderation scope.
- Serialize same-account kudos toggles and coordinate new kudos with the social pair lock. 30 new kudos per minute; removal is free, including historical kudos after loss of access. Deduplicate owner notifications for 24 hours without deleting old history.
- Both reader UIs suppress repeated in-flight clicks and use the RPC's resulting state instead of assuming the opposite of potentially stale local state; rate-limited responses give a readable message.

## Evidence and rollout
- On the isolated native PostgreSQL fixture, all 57 migrations in sequential and grouped mode; 67 public tables, 160 public policies, zero tables missing RLS.
- Rollback fixture exercises publication, update work, chapter add and schedule, authentic reader kudos/bookmark/comment, blocked reader, and admin hide. Tests prove direct author counter/moderation/chapter tampering and non-author direct writes rejected.
- Four concurrent toggles from one synthetic reader returned two on and two off, one notification, zero aggregate kudos; four separate fictional readers added simultaneous comments, all counted. Deleting the chapter removed all four from the work count. Both migration modes.
- Prior grant-regression test remains compatible with the older hosted QA schema and expects the new RPC-only grant when the new migration is present.
- Before production rollout: inspect aggregate discrepancies with read-only counts, review a bounded reconciliation separately if necessary, confirm all clients use supported RPCs including Writer Cloud publishing, check service-side scheduled publishing and actual Auth with the free hosted QA, and retain rollback. No live migrations or cost added.
- Compiled TypeScript/Next.js passed. Chromium reader and library regression: 85 assertions across 320/390/430/1366px; legacy reader: 24 across 390/1366px. These use fictional local REST/Auth stubs; they include actual button handling, duplicate clicks, server boolean, and modern rate-limit feedback. No visual redesign in this patch.
