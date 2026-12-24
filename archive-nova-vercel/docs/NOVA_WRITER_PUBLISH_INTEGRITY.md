# Writer Cloud publication and revision integrity

2026-12-24 — isolated development, no production changes.

## Reproduced
- Passing null expected revisions bypassed the optimistic concurrency check (SQL null comparison), allowing an old or malformed save to overwrite a chapter.
- A future publication date on the first cloud draft chapter was ignored on publication.
- Direct draft and chapter mutations were available despite the app using revision-aware RPCs; the original publish operation had no same-draft transaction serialization or retry receipt.

## Corrections
- Retain owner-scoped reads and existing Writer RPCs, revoke direct draft and draft-chapter writes. Missing/stale revisions produce the ordinary conflict response; existing editor conflict resolution remains.
- Common draft-parent row locking before chapter additions, deletion/order, schedule metadata, restore, replace and import. Changing chapter metadata invalidates stale review revision. Chapter removal reorders with a temporary safe offset to avoid unique-position collisions.
- One transaction creates the published work and private publication receipt, then removes the original cloud draft as in the existing publish workflow. Four simultaneous/retried requests return the same work ID. Receipt stores only owner, draft ID, work ID, creation time, no manuscript content, and is owner-scoped. Legacy RPC retains its signature; new wizard uses the checked RPC and submits the reviewed revision. A stale publish aborts without deleting the newer saved document.
- Honor future dates on the first and subsequent chapters within the same transaction. If all chapters are scheduled, work publication timestamp remains null until a due chapter is published. Scheduled job ignores hidden, draft, or suspended-author works and sets work publication timestamp when first due chapter releases. Reject null/nonfinite/past schedule values. Existing listing of upcoming work metadata is unchanged; no claim that unpublished text is visible.
- Wizard prevents publishing while local cloud changes are unsynced, checks session identity, guards double-clicks, shows actual schedule in review, reloads checked draft after conflict, and resolves lost-success response via owner receipt on reload. Only clear mirror when safe (no pending local changes); local-only publish retains its original RPC and client duplicate guard, but cross-request idempotency for local-only works remains pending.
- Mobile steps condensed, actions follow content rather than overlaying, scheduled review wraps and back-to-editor remains visible.

## Verified
- Native PostgreSQL: 59 source migrations in sequential and grouped mode, 67 public tables RLS enabled, 160 public policies. Synthetic transaction checks valid/invalid revision, two scheduled chapters, receipt and retry, owner-only receipt, due release and hidden-work exclusion, direct writes denied.
- Four concurrent cloud publish requests yielded one work/receipt/draft removal; an older checked publish queued behind a real save, then rejected with DRAFT_CHANGED while preserving the new chapter. Both migration modes.
- Production and hosted QA remain unchanged. New private receipt table is part of the staged migration. Prior grant fixtures account for earlier schema and new RPC-only version. Apply only to authorized QA in order; run hosted-qa-writer-publish.sql only in empty synthetic QA, with rollback. Actual hosted scheduler, Auth, Writer import/restore and full publication journeys still need final QA.
- TypeScript and full Next.js build passed. 38 local Chromium mock assertions at 320/390/430/1366 px, including unsynced mirror kept and no publication called; duplicate input guard; checked revision 1 rejection followed by revision 2 success; receipt-based reload redirect without second publication; no overflow, back-to-editor and 44px action targets on mobile. Actual schedule-review screenshots inspected. These are not hosted Auth or cron checks.
