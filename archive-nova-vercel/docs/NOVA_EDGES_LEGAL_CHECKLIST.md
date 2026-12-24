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
