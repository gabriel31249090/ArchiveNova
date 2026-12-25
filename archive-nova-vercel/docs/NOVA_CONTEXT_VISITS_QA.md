# Nova mascot: contextual visits in the interface

## Actual surfaces (local preview)

- **Wordmark:** The `N` of “Nova” is an inline anchor in the existing main landing logo, the shared site header, and the Home/Explore workspace logo. A small seated clip occupies only the space above the letter. The accessible wording and click target remain unchanged. No logo visit on reader, writer, or cover editor routes; menu-open pauses it.
- **Sponsored card:** A seated clip can visit the blank space between the existing `Patrocinado` and `Publicidade` labels, above the linked content of a **real active card** returned by `get_active_ad` with an eligible target. No synthetic ad, new request, link, impression, or metric is introduced. Small cards without clearance skip the visit.
- **Reader:** A separate checkbox in the existing Aa settings enables “Visitas do mascote na margem”. Default **off**, stored per account/guest in this browser only; no server-side preference change or inherited opt-in. The walk happens inside the chapter paper's empty top padding, never on the title, chapter text, notes, controls, or comments. It is disabled in offline reading, focus mode, the open reader-settings panel, and during reports. A geometry guard rejects a margin without enough space.
- **Gallery:** The seated and walking scenes are also available for explicit replay in the existing mascot gallery. They are actual local rendered WebP clips from the approved v7 model, 48 frames/30fps, one-shot; no external art, GLB loading, or renderer on these surfaces.

## Delivery and accessibility controls

Both `NEXT_PUBLIC_NOVA_MASCOT_PREVIEW` and `NEXT_PUBLIC_NOVA_SURPRISES` are required. With either flag off, the extra markup/settings are not rendered and no scene media is fetched.

The actor is purely decorative, `aria-hidden` and pointer-events none. It uses an absolutely positioned, size-contained slot with no document-layout shift, no click capture, no audible playback and no tracking. Scene requests occur only after eligibility, visible dwell (12 seconds), random choice and a claim on the **existing** shared 20-minute cooldown. Separate rare choice ranges avoid overriding existing surprise policy. Reduced motion, effect settings, surprises-off, contrast theme, data saver, tab visibility, offscreen, modal and geometry checks suppress the scene; an incomplete/failed load times out. Existing Web Locks arbitration is reused where present. No new user ID or personal information is sent.

Reader opt-in does not force a visit or bypass preferences/cooldown; the scene remains a rare easter egg. Local storage failure fails closed.

## Verification

- Policy suite `node --experimental-strip-types scripts/nova-queue-qa/nova-context-visits-policy.mjs`: 66 assertions passing.
- `npm run typecheck`: passed.
- Browser fixture `scripts/nova-queue-qa/nova-context-visits.cjs`: uses local synthetic backend, real site routes (landing, header, workspace, feed with/without eligible ad, reader and editor), geometry, motion, no offscreen requests, actual reader opt-in/persistence and no click events; flag-off mode included. In first combined QA, the landing perch was correctly refused when its 25px slot extended 3px beyond the viewport. The landing slot was reduced to 20px to fit without moving the wordmark. After adjusting only two fixture selectors/scroll setup, the enabled production-build local replay passed **163 browser assertions**, including all three actual reader widths, all four wordmark surfaces, both actual sponsored-card sizes with synthetic data, no ad in the absence of a campaign, focus mode, persistence, no requests while offscreen or suppressed, and no actor on the editor. Six axe checks (320/390/1366 px × light/dark) reported zero WCAG violations. Captured 16 screenshots, including close-ups. Hosted QA and physical devices are not yet verified.
- The existing `nova-mascot-visitors.cjs` QA was extended to check both new gallery scenes (21 choices); 229 browser assertions passed. Flag-off build: 8 new context checks and 10 existing visitor checks passed.

No production changes, no real campaigns or user data in tests; no additional cost.

### Render and asset validation
Two clips were rendered independently using the approved v7 editable rig, retaining face/hood, body, cloak and articulated tail. Seated feet use individual geometric pivots with alternating dangle; the walking gait alternates the planted and raised foot while arms counter-swing. The reader translates the small sprite within its existing blank margin. No simulated cloth claim.

| Clip | Distinct frames | Duration | Alpha margin | Animated WebP bytes | Poster bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| sit-perch | 48 | 1600 ms | 9 px | 217048 | 7282 |
| walk | 48 | 1600 ms | 20 px | 175674 | 6170 |

Both are 224×224, silent, one shot at 30 FPS. The first render exposed cropping near the bottom; the camera framing was adjusted and the packed files reverified frame-by-frame. The original GLB and editable model were not altered. No new dependencies.
