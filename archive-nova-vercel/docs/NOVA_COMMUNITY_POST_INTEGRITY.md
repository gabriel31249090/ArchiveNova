# Community post, poll, likes and mobile integrity

2026-12-24 — development branch and disposable local PostgreSQL, no production change.

## Findings and correction
- Reproduced direct post author counter tampering, duplicate poll options, incorrect duplicate-retry errors, arbitrary external image URL acceptance for a followers-only post.
- Revoke direct client mutation of posts and likes; preserve existing reads, post composer RPC, polls, comments, and audited admin hide. Do not modify historical posts or image URLs.
- Exact post retries within 30 seconds return one ID; preserve original 5 new posts/5 minutes threshold at the actual insert trigger, without body-only fingerprints. Distinct options, nonempty question, bounded content and actual uploaded media objects in caller-owned folders are checked in RPC.
- New follower-only images require private storage route; when private media is disabled, composer blocks those image uploads before network transfer. Public legacy upload URL is supported for the two known Archive Nova Supabase project domains, owned folder and existing object only. If an additional domain/project is intentionally introduced, update allowed origins separately. Existing public images are not made private retroactively; legacy-media migration and risk review remain outstanding. This is not a storage-content/malware scan.
- Same actor/post like toggles serialize, only new likes consume a 30/minute quota, and removal remains available without revealing content that became hidden. Respect post visibility and social pair lock.
- Composer preserves input on failure and reuses staged uploaded URLs on retry with unchanged files; no speculative deletion after ambiguous submission. Orphan-media lifecycle review remains pending.
- Feed ignores late requests when mode or account changes; account changes clear cached comments/drafts (code review, full hosted Auth regression outstanding). Guard concurrent clicks and submission. Comment panel remains open and refreshes the actual list after posting, preventing stale/closed panel.
- Accessible labels/pressed/expanded state plus 44 CSS-pixel mobile controls, wrapping long posts and poll text, and stable post link anchors. External clipboard failure is not reported as successful. Full direct hash navigation to posts outside the current feed still requires separate routing.

## Evidence
- Native fixture: all 58 migrations sequential/grouped, 67 public tables/160 public policies and zero RLS gaps. Synthetic rollback verifies valid post and poll, exact retry, distinct invalid cases, private-media object ownership, original quota, direct counter/write denial, reader like/comment/vote, private/hidden denial and moderation.
- Four simultaneous identical create requests return one post and quota event with two poll options. Four simultaneous toggles balance to zero likes. Both migration modes.
- The test uses local storage metadata fixtures; the real hosted storage/API and actual login still require validated QA. No real post, user or uploaded image created in hosted QA or production.
- Compiled TypeScript/Next.js passed. 62 Chromium local mock assertions at 320/390/430/1366px: duplicate poll options, submission/rate limit, double-click like/comment guards, comment panel stays expanded and updates, no unauthorized public follower upload, no horizontal overflow, 44px touch targets. Actual screenshots captured and inspected.
- With the private-media feature flag enabled only in a separate local build, 16 additional Chromium assertions on mobile/desktop verified upload path, follower publication and private media URL rendering. Restore normal local flags afterwards; no hosted setting modified.
