# Nova Edges: integrity of reader analytics

Local QA, 24 December 2026. Production and the isolated hosted QA database
were not modified.

## Problems and changes

The former server route wrote the supplied work/chapter IDs using privileged
credentials. The isolated database reproduced a cross-work chapter hit, a
draft chapter hit, and a private work count without a visibility check.
The two reader analytics requests also used an untrusted forwarding header.

- A service-only RPC validates the work, verified viewer identity, active
  creator/reader, visibility, staged age guard, published chapter and the
  chapter/work relation. A compound FK also protects privileged insert paths.
  Historical mismatches cause the migration to stop; no data is rewritten.
- A hashed network bucket limits analytics to 240 calls per minute, including
  duplicates and inaccessible targets. Untrusted forwarding headers are
  ignored; only the Vercel-provided header is considered on Vercel. Unknown
  networks share a conservative bucket. Rate records are private and expire
  from the table on subsequent requests after the short retention window.
  This is not an IP ban, login limit, or DDoS protection. A very busy shared
  network may lose nonessential analytics, not access to the reader.
- Preserve the existing daily work/chapter deduplication and creator metrics.
  The reader now sends one analytics request per chapter instead of two.
  The RPC records both counters atomically. The older work-only endpoint
  still functions. Both routes reject cross-origin POST and return a uniform
  204 for allowed, denied, duplicate, throttled or failed analytics.
  Raw IPs, user agents, referrer paths, and provider errors are not logged
  or stored; only daily visitor/network hashes and referrer hostname are used.
  Legacy daily hashes may differ for some visitors after the trusted-header
  migration, so the transition day's counts are not strictly comparable.

## Tests and rollout

All 50 migrations passed sequentially and grouped in native PostgreSQL with
synthetic platform stubs: 67 public tables, 157 public policies, no unprotected
public table. The rollback fixture validates visibility, deduplication,
published-only checks, foreign key, work-counter correctness, creator
analytics, rate cap, age guard and service-only execution. The three legacy
defects were reproduced before applying the correction.

34 compiled HTTP/Chromium checks passed against a fixture backend, including
verified synthetic session ID versus spoofed headers, no cross-origin write,
uniform failure response, sanitized referrer and reduction from two reader
requests to one. This is not a hosted PostgREST or billing-capacity test.
TypeScript/build passed. Before release, verify historic rows, enable only the
isolated QA migration, rerun the rollback fixture and validate actual
PostgREST and ordinary reader navigation. Migration must precede release of
the application route. Keep the existing HIT_HASH_SALT confidential.

17 additional Chromium reader/offline-privacy regression checks passed.
