# Recommendation and home-resume privacy

Native PostgreSQL before/after fixtures, compiled local browser and fictional
identities only. Production and hosted QA unchanged.

## Reproduced before
1. A bookmark/library entry in a work since made private still influenced
   recommendations when its author subsequently added a matching tag. The feed
   therefore inferred a new association the reader could no longer access.
2. The home resume RPC returned a chapter ID after the author withdrew that
   chapter, even though the direct reading-history policy already hid it.
3. Home's library count included no-longer-readable books.
4. Browser feed retained the prior account's recommendation/reason after an
   account change; initial bookmark state also was not normalized.

## Corrected
- Private internal readable-work/history views use the current viewer's identity,
  active creator, status, visibility, blocks and staged age guard. Own permitted
  reading history remains available. Only currently readable bookmarks and
  library/history rows contribute to recommendation weighting; historical private
  rows are not deleted. All three public feed candidate modes use the same
  catalog gate as taxonomy rather than any staff-only privilege.
- Home library count and continue-reading links use the same readable inputs.
  Withdrawn chapters stop appearing as resume destinations; republishing restores
  access without losing the reader's saved data.
- Feed reuses the account/route-scoped authorized list hook, with cancel and stale
  result protection. Bookmark state and updates follow the active account.
- Mobile feed header and cards are compact; the reason and metadata remain
  readable and the bookmark hit target remains at least 44 CSS pixels. Added
  focus-indicator style and reduced-motion fallback for loading placeholder.

## Verification
78 source migrations on native PostgreSQL, 69 RLS-enabled public tables,
162 policies, no unprotected public tables. Rollback-only fixtures reproduce
all three database issues and then verify hidden interest removal, chapter
publication/restoration, saved row retention, all feed modes, blocked and guest
behavior. Local compiled enabled build, TypeScript, legacy fixture with two
browser before assertions, 90 shelf/taxonomy regression assertions and 18 shared
home/sidebar/header lifecycle assertions (one direct Auth verification on Explore,
two upstream fixture requests).
Final 27 browser assertions at 320, 390 and 1366 px include actual session
switch, logout, delayed response/bookmark update, recipient-specific bookmark
state, mobile first-card top below 450 CSS pixels, overflow and an automated
WCAG axe scan without violations. Full mobile screenshots before/after checked:
the entire first book card is now visible above the dock on the 390 × 900 and
320 × 900 fixtures. This is local synthetic UI coverage only, not a real
smartphone performance or accessibility certification.
