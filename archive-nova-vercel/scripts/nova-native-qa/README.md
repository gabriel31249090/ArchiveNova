# Native PostgreSQL queue QA

Run on a development machine with Node.js 22+ and sufficient temporary disk and memory:

    npm --prefix scripts/nova-native-qa ci
    npm --prefix scripts/nova-native-qa run test:concurrency

This downloads a pinned embedded PostgreSQL 17 package, starts a new disposable database bound only to 127.0.0.1:55434, creates synthetic roles and a minimal auth.users fixture, applies the four queue migrations, and queues 3,000 synthetic ticket requests over 32 independent PostgreSQL connections. No Supabase credentials, production endpoints, actual users, emails, or passwords are used. It exercises ten batches of 300 reservations, duplicate claim and Auth insert races, expiration while processing, wrong-execution release, FIFO admission, and preservation of a preexisting synthetic row. The poll interval is accelerated between batches by moving synthetic timestamps in the disposable database.

Results on the cloud development environment (Postgres 17.12): 6,175 assertions passed; maximum observed active reservations 300; 300 admitted and 2,700 waiting initially; initial 3,000 queued polls completed in 1.911 s, p50 764 ms/p95 1,741 ms (including pool wait); ten batches completed in 4.555 s. This measures local SQL, not 3,000 concurrent HTTP connections or real Supabase Auth, and does not establish production capacity or free-tier performance. Hosted Auth deployment, realistic network latency, provider quota and end-to-end login tests remain pending.

The platform package needs to hydrate its bundled PostgreSQL library symlinks. The test uses its documented autoRehydrateSymlinks option; no elevated privileges or externally exposed database are needed. Ensure port 55434 is free. The isolated cluster is stopped and its temporary data is disposable.

## Administrator identity regression

Run `npm --prefix scripts/nova-native-qa run test:admin`. A separate disposable PostgreSQL fixture exercises the previous email-based bootstrap and the new protected UUID policy. The test substitutes synthetic addresses and checks 11 assertions including preservation of the existing administrator, no privilege escalation at signup, email changes, owner restrictions and administrator RPC authorization. This is an isolated regression test, not a production migration. For a fresh installation, the malformed dollar-quoted DO block in migration 202609140006 was corrected; existing deployed migration history must not be replayed. The new owner UUID migration intentionally stops if multiple active administrators require a verified selection.

## Full schema from a clean database

Run `npm --prefix scripts/nova-native-qa run test:schema`. The first run applies the 26 migrations in order; the second applies four migrations individually and the remaining 22 as one transaction, mirroring the QA database bootstrap. Minimal auth, storage and scheduling fixtures stand in for Supabase-specific features. pg_cron installation is intentionally stubbed in the isolated fixture; the actual hosted migration uses the real extension. Both runs must yield 67 public tables, 157 public policies and zero public tables without RLS. This proves SQL migration compatibility, not correctness of every policy or remote Auth/Storage/cron integration. Three historical fresh-install blockers were corrected: the calendar's unqualified keyword alias, malformed dollar quoting, and the incompatible schedule_chapter return-type replacement (drop only the old function, no CASCADE, then recreate and grant). Existing production migration history must not be replayed.

### Hosted default-grant regression

Hosted QA advisors identified 98 anonymous-executable SECURITY DEFINER functions. Native inspection identified 71 of those as authenticated-only (including chapter version history). Migration 20261224033600 explicitly removes PUBLIC and anon execution at their exact signatures; existing authenticated permissions remain unchanged. The fixture now reproduces Supabase's observed default function grants and checks both roles for all 71 signatures plus four intended public endpoints (146 assertions per run). With the new migration, 27 migrations pass in order and 23 pass in the grouped remainder transaction. Hosted QA currently has the preceding 26 migrations; the new hardening is not yet applied there or in production.

The schema fixture also creates a synthetic author and five works with distinct visibility/status flags, then executes the metadata projection as anon; four assertions verify only the eligible public work appears and no chapter content is selected. The local API mock `node scripts/nova-queue-qa/seo-public.mjs` checks 20 metadata query/response conditions, including incomplete access metadata. Typecheck and production build with synthetic local configuration passed.

## Distributed abuse defense race

Run `npm --prefix scripts/nova-native-qa run test:rate`. The test reproduces the old count-before-insert race deterministically with two transactions (both accepted at a configured limit of one), then verifies the new transaction lock makes the second wait and reject. Concurrent bursts, deduplication, actor/category isolation, bounded cleanup and RPC grants: 17 assertions passed. This is independent native PostgreSQL QA; the new migration is not yet on the hosted QA database or production. The full-schema runner now passes 28 migrations in sequence and 24 in the grouped remainder.

## Abandoned signup recovery and ETA

Run `npm --prefix scripts/nova-native-qa run test:queue-recovery` (20 assertions). Claimed tickets stay counted for 10 minutes; the next poll can recover an abandoned claim only when its ticket row is not locked by an in-flight Auth transaction. The Auth trigger rejects late or reused claims, no existing account is deleted. ETA is shown only after 10 successful, non-abandoned completions observed over at least 30 seconds; it is approximate. Native 3,000 synthetic request regression (32 connections): 6,175 assertions, 300 active maximum, 2,091 ms initial, p50 836 ms, p95 1,912 ms, 4,873 ms ten batches. Not actual hosted Auth throughput. Total 29 migrations from a clean local fixture.

The full-schema test now executes 31 migrations, including anonymous reader/profile compatibility and staged age guard. It found the actual hosted QA schema denies anon SELECT on private work_subscriptions, while get_work_detail previously tried reading it; and series has no slug column. Fixes retain RLS and use series id as compatibility slug. The staged guard defaults off; 22 local checks per run cover safe public metadata, restricted placeholder labels, direct chapter reads, public profile, search, anonymous reader subscription flag and author's own work access. Still pending hosted validation and comprehensive content-surface review.
