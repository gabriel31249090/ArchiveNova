# Notification privacy, preferences and mobile usability

Local PostgreSQL test data and simulated local browser sessions only. Production,
hosted QA and actual email delivery unchanged.

## Notification center
- Before: historic notification text remained after switching accounts, and
  delayed mark-as-read could cause navigation for the previous viewer.
- Scoped feed to the current account/filter, cancel old requests, verify current
  identity before marking, suppress stale completion/navigation, no guest RPC.
  1 baseline and 20 corrected assertions; 27 feed/90 public-list regressions.

## Preferences
- Before: stale preference form survived account switching. A synthetic save
  attempted to use account B's session with A's stored owner field and values;
  the fixture correctly denied the write and B was not modified. This is a
  stale UI/attempted cross-account write, not a successful RLS bypass.
- Fetch only the allowed preference columns; bind saved payload to the verified
  current account; parse only supported values; clear old form and pending
  writes on account transition; prevent saving if the read failed. Generic
  errors, retry, and in-progress disabling. Email digest wording explicitly says
  delivery is not active yet, no emails sent.
- 5 before assertions, 27 after at 320/390/1366 px (including one automated WCAG
  axe scan without violations), account switch/logout, delayed read/write and
  real form submit against an isolated fixture; 20 inbox regressions. Mobile
  rendering was inspected; theme-accent checkbox, shorter header, compact rows,
  submit button visible above dock at 390 × 900; no features removed.

## Social alerts at database layer
- Prior chapter notification gate remains unchanged. Old social notification
  rows could disclose a blocked or suspended actor, a new title of a work since
  made private, or hidden comment metadata. The previous feed and direct RLS
  did not filter those categories; reproduced in a rollback-only fixture.
- Consistent viewer-only private helper for social alert types KUDOS, COMMENT,
  COMMENT_REPLY, NEW_FOLLOWER and the existing NEW_CHAPTER; validates active
  actor/recipient, two-way blocks, readable work and visible published comment.
  Feed, unread count, direct RLS and mark-one/all share the rule. Rows are kept,
  and restored permissions can make historical alerts visible. Moderation and
  collaboration alert semantics deliberately left unchanged (may legitimately
  refer to private material). Their separate invitation/privacy review remains.
- 79 migrations on native local PostgreSQL, 69 public tables, 162 RLS policies,
  zero unprotected. Before/after synthetic transactions cover blocked both
  directions, suspended actor, withdrawn work/comment, legitimate moderation
  and comment, mark one/all, restoring rows, other account and anonymous grants.
  Actual hosted rollout and real-device accessibility not tested.
