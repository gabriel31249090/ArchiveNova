# Collaboration consent, private draft lists and viewer-safe actions

Scope: native isolated PostgreSQL and compiled local browser with synthetic users,
drafts and proposed contributions. No real manuscript, invite, deployment or
production change.

## Before
- Work and draft studio screens retained the previous viewer's contribution text,
  unsent form and draft list after account switch. Draft review action completion
  could show a stale invitation toast to the new account.
- Work and draft invite RPCs allowed repeat notification spam and invites to a
  blocked recipient. Direct work-collaborator owner writes could set ACCEPTED
  without the recipient responding. Draft respond could change a previously
  declined invitation back to accepted without a new invitation.
- A refused invitation still exposed a draft's later renamed title/updated date.
  A blocked pending work invitation disclosed its current private title.

## Corrected
- Work collaboration and draft studio use viewer/route-scoped authorized
  payloads. Editors, form values and confirmation dialog are keyed to the viewer
  and work route. Same-account refresh retains current state until result;
  previous-account write/refresh/accept/merge completion cannot modify the new
  view. Private draft review reads retain existing guards; write callbacks also
  verify current identity/route.
- Invitation RPCs use the same unordered pair lock as block operations, require
  the correct active owner and active unblocked recipient, normalize optional
  leading @; identical pending/accepted request is idempotent with no repeated
  notification or quota consumption. New invitations enforce 20/hour sender and
  6/hour sender-recipient across work/draft. Explicit role changes return to
  pending and require new acceptance. Direct work collaborator insert/update
  capability is removed; owner delete remains allowed for explicit revocation.
- Responses allow only pending to change state; identical replay is harmless.
  Blocking prevents a pending acceptance, but recipient may decline. Existing
  accepted relationships are not automatically revoked by blocking; deliberate
  collaborator management remains an explicit workflow. The private title of a
  declined draft is replaced by "Convite recusado"; timestamp is invitation
  response time rather than current draft update, and owner details omitted.
  Pending blocked items and invitation alerts no longer reveal work/draft data.
  Accepted valid alerts remain; contribution and moderation semantics unchanged.
- Mobile collaboration studio shortened header and separated title/meta/actions;
  buttons use theme colors and are at least 44px high. Empty states and declined
  state visible without leaked titles.

## Evidence
- 80 native source migrations, 69 public RLS tables, 162 policies, no public table
  without RLS. Legacy synthetic fixture and post-correction assertions cover
  duplicate invites, both block directions, direct consent bypass, role change,
  rejected response replay, old title masking, alert eligibility and pair quota.
  Seven two-connection assertions cover duplicate work/draft invite and
  block-first serialization. The existing chapter notice fixture now includes
  an actual pending collaboration relation rather than an orphan invitation alert.
- Browser before: 2 work hub +1 studio +1 draft review mutation. After: 21 work hub,
  19 studio (+1 automated axe check on final compact layout), 14 draft review
  mutation, 30 existing draft review denial/focus/late response, 90 public-list,
  20 inbox and 27 feed regressions. Final build and TypeScript passed. Mobile
  screenshots at 320/390/1366 reviewed on local Chromium; physical devices,
  actual hosted Auth/RLS and production rollout remain pending.
