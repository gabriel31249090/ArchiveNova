# Nova Profile Media — isolated QA, 24 December 2026

Status: implementation verified in local PostgreSQL, real Sharp encoder and mocked Next.js/Chromium UI; **hosted Supabase Storage/Auth not yet validated**. Both flags default false; never activate on production before rollback and hosted free QA.

- Private dedicated bucket, 1 MiB normalized WebP object limit; no direct browser writes. Only the authenticated owner can start an upload; service role binds atomically, verified paths and current manifest.
- PNG/JPEG/static WebP plus structurally inspected GIF, max 4 MiB input, 60 frames / ten seconds / total decoded pixel cap. GIF re-encoded into bounded animated WebP plus static WebP poster. No raw originals, arbitrary video, SVG or embedded external resources.
- Static poster ≤192 KiB and animation ≤1 MiB; user must explicitly request playback. Reduced motion, data saver, hidden tab and out-of-view pause. Private no-store endpoint validates current path and encoded output; visitor only sees currently authorized assets.
- RLS denies blocked users in both directions, suspended owners, unbound and obsolete assets. Moderation lock persists through replacement/removal; staff hide/restore audit; permission booleans also suppress legacy external URLs in public profile while feature enabled.
- Settings preserve existing URL inputs. Uploaded media takes precedence; removal restores prior URL unless moderated. New UI has explicit upload and status.
- Quota 4 requests / ten minutes and bounded orphan count. A lost bind response is checked against the database before cleanup; old orphan cleanup after ambiguous success is still pending, do not delete blindly.
- Fixed separate mobile layout issue: profile label no longer under banner; six statistic cells fit an even grid with smaller spacing.

Verified:
1. 65 migrations and full native PostgreSQL QA sequence, including profile media ownership / anonymous media / both block directions / suspension / replacement / rate / staff privilege / persistent moderation and legacy avatar gate; transaction rolled back.
2. 39 independent raster, GIF and animated WebP validation checks.
3. Full Next build and TypeScript passed with fictional Supabase config.
4. 60 HTTP/API and Chromium mock assertions; owner settings upload only after click; anonymous poster vs animation, blocked/moderated READ, cross-origin, MIME, bounded bytes, quota, failed/ambiguous binding, deletion and 320/390/1366 px. UI reduced motion switches to static poster. Taxonomy author cards batch one bounded authorization query, use only authorized static posters and suppress legacy images if denied; no animation request. Screens checked at 390/1366.
5. Production unchanged, no real user data and no additional cost.

Remaining: hosted QA migration + realistic storage/auth, browser coverage of dark mode/physical devices and data saver/offscreen, audit remaining legacy profile URL values returned by existing public RPCs, individual media report/moderation UI and bounded orphan sweep. No general video profile upload. 
