# First-paint appearance and legacy navigation — isolated QA

Date: 2026-12-25 UTC. No production or real-account changes.

## Reproduction and correction

Fresh guest browser contexts with a stored dark theme were used at 390/1366 px across cover studio, appearance, explore, its login/register forms and the administrative access gate. The 12 WebKit baseline visits initially painted the default light theme, then applied dark 185–1366 ms after first contentful paint. The dataset had been confirmed only after settling, missing this startup problem. Inconsistent inherited colors could therefore cause visible theme flashes and intermittently misleading contrast measurements.

An allowlisted same-origin static bootstrap sets guest theme, palette, background mode, effects and border style before hydration. It only reads the two existing guest preference keys; no personal identifiers, session contents, uploaded media or arbitrary CSS are read or sent. Invalid/unavailable storage falls back to the original Archive look. Account-specific appearance still comes from the existing authenticated client logic. Avoid repeated writes of unchanged root data attributes. The exact public bootstrap asset bypasses session refresh; lookalike and private paths still use middleware.

Initial repeat: 12/12 WebKit contexts start dark and remain dark; no late first-paint theme change, JS errors or failed requests. Median first contentful paint 110.5 → 118 ms in these small local samples, not evidence of a speedup. Full repeat of 78 route/states × 320 light / 1366 dark: 156 screenshots, 156/156 correct theme, 0 automated axe violations, 0 JS errors, 0 document overflow, 152 HTTP 200 and 4 intentional feature-off 404. 1,266 incomplete axe observations remain for human review. Inventory: `NOVA_PREAUDIT_20261225_WEBKIT_BOOT.csv`. WPE WebKit is a local browser engine, not a real iOS/macOS Safari device.

## Performance trade-off

The bootstrap is a small parser-blocking public script to establish appearance prior to first visible content; the existing account preference and storage lifecycle remain unchanged. Do not claim it makes the site faster. Speculative RSC requests from legacy navigation duplicated the existing workspace-header issue: baseline 16 responses before a click in each test; after correcting 40 Link instances across the legacy and Admin components: **192 → 0 before click**, 230 → 66 total RSC responses across 12 visits (six destinations × two themes) in WPE WebKit. All 36 navigation checks passed in each run; no JS errors, failed requests or document overflow. Median click-to-destination 100 → 119 ms (range 75–110 → 92–206 ms) in this small sample. Explicitly disabling Link prefetch in legacy and administrative lists retains ordinary link navigation but avoids speculative requests. This intentionally trades some cold click latency for lower background work under crowded menus; measured on local fixtures only.

## Reproduce

- `node --experimental-strip-types scripts/nova-queue-qa/theme-bootstrap.mjs` validates allowlists, defaults, invalid/blocked storage, system preference fallback and exact middleware matching.
- `scripts/nova-queue-qa/theme-startup-lab.cjs` with `NOVA_QA_EXPECT_FIRST_THEME=1`, a compiled local app and `NOVA_QA_SCREENSHOTS`, runs the fresh context assertions with observed paint timing when supported.
- `scripts/nova-queue-qa/legacy-rsc-navigation.cjs` measures actual clicked destinations, RSC requests, document overflow, theme and errors from legacy authentication screen. Set `NOVA_QA_SCREENSHOTS` and local engine variables as in previous QA scripts.
- `scripts/nova-queue-qa/session-cache-api.mjs` verifies the public script does not refresh a fictitious expired session; private API and export no-store checks remain in place.

Final compiled repeat: 83 unit/matcher assertions; 12 WebKit and 12 Chromium fresh-context cases with first-theme and no failed request assertions; 72 actual navigation checks (including prefetch and error checks); 16 admin keyboard/navigation checks; 41 HTTP session/cache/export checks, including unchanged expired fake session on the static script; 330 WebKit public surface checks, and 1,112 appearance/custom-color/manual-copy/wallpaper-session checks. TypeScript and build passed.

Manual inspection exposed one additional issue even though axe reported zero: the admin shell still used hardcoded light fallbacks while the root/header were dark. The separate admin-palette verification checks the actual background/text/surface, not only the root dataset, and fixed the alias mismatch. A final 156-view WebKit repeat after that correction again had zero automated issues. See `NOVA_ADMIN_THEME_QA.md`.

Physical devices, hosted account prefs, browser accessibility/manual audit, production performance and complete site capacity are not certified.

The final 24 fresh-context assertions across WebKit/Chromium now explicitly compare the real administrative gate foreground, background and heading (not just root dataset) at 390 and 1366 px. All pass. The original "Testar tema escuro" checklist item is now tested in isolation (T); neither physical browser compatibility nor hosted integration is certified.
