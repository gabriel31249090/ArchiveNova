# Nova Edges / Nova Legal release checklist

Scope: existing free-tier infrastructure; Nova Scale deferred. Preserve current visual design and functionality. No production deployment before verification.

## Audit
- [x] Map repository and identify database
- [x] Inspect authentication and run security advisor
- [ ] Complete source and migration review
- [ ] Review RLS, privileged RPCs, dependencies and upload paths

## Security
- [x] Stage removal of email-based admin assignment
- [ ] Validate migration in isolated database; preserve existing admin
- [ ] Review SQL injection, XSS, CSRF, IDOR, sessions and uploads
- [ ] Review distributed rate limiting, bot protection and edge DDoS controls
- [ ] Verify logs do not contain secrets or unnecessary personal data

## Legal
- [ ] Draft terms, privacy and content policies for owner review
- [ ] Record explicit versioned consent server-side
- [ ] Disable signup email confirmation only after security and recovery review

## Performance
- [ ] Profile queries and indexes; remove redundant requests
- [ ] Verify public-only cache and PWA behavior
- [ ] Test graceful overload and mobile compatibility

## Release gates
- [ ] Typecheck and build
- [ ] Functional and authorization regression tests
- [ ] Authorized isolated load tests at 1000 and 3000 concurrent users; report errors and latency, not just throughput
- [ ] Validate free-tier quotas and rollback
- [ ] Deploy only validated changes

## Nova Queue — registration-only checkpoint (2026-12-24)
- [x] Signed visitor identity and admission token primitives.
- [x] Add protected POST API, same-origin validation, bounded JSON body, HttpOnly cookies, server-side optional challenge and per-network new-identity rate limits.
- [x] Prevent expiry/re-registration of an in-flight signup ticket; bind completion to execution ID; retain consumed ticket tombstones.
- [x] Isolated PostgreSQL SQL assertions (208) and compiled app HTTP integration assertions (20); TypeScript and build passed on Node 24 with synthetic configuration.
- [ ] Confirm on Node 22 and run independent PostgreSQL connections/concurrent load tests.
- [ ] Integrate real signup and explicit versioned consent; prevent direct Supabase signup bypass.
- [ ] Provide safe recovery of abandoned claims; close UI loop (polling, cancellation, retry), queue-specific error messages and accessible styling.
- [ ] Verify trusted proxy headers, actual free-tier quotas, upstream Auth behavior, IP rate limits, bot protections, and operational monitoring.
- [ ] Test signup, login, recovery, RLS, private cache, legal routes and browser compatibility.
- [ ] Apply migrations only after a validated test environment, rollback and owner release review.

Queue is exclusive to signup, never browsing. Feature flag and DB setting stay off.
No live Auth or production database requests were used during these tests.

## Signup integration checkpoint
- [x] Stage server-side signup with single-use queue reservation, required accepted version, server-stamped consent metadata, and no email confirmation for new server-created accounts.
- [x] Stage original signup form integration behind explicit build/runtime flags, with accessible waiting status/cancellation and no password persistence.
- [x] Reject unsafe client return URLs; open the original registration dialog for direct register links.
- [x] Run compiled API with local Auth/RPC stub (37 assertions); desktop/mobile Chromium form QA (16 assertions); no real accounts.
- [ ] Complete actual Nova Legal text and consent audit/renewal; validate account recovery, especially for unverified email ownership.
- [ ] Test direct Auth signup disablement in isolated environment and verify existing account login; only then coordinate activation in production.
- [ ] Validate actual Auth sign-up/login (including rate limits, duplicate usernames/emails, timeouts), foreign-key constraints, and concurrent requests; no bypass claims yet.

## Anti-bypass checkpoint
- [x] Stage a private BEFORE INSERT guard on auth.users: when queue is enabled, only a claimed, unused server-issued reservation can create an account. Preserve legacy signup while disabled, strip the transient claim marker before persistence, do not trust user-editable metadata.
- [x] Verify in synthetic PostgreSQL that direct insert, forged metadata, wrong execution, replay and malformed IDs are rejected, existing users survive, and the real API passes the claim to the Auth stub. 217 SQL and 39 HTTP assertions; build/typecheck pass.
- [ ] Verify trigger behavior on an isolated full Supabase Auth instance (not simply a synthetic table), validate actual profile creation, Auth error mapping, login, and deployment order; disable direct signup only after those gates pass. No migration applied to production.

