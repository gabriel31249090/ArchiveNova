# Nova Edges: comment thread integrity

Local native PostgreSQL regression, 2026-12-24. No hosted mutation.

## Finding and fix
Three defects reproduced with synthetic accounts before the migration: a reader
could attach a reply to a different chapter, move their own comment between
chapters, and directly choose the moderation status of a new post comment.
The application already sends only the content, author and target identifiers.

Migration 20261224133000:
- Restricts client inserts to the existing fields and edits to the author's body.
  Moderation status, IDs, parent links and timestamps cannot be modified directly.
- Enforces same-chapter/same-post reply references and disallows self-parenting.
  Existing data is never silently edited; a mismatched historical row stops the
  migration. Before any deployment, count legacy mismatches/self-references and
  review remediation separately.
- Checks that new replies have a visible parent in the same thread, and that
  the work/chapter or post supports commenting. Blank text is denied.
- Edits share the existing serialized rate-limit buckets with new comments.
  Moderators retain the existing audited RPC; ordinary users cannot edit other
  authors' or hidden comments. The original creator reply RPC still works.

## Evidence
The pre-migration local reproduction and the post-migration rollback fixture
passed. All 49 migrations were exercised both sequentially and grouped, with
67 public tables, 157 public policies and no public table without RLS.
The fixture tests legitimate comments/replies/edits, cross-thread and hidden
parents, spoofed author/status/timestamp, draft/closed targets, suspended
accounts, unchanged other-user text, original creator reply and moderation
audit, and rejection of excess edits without persisting the rejected text.
The older grant audit now checks the narrower column-level grant instead of
requiring an unnecessarily broad table privilege.

This is an isolated database regression using synthetic platform schemas, not
a hosted PostgREST/browser test. No change to production or the hosted QA DB.
Before release, check legacy data, run the rollback fixture in the isolated
hosted database and exercise the actual reader/post UI with disposable accounts.
