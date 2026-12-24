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
