# Nova Queue: isolated QA

From archive-nova-vercel, install the application dependencies, build with fake
Supabase URLs/keys as in CI, then run:

    npm --prefix scripts/nova-queue-qa install
    npm --prefix scripts/nova-queue-qa run test:sql
    npm --prefix scripts/nova-queue-qa run test:api

The tests use a fresh in-memory PostgreSQL (PGlite), synthetic UUIDs and a local
HTTP RPC stub. The API test starts the compiled application on 127.0.0.1:3100
and its stub on 3101; the ports must be free. It does not contact production
Supabase or register real users. The SQL test does not simulate multiple real
Postgres connections. The 208 SQL assertions and 20 HTTP assertions are not load
test evidence; the target of 300 concurrent signups remains unverified.

The migration intentionally does not reclaim claimed reservations just because
their original admission expired: that could admit excess signups if the
upstream call still runs. A failed release will require an audited stale-claim
recovery procedure before enablement. Finished tickets are retained as
tombstones for 25 hours, longer than their visitor cookie's lifetime.
The public API requires same-origin requests and uses HttpOnly cookies; it
must remain disabled until real signup, anti-bypass, bot/abuse protections,
and legal consent are integrated and tested.
