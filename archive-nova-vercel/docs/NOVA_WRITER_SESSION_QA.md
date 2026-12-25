# Writer Cloud — private session and recovery snapshots

Development only. No production data, migrations or hosted changes.

## Two reproduced issues
1. The editor remained mounted with the previous account's manuscript after a same-tab account switch (even though the cloud RPC enforces permissions).
2. Legacy browser mirrors were keyed by draft UUID alone, so a collaborator with access to that draft could load another local user's unsynchronized manuscript. A synthetic legacy mirror demonstrated the issue.

## Correction
- Cloud editor mounted with an authenticated viewer/route key. Account change or sign-out immediately invalidates UI, drafts, conflict modal, workspace, invitations, import and realtime callbacks. Each authenticated cloud read/write verifies expected identity and pins its bearer. Old reads abort; stale results cannot update the new viewer or send new writes under the replacement session.
- New local recovery key is `archive-nova:writer:cloud:<owner UUID>:<draft UUID>:v2`, with matching version and account UUID required inside the payload. The previous account's pending edit is preserved locally at unmount, without dispatching a network save as another account. Old inflight response cannot mark the new view saved. Offline writing after the session was opened remains available; no offline login or unverified account access is introduced.
- Legacy v1 backups do not identify their writer. Do not automatically import, delete, expose, or assign them, even to the draft owner; the previous writer may have been a collaborator. A visible editor warning explains the preserved old copy. If an authorized author wishes to publish the current cloud revision despite a legacy pending copy, they explicitly acknowledge that choice; the old backup remains intact. A pending current-account v2 mirror still blocks publication until synchronized.
- Writer Workspace's private calls use the same authenticated token and discard post-switch callbacks; file import cancels at unmount and checks the original session before processing/applying images. Existing private Storage owner-prefix policy remains authoritative.
- Browser storage is a local recovery mechanism, not encryption or protection against someone with access to browser developer tools or the device. No local user data is discarded by migration. A future explicitly verified recovery flow is needed for unidentified legacy copies.

## QA
- Two baseline browser reproductions with synthetic identities.
- TypeScript and Next.js local build.
- 35 new browser assertions for account/mirror lifecycle with 320/390/1366 px; private view reset, delayed save, final unsent edit recovered on own account, no writes under second identity, legacy text preserved but never rendered in the new session, sign-out and delayed load.
- 33 existing autosave checks, 46 publish/receipt checks including scoped pending mirrors and explicit acknowledgement preserving legacy, 119 chapter board/outline checks, 64 image editor/reader/storage mock checks, 71 DOCX image import and 72 heading navigation/template checks. Total 440 checks after correction (2 additional baseline reproductions).
- No hosted QA or real user data. Database permissions are still authoritative; no claim of production rollout.
