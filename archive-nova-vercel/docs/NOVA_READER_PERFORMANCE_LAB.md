# Reader Pro — local performance lab (related shelf)

Same development code and settings, only the discovery shelf flag differs. Chromium on the cloud, fictional guest long public chapter and eight fictional related books. No production traffic or real accounts. Three cold/warm navigation pairs at each viewport; mobile 390 px uses 4× CPU throttling, 120 ms latency, 1.6 Mbps down and 750 kbps up. Desktop 1366 px unthrottled. Cold clears browser cache; warm keeps it (median 19 cache hits). Timing values are local measurements, not field Core Web Vitals or physical device capacity.

## Initial load, median (n=3 in each mode)

| View | Flag | Ready cold / warm (ms) | LCP cold / warm (ms) | Transfer cold (KiB) | JS cold (KiB) | JS heap after GC cold (MiB) | Browser PSS cold (MiB) |
|---|---|---:|---:|---:|---:|---:|---:|
| 390 | off | 3379 / 1233 | 3108 / 976 | 411.9 | 309.9 | 4.64 | 237.0 |
| 390 | on, closed | 3340 / 1311 | 3096 / 1028 | 411.6 | 309.6 | 4.66 | 237.4 |
| 1366 | off | 202 / 139 | 176 / 148 | 412.2 | 309.9 | 4.58 | 235.4 |
| 1366 | on, closed | 174 / 134 | 180 / 148 | 411.9 | 309.6 | 4.60 | 237.1 |

All 24 loads: no related-works request before interaction, median 14 fixture HTTP requests in each mode, CLS 0 in the lab and zero external service use. Initial transferred bytes nearly equal; differences in timing are too small/noisy to claim a speedup. Renderer task timings varied greatly across navigation/process resets; do not assert CPU improvement. Browser PSS sums proportional memory from the Chromium process tree, not physical phone RAM or full-system RAM. JS heap is after a forced GC; it is not the entire browser.

## Explicit open/close, eight iterations per viewport (first pass)
After warming the lazy component, each explicit open requests public related rows once, switching list/3D makes no duplicate related request, and closing removes all panel DOM. Mobile median open 240.5 ms; desktop median 50 ms. Post-GC node and listener deltas were zero in every cycle. JS heap grew around 0.58 MiB in both runs; performance timing/event collection itself may retain objects. Extended testing clears those diagnostic buffers and repeats 24 cycles per viewport before interpreting the growth. No claim of zero memory leak from eight iterations.

## Extended 24 cycles per viewport
Cleared diagnostic resource timings, marks, measures and event/long-task arrays after the warm-up and after each cycle. Ran 48 open/close cycles and 12 additional navigation samples (218 lab assertions). DOM node and JS listener deltas were zero in every post-GC cycle. No additional related query on switching views. Median explicit open 233.5 ms (throttled mobile) and 47 ms (desktop).

| Width | Heap change at cycles 1 / 8 / 16 / 24 | Browser PSS range across 24 cycles |
|---|---:|---:|
| 390 | +0.25 / +0.55 / +0.72 / +0.79 MiB | 235.0–240.8 MiB |
| 1366 | +0.23 / +0.57 / +0.72 / +0.78 MiB | 247.6–257.1 MiB |

Heap growth decelerated but did not return to its exact initial post-GC baseline; continue profiling retained React/runtime/network objects on longer sessions. These results rule out accumulating mounted panel nodes/listeners in this scenario, not all memory leaks. PSS varies with browser process lifetime and cache; do not extrapolate to a physical device.

Reproduce using the same build flags except `NEXT_PUBLIC_NOVA_DISCOVERY_SHELVES`, then run `CHROMIUM_EXECUTABLE=/path/to/chromium NOVA_PERF_RESULT=/tmp/result.json node scripts/nova-queue-qa/reader-performance-lab.cjs`; use `NOVA_QA_FLAG_OFF=1` for the flag-off build or `NOVA_PERF_CYCLES=24` for extended repetitions. Raw local results are attached as `NOVA_READER_PERFORMANCE_LAB_RESULTS.json`.
