# Nova navigation — keyboard bypass and responsive disclosure

## Defects observed
The local Chromium baseline recorded 119 checks with 76 failed observations (early absence of the skip link prevented some subsequent checks). Many pages had no first-Tab bypass; the existing skip anchor did not focus content in the legacy workspace. At 320 and 390 px the collapsed sidebar's offscreen links still received Tab focus. Opening via keyboard left focus on the trigger; Escape did not dismiss the drawer or compact header. The drawer was translucent and behind the topbar. WebKit also exposed a real paint issue in the animated, composited header and drawer and a loading-heading replacement in Writer.

## Corrections
- One site-wide first-Tab skip link chooses the visible main heading/landmark on activation. It never changes the URL, does not bypass native modal focus, and a bounded three-second observer follows a replaced loading landmark only if the user has not made a subsequent action or moved focus elsewhere.
- Closed mobile sidebars are immediately hidden from keyboard focus. Both workspace variants expose expanded state, have a reachable close button, return focus on Escape, and allow normal Tab navigation or dismissal by clicking/focusing elsewhere.
- Compact header disclosure focuses its named navigation region; the next Tab enters the links. Its Escape path returns focus. Listeners and the bounded focus fallback are removed on close/unmount.
- The mobile drawer uses the selected palette's opaque surface, appears above the topbar, preserves scrolling and does not reserve a transform-compositing layer while closed. The open header temporarily uses a solid surface rather than backdrop blur (which clipped dropdowns in WebKit). Navigation disclosures appear immediately: normal-motion WebKit testing showed the focused control could remain offscreen during the old left transition. Other decorative animations are unchanged.
- The profile entry's name matches its visible text explicitly, even when the drawer is scrollable. Decorative initials and arrows are rendered separately from text and hidden from assistive technology.
- Existing routes, authentication and data requests remain unchanged. No additional packages, external calls or production changes.

## Validation scope
Local compiled app and synthetic backend only, using Chromium and Linux WPE WebKit. Verify actual keyboard focus, opening and closing, navigation content, automated axe checks and screenshots. Device/OS/browser hardware and real assistive technology remain unverified; the original accessibility/comprehensive compatibility tasks stay partial. No assertion about production availability or capacity.

## Targeted release evidence (25 December)
- TypeScript and default-off production-format build pass locally.
- Chromium and WPE WebKit: 345 checks each with reduced motion, at 320 light, 390 dark and 1366 dark across 17 routes/states; 138 checks each under normal motion at 390 dark. Total 966 successful targeted assertions.
- Native login modal retains focus, both sidebar versions (including legacy auth entry after closing the modal) pass keyboard open/Tab/reverse-Tab/Escape, compact header links become reachable, pointer dismissal tested in normal-motion runs, focus restoration checked.
- The FAQ fixture replaces the focused heading to verify the bounded re-focus behavior and verifies a subsequent user Tab is not overridden. The real lazy Writer route also passes in both engines.
- 36 expanded menu axe views: zero automated WCAG A/AA violations; 53 incomplete observations requiring manual review.
- Actual before/after captures include the formerly translucent drawer, compact Posts header and focused FAQ. Revised light and dark WebKit screenshots verified normal icon/brand/account rendering after removing the mobile transform layer and clipping header blur. Browser's normal-motion test confirms instant opening keeps the focused close control onscreen.

The dynamically enumerated compact inventory covers 78 routes/states at 320 px (anonymous/missing-fixture/admin-gate scope, not actual privileged records). Chromium passed 436 keyboard checks and six opened-menu axe audits (zero violations, eight incomplete). Default-off public regression: Chromium 330 checks, no defects.

WPE WebKit independently passed all 78 compact route/state entries: 436 keyboard assertions, six opened-menu axe scans with zero violations and nine incomplete findings. Across the targeted and compact runs: 1,838 keyboard assertions and 48 opened-menu automated audits with zero violations and 70 incomplete observations.

WebKit repeated the 330-check default-off public regression with zero defects. Total final local keyboard/public checks: 2,498 (1,838 keyboard + 660 public). No real account, external traffic or production deployment was used. Queue-on testing from the earlier commit remains separate; repeat it in the final integrated QA.
