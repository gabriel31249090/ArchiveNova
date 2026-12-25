# Profile activity, blocked accounts and discovery privacy

Scope: isolated synthetic PostgreSQL and compiled local browser. No real profiles,
private books, payment identifiers or actual transfers used. Hosted QA and production
untouched; no paid services. Roll out migrations with the matching client build;
new block manager flag defaults to false.

## Calendar and support
- Before: the public contribution calendar counted private drafts, follower-only
  posts and contributions to inaccessible works, including for blocked viewers.
  Enabled creator support rows could expose payment/link data to blocked or
  suspended identities. Four defects reproduced in a rollback-only fixture.
- Calendar now derives 365 daily totals from works/posts the viewer can access;
  other viewers see published public work only and follower posts only with a
  real follow relationship. Hidden/deleted/future activity excluded; blocked and
  inactive profiles return an empty array. Author's own permitted activity kept.
- Support uses existing two-way identity visibility + active status for other
  viewers; owners retain access to their own values. Public profile queries only
  the enabled flag, not payment data.
- Profile, media manifest and support clear data on account/route transitions and
  discard delayed results. The QR image is tied to the current recipient and
  amount; a previously generated code cannot be rendered for another recipient.

## Block manager
- New private list at /settings/blocks, shows only the accounts blocked **by**
  the current account, not accounts that blocked them. Inactive targets have no
  public identity but their block can be removed. 50 entries/page; owner argument
  must match the JWT. Changes use an idempotent desired state with the same pair
  lock as existing social operations, no accidental re-block on retry.
- Confirmation, pagination, offline retry and account switch handled; unpublished
  route returns 404 when flag off. Explicit unblock does not restore following.

## Taxonomy
- Existing card view already filtered inaccessible work cards with can_read_work.
  However, counts, related tags, suggestions and sidebar fandoms could still be
  calculated from work that the viewer could not see. Reproduced local legacy
  fixtures for public/blocked/adult/draft combinations.
- One eligible work set supplies cards, totals, author/list links and suggestions.
  Public site totals and sitemap remain global anonymous public catalog results,
  not personalized by blocks. Private relationship associations and inactive author
  activity excluded. Staged age guard is not enabled in hosted environments.
- Existing API response shapes retained. Global publicly-defined taxonomy labels
  are not confidential; the private work associations/counts are not disclosed.
- New internal views have no client grants. SEO uses the existing anonymous
  publishable key; no service-role credential exposed.

## Verification
- 77 source migrations passed on native local Postgres, 69 public tables, 162
  policies, zero public tables without RLS. Calendar and support before/after,
  private blocked-list permissions and pagination, 4 two-connection idempotence
  race checks, taxonomy guest/blocked/inactive/age guard and guard-off behavior,
  related associations/search/sidebar/stats/sitemap passed.
- Existing migration suite and synthetic fixtures ran again. Full hosted rollout,
  native mobile-device verification and production capacity remain pending.
- Compiled local Chromium: 34 block-management assertions (320/390/1366,
  long names, inactive entries, cancellation, explicit unblock, pagination,
  account switch, delayed response, malformed payload retry); 3 automated
  accessibility scans with no violations in the block manager. Mobile full-page
  screenshot inspected and spacing/pagination refined. Enabled browser: 29
  profile/support/media session assertions and 90 discovery shelf regressions.
  Disabled build: 3 block-route, 25 profile/support and 6 discovery checks.
  Both builds/types passed. Existing visitors 229 and support/SAC 52 regressions
  passed earlier in this iteration. Real hosted authorization/load still untested.

## Viewer-aware fandom lists and saved search completion
The original active-fandom request ran once on the landing page, modern Explore
and legacy login route, so the list persisted after switching accounts. Three
synthetic before checks reproduced that behavior. All three now share an
abortable viewer-aware hook, reusing the in-flight verified Auth lookup. On
account/logout, old lists are cleared immediately and delayed results rejected.
The global public stats still load independently. Explore resets its page and
ignores save/delete completion (including a stale error) from an older session.
24 browser assertions passed, covering all three routes, normal switch/logout,
delayed response, delayed save refresh and delayed deletion error; 8 modern and
7 legacy search request regressions passed. Compiled local build and TypeScript
passed. No hosted account or payment activity.