## Nova Legal draft checkpoint
- [~] Draft terms, privacy, copyright/content, minor safety, and cookie sections in original visual style. Route /legal is draft-preview-only, not publicly available by default. Added an explicit server flag requiring reviewed legal content before new signup activation.
- [x] Compile and test draft route in local Chromium (desktop, mobile); production-default route returns 404. 8 draft-preview assertions.
- [ ] Confirm responsible legal/controller identity, public reporting/privacy contact for visitors, real vendors/region/retention, legal bases, recovery process, notices and deletion rights. Do not publish incomplete text as an effective legal policy.
- [ ] Audit age-appropriate protections before launch: current profiles have no verified age field and hide_explicit is a preference, not access control. Adult content protection requires actual server-side enforcement; review scope and obligations under LGPD, Law 15.211/2025, and Decree 12.880/2026. Avoid claiming compliance based only on a checkbox or draft.

- [~] Owner chose the public report/privacy contact. The draft supports NOVA_LEGAL_CONTACT_EMAIL; configure the agreed address only in the intended environment. Confirm controller identity and validate that visitors can reach the contact before launch.

## Reader offline privacy
- [x] Remove automatic persistence of authenticated work payloads. Old v1 reader copies can contain private chapters/series and account flags; purge that namespace (not the Writer's drafts). Invalidate its obsolete page cache.
- [x] Save only explicit public, published, GENERAL/TEEN work snapshots; omit drafts, scheduled chapters, private series and account flags. Use a 24-hour local expiry, clear on application open and never override a server denial/missing response with offline data.
- [x] 46 isolated snapshot assertions and 13 compiled Chromium reader assertions (synthetic public/private and denial/transport failure); no live data. Existing Writer draft storage preserved by the tested purge. Full airplane-mode navigation remains to be validated, and an offline copy cannot receive a later privacy change until reconnection/expiry.
- [x] Validate configurable public privacy email with a synthetic mailto address in desktop/mobile draft preview (10 legal preview assertions, no email sent). Build/typecheck passed.

## Native PostgreSQL concurrency checkpoint
- [x] Run 3,000 synthetic poll requests through 32 independent PostgreSQL 17.12 connections; 6,175 assertions passed. 300 admitted, 2,700 waiting, ten batches processed, maximum observed in-flight/reserved 300, replay and wrong-release rejected. Initial poll p50 764 ms/p95 1,741 ms in local pool; total synthetic run 4.555 s. No real Supabase Auth or HTTP load; production capability still unverified.
- [~] Official free-tier constraints reviewed: Supabase Free 500 MB database, 50k MAU, 5 GB uncached + 5 GB cached egress, 2 active projects; Vercel default function request/response 4.5 MB. Sources: https://supabase.com/pricing and https://vercel.com/docs/functions/limitations. Actual project hosting limits and optional services remain to validate.
- [ ] Separate hosted Auth QA project not created because free-project quota exhausted. Do not pause another project or purchase services without explicit current authorization; continue isolated QA.

## Import guard checkpoint
- [x] Enforce same origin and true streamed multipart size, even if Content-Length is absent or inaccurate. Limit input to 4 MiB and full request/response to 4.4 MB (below Vercel's default 4.5 MB cap); align three editor imports. Fail closed on invalid formats; require actual auth/rate limit, private/no-store responses, and avoid raw parser error logs.
- [x] Validate DOCX archive entry count, path, actual expanded sizes and structure before parsing, avoid reading linked images, cap PDF page count and preserve the PDF package/worker in Next build. The previous built PDF route failed to load its worker; local compiled PDF regression now passes. Parser sandboxing and deployment-level adversarial resource tests remain pending.
- [x] 16 isolated guard and 23 compiled API assertions passed against local synthetic Auth stub, including valid TXT/HTML/DOCX/PDF, malformed/oversize and rate-limit paths. Production untouched. Pin dependencies and root lock file.

## Waiting-room UI checkpoint — 25 Dec
- [x] Dedicated registration-only waiting room, server-provided position and approximate ETA, explicit pause/retry/creation phases, accessible status and cancel/focus restoration. 312 local Chromium/WebKit assertions and 572 signup regressions passed. Code is intended for the development branch only; real hosted registration and capacity remain unverified.

## Queue interface and identity lifecycle checkpoint — 25 Dec 04h19 MT
- [x] Completed local Queue interface states (verification, editable registration details, waiting/paused/retry/cancel/creation and admin sample controls), including 452 challenge-interface checks, 156 populated admin checks, 21 old admin, 884 queue-on regressions and 940 default-off public/legacy regressions. All synthetic, Chromium/WPE. The automatic position UI updates passed the existing clock-controlled waiting-room test in both engines.
- [x] 108 isolated assertions on normal synthetic token/visitor lifecycle: standard HMAC-SHA256, UUID identity, expiration and missing-secret config rejection. Existing verifier module passed 41 fixture-only validation checks after re-run. These validate code, not hosted Auth, bot mitigation or capacity.
- [~] Real QA widget configuration, hosted capacity/Auth, approved effective legal documents and physical-device validation remain pending. Do not activate flags or production changes.
