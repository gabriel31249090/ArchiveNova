# Reader Pro — account and chapter lifecycle

Development only; no production deploy, hosted configuration or database migration.
The rolling QA browser uses fictional accounts and a local HTTP fixture.
The existing database permission rules remain authoritative.

## Reproduction and correction
- Before: the account was fetched on initial mount; a cross-tab account switch left a private work visible in the current tab. The legacy build reproduced the issue in one automated check.
- After: each route/account generation has a distinct reader instance. The current account is verified before authenticated work reads, and pending work, support, progress and comment fetches are aborted or discarded when the generation changes.
- Comment results must belong to the selected chapter; the comment form resets on chapter change. Account changes discard report and comment drafts, local reader UI and stale callbacks.
- Verify identity before authenticated mutations. A delayed bookmark result cannot update a different account; use the database's authoritative boolean.
- Guest access keeps public and unlisted reading, but not private/registered works. Nonowners never render unpublished chapters; public offline copies retain their existing strict allowlist and expiry. Explicit server denial deletes the offline copy.
- Reader preferences stored locally are scoped by account or guest; the old unscoped fallback is not read into another account. Existing server-side preferences remain authoritative.
- Progress remains serialized and validates the account before writing. A same-account chapter change still saves the old chapter's scroll position.

## Evidence
- TypeScript and Next.js build passed.
- 28 browser lifecycle assertions: 320, 390 and 1366 px; account switch, sign-out, switch back, delayed private request, delayed chapter comments, delayed bookmark response and public unlisted guest reading.
- 18 browser offline/privacy assertions, including legacy cache removal, sanitized public snapshots, offline recovery, denial invalidation, and guest rejection of a private work.
- Existing reader progress regression opens the compact library catalog explicitly (the current layout starts collapsed).

No claim of hosted QA or production readiness. The wider library page also needs its own session lifecycle audit.
- 85 existing reader progress/ordering assertions passed at 320, 390, 430 and 1366 px, including scroll and kudos behavior.
