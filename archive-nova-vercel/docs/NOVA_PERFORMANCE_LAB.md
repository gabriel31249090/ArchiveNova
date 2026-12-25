# Archive Nova: initial browser performance lab
Date: 2026-12-25 UTC. Source snapshot: development branch 4364e5d393875d0b60f3186f725b239deca6e9e5. **Local synthetic baseline only, not a Vercel/Supabase capacity result.**

Run `scripts/nova-queue-qa/nova-perf-baseline.cjs` after a normal compiled build with local mock Supabase settings (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3119`, dummy key). Set `NOVA_PERF_RESULT` to a local JSON output path, and optionally `CHROMIUM_EXECUTABLE`. It starts only loopback servers, permits only same local origins/local media, blocks service workers to isolate public navigation, and uses fictional anonymous data. Five pages (landing, explore, classics, appearance, library), two viewports (390, 1366), cleared browser cache and repeat navigation. Appearance mode is toggled twice in each run.

Two builds tested: mascot/surprise flags disabled and enabled. No data or requests sent to the production service. Raw rows in `qa/nova-perf-local-disabled.json` and `qa/nova-perf-local-mascot-enabled.json`.

| Sample (10 views each) | Disabled cold | Disabled warm | Mascot enabled cold | Mascot enabled warm |
|---|---:|---:|---:|---:|
| LCP range, ms | 44–328 | 44–320 | 44–320 | 24–288 |
| Median LCP, ms | 90 | 88 | 106 | 82 |
| Transfer range, KiB | 358–507 | 12–31 | 366–517 | 13–33 |
| Post-forced-GC JS heap, MiB | 3.14–4.00 | 3.14–4.00 | 3.16–4.01 | 3.16–4.02 |
| Max observed layout shift | 0 | 0 | 0 | 0 |
| Max observed long task, ms | 79 | none observed | 159 | none observed |
| Max observed interactions in appearance, ms | 40 | 40 | 40 | 40 |

All 40 local navigations returned HTTP 200. No external requests were observed. Mock API call count per visit was 0–6, unchanged by the mascot flags. Warm cache hits reached 34/35 resources. Cold JS transfer was 267–395 KiB disabled and 268–396 KiB enabled. These are single lab samples, not statistically meaningful before/after latency comparisons. Network timing bytes include browser resource timing, not actual hosted bandwidth. There is no claim of field INP: event timings are sparse observed interactions, no interaction for other routes. The CDP CPU counter resets on some navigations, so deltas are null when unavailable; long tasks provide a separate limited diagnostic. Forced-GC heap values do not represent total browser RAM or prove absence of leaks. CLS only covers this observed interval. Real authenticated payloads, hosted QA, throttled low-end devices, native RAM/CPU, all routes and long repeated navigation remain pending. E02 is partial.

## Resource lifecycle pilot (E03)
With `NOVA_QA_RESOURCE_LIFECYCLE=1`, the existing wallpaper suite instruments actual browser blob creation/revocation with a set of opaque blob URLs (local synthetic media only). In three viewports, 320/390/1366, the test performs three full→off toggles and SPA round trips between appearance and explore. It checks the same document identity (no hard reload masking leaks), three active URLs during video + poster + settings preview, two after disabling video, one in explore (settings preview released), two on returning, and zero after deleting the local media. All 113 suite assertions passed, including the prior visibility, reduced-motion, restricted-media and blocked-storage checks. This confirms cleanup for the wallpaper path only, not every site listener/timer or all image upload flows. E03 remains partial.

## Workspace navigation follow-up
A compiled synthetic authenticated Explore view made 1 direct browser verification and 26 total mock Auth requests with automatic link prefetch enabled. After disabling speculative prefetch for workspace and shared-header navigation links, the same fixture recorded 1 direct and 2 total Auth requests; the explicit Explore→Home navigation worked. The new helper deduplicates only concurrent browser `getUser` verification, never a cached identity. This is a controlled local request-count observation (mock HS256 session/proxy, speculative route traffic), not a real hosted latency promise. Re-run full lab after other final changes. Official Next App Router Link API: https://nextjs.org/docs/app/api-reference/components/link.

## Follow-up after navigation/session changes and connected GLB
Source snapshot 6e673ab1bed937cbca2c1bbd086ed8e5f6c95aac. Same five-route local lab, 390/1366, cold/warm, 40 additional navigations, all HTTP 200; max observed CLS remained 0, no external requests. Feature-enabled build also includes optional appearance copy; the new GLB remains lazy and is not downloaded on these routes. The disabled build excludes appearance copy/surprises and mascot preview flag. Raw rows in `qa/nova-perf-after-disabled.json` and `qa/nova-perf-after-mascot-enabled.json`.

| Cold visit (KiB, 390px) | Before disabled | After disabled | Before enabled | After enabled |
|---|---:|---:|---:|---:|
| Explore transfer | 507 | 323 | 517 | 330 |
| Explore JS transfer | 395 | 245 | 396 | 245 |
| Library transfer | 449 | 339 | 458 | 346 |
| Classics transfer | 439 | 296 | 448 | 305 |
| Landing transfer | 444 | 445 | 453 | 455 |
| Appearance transfer | 358 | 358 | 366 | 368 |

The desktop Explore figures are identical (330/323 KiB after); cold transferred JavaScript is about 38% lower in this controlled lab. This reflects actual browser resource timings, including avoided speculative route downloads, **not** a reduction of compiled bundle size by the same percentage. Other pages vary with viewport/prefetch. After disabled cold/warm LCP medians were 80/100ms (before 90/88ms); enabled 114/100ms (before 106/82ms). These single samples do not establish a latency improvement. Post-GC heap 2.71–4.04 MiB in observed views; cold max long task 83ms enabled (previous sample 159ms, insufficient to claim CPU speedup). Max mock API requests 6 unchanged in anonymous metrics; authenticated Explore background Auth test separately recorded 26→2. Warm transfers 0–24 KiB. E02/E03 remain partial: hosted traffic, physical devices, complete routes, field INP, native CPU/RAM and long sessions still pending.

Final flag-off compiled regression: 10 visitor and 5 appearance-copy checks passed. The original mascot static fallback/lazy loading and local appearance remain accessible. Production untouched.

## Lossless mascot GLB actual HTTP A/B
Two cold, fresh Chromium runs per variant on 1366 desktop and 390 throttled emulation, 8 observations/72 checks. Prior asset 4,998,764 bytes, compact 4,241,288 bytes; actual compressed response body on the same local HTTP server 2,869,385→2,665,639 bytes (7.1% smaller). Throttled click-to-loaded median 16.892→15.763 seconds; after forced GC JS heap increase median 11.77→9.55 MB; no physical device or field speed guarantees. The 3D model remains voluntary, exactly one asset load after click, 15 original animations. Closing keeps some library/asset heap (~7.9 MB above preactivation on compact cases); profile repeated lifecycle separately rather than claiming leak-free. `NOVA_MASCOT_PERFORMANCE_LAB_RESULTS.json`; exact original/compact hashes, script and checks documented in `NOVA_MASCOT_GLB_QA.md`. No external traffic.

## Final ordinary local comparison and stable library header (25 Dec, 07h43 MT)
The same cold/warm sample was rerun after the night changes. The first final run found a regression in anonymous Library: 4 mock calls on cold load vs 2 in previous samples. A targeted normal library fixture confirmed the shared header mounted twice for guests, three times for signed-in viewers and twice more after a legitimate library-state save. Keeping the public navigation shell mounted across loading/content transitions and disabling automatic link prefetch inside LibraryPage preserved the keyed private content and server authorization. Results across 8 baseline/final Chromium views: public-settings reads 20→8 initially; signed-in subset after a state save 20→4. Header identity stable in all four signed-in cases after save in each final engine. 104 directed Chromium/WPE checks, 45 lifecycle +39 settings regressions passed. No change to the state-save or account authorization routines.

| Single lab samples, median | Initial disabled | Before library correction | Latest disabled |
|---|---:|---:|---:|
| Cold transfer KiB | 441.77 | 351.65 | 335.51 |
| Warm transfer KiB | 19.58 | 8.01 | 5.30 |
| Cold LCP ms | 90 | 104 | 90 |
| Warm LCP ms | 88 | 116 | 100 |

All 40 new local navigations returned 200, no external requests, no observed CLS. Guest Library cold mock calls returned from 4 to 2 and transfer 351.6→318.4 KiB at both widths. Latest observed post-GC JS heap 2.77–4.18 MiB; not whole-browser or system RAM. These are bounded diagnostic samples against anonymous mock data, no proof of production latency, capacity, field INP, physical mobile performance or stability. Raw rows `qa/nova-perf-final-before-library.json`, `qa/nova-perf-final-after-library.json` and `NOVA_LIBRARY_HEADER_PERFORMANCE_RESULTS.csv`. Build default-off and TS passed. No hosted calls or cost.
