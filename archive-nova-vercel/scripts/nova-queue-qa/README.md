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

For UI testing, build with `NEXT_PUBLIC_NOVA_SIGNUP_ENABLED=true` and
`NEXT_PUBLIC_NOVA_LEGAL_VERSION=qa-draft-only` (only synthetic test builds).
Install Chromium via Playwright or specify `CHROMIUM_EXECUTABLE`. Then run
`npm --prefix scripts/nova-queue-qa run test:ui`. This opens port 3102, uses
browser request interception to avoid real Supabase calls, and checks the
actual /explore?auth=register entry on desktop and mobile viewports. Set
`NOVA_QA_SCREENSHOTS` to an existing folder if screenshots are wanted.

The signup endpoint is additionally exercised against the local stub:
no reservation, missing/stale consent, cross-origin submission, successful
synthetic createUser, replay and unavailable username. It never creates
a real Auth user. The new UI/API is disabled by default; enabling it before
the real legal page, approved Auth settings, and anti-bypass validation would
be incorrect.

The expanded SQL/HTTP tests also install the signup guard on a synthetic
auth.users table, verify legitimate claims, reject malformed/wrong/replayed
claims and confirm the server-only marker is stripped before storage. This
is not a real Supabase Auth deployment. Currently 217 SQL and 39 HTTP assertions.

Run `npm --prefix scripts/nova-queue-qa run test:legal` after building
locally. Chromium verifies that the legal draft is not available by default,
becomes available with its preview environment flag, and fits desktop and
mobile viewports. No publication or actual legal acceptance is tested.

Reader privacy regression:
- `npm --prefix scripts/nova-queue-qa run test:offline` exercises the TS snapshot policy in Node 22+ (46 assertions).
- For browser checks, build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3105` and a synthetic key, then run `npm --prefix scripts/nova-queue-qa run test:offline-reader` with Chromium installed. This starts the app on 3104 and a local stub on 3105. It checks actual reader local storage and fallback (13 assertions), not full airplane-mode navigation.

Document import:
- `npm --prefix scripts/nova-queue-qa run test:import-guard` tests the real body stream cap (including missing or false length), multipart parsing, DOCX entry limits and malformed archive rejection.
- Build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3107` and synthetic key, then run `npm --prefix scripts/nova-queue-qa run test:import-api`. The local stub at 3107 returns a synthetic user and rate-limit results; Next runs on 3106. It verifies same-origin/unauthenticated rejection, valid TXT/HTML/DOCX/PDF conversions, signature/size rejection, no-store, and 429. No actual Supabase or real documents are used.

Session caching: `node session-cache.mjs` (26 decisions and headers), `node session-cache-api.mjs` (35 real HTTP route checks with synthetic Auth). Includes a session refresh and Set-Cookie alongside private/no-store headers, anonymous browsing without an Auth round trip, and all four export formats with owner authorization and private headers. The mock contains synthetic manuscripts only. Auth callback (31), recovery (18), and queue (39) HTTP regressions also pass. Full provider session/revocation and hosted CDN behavior are still to be tested.

Queue abandoned-claim recovery/estimated wait: the PGlite-backed HTTP integration passed 41 checks, including no estimate before observed completion data and a valid estimate after synthetic successes; UI passed 18 desktop/mobile checks for accessible wait status/ETA. The real Supabase project and production signup capacity still require end-to-end validation.

XSS: `CHROMIUM_EXECUTABLE=/tmp/chromium node story-xss.mjs` exercises 69 assertions for synthetic markup, malicious URL schemes, active elements, CSS, allowed formatting and all known story HTML render surfaces, including beta readers and Writer XP previews. Actual public reader PWA mock (17 browser assertions) confirms no marker execution or caching of unsafe markup, and import API regression 23. Build and typecheck pass. Build the local reader mock with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3105 and import mock with :3107 to match the compiled public URL. No external attack or production access.

Bounded availability: `node bounded-availability.mjs` (local loopback only, 114 requests, max 8 concurrent, hard cap 160, abort on 5xx). Repeated polls caused 40 database calls before the process-local throttle and 0 afterward, with distributed DB enforcement retained. 15 checks pass, including 27 quota refusals and safe three-reservation limit. Unit tests `node isolate-throttle.mjs` (10) and preview isolation `node qa-preview-config.mjs` (11); 43 queue mock HTTP and 63 actual local GoTrue tests passed again. No external DDoS.
