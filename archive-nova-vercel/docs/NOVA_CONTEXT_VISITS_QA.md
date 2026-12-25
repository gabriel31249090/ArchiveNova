# Nova mascot: contextual visits in the interface

## Actual surfaces (local preview)

- **Wordmark:** The `N` of “Nova” is an inline anchor in the existing main landing logo, the shared site header, and the Home/Explore workspace logo. A 44–46 CSS pixel seated clip rests against the top of the letter, with compact, statically reserved brand headroom. The accessible wording and click target remain unchanged. No logo visit on reader, writer, or cover editor routes; menu-open pauses it.
- **Sponsored card:** A 54 CSS pixel seated clip can visit the reserved label row between the existing `Patrocinado` and `Publicidade` labels, above the linked content of a **real active card** returned by `get_active_ad` with an eligible target. No synthetic ad, new request, link, impression, or metric is introduced. Small cards without clearance skip the visit.
- **Reader:** A separate checkbox in the existing Aa settings enables “Visitas do mascote na margem”. Default **off**, stored per account/guest in this browser only; no server-side preference change or inherited opt-in. With explicit opt-in, a 56 CSS pixel walk happens inside the chapter paper's 66–70px top padding, never on the title, chapter text, notes, controls, or comments. It is disabled in offline reading, focus mode, the open reader-settings panel, and during reports. A geometry guard rejects a margin without enough space.
- **Gallery:** The seated and walking scenes are also available for explicit replay in the existing mascot gallery. They are actual local rendered WebP clips from the approved v7 model, 48 frames/30fps, one-shot; no external art, GLB loading, or renderer on these surfaces.

## Delivery and accessibility controls

Both `NEXT_PUBLIC_NOVA_MASCOT_PREVIEW` and `NEXT_PUBLIC_NOVA_SURPRISES` are required. With either flag off, the extra markup/settings are not rendered and no scene media is fetched.

The actor is purely decorative, `aria-hidden` and pointer-events none. It uses an absolutely positioned, size-contained slot with no document-layout shift during playback, no click capture, no audible playback and no tracking. Scene requests occur only after eligibility, visible dwell (12 seconds), random choice and a claim on the **existing** shared 20-minute cooldown. Separate rare choice ranges avoid overriding existing surprise policy. Reduced motion, effect settings, surprises-off, contrast theme, data saver, tab visibility, offscreen, modal and geometry checks suppress the scene; an incomplete/failed load times out. Existing Web Locks arbitration is reused where present. No new user ID or personal information is sent.

Reader opt-in does not force a visit or bypass preferences/cooldown; the scene remains a rare easter egg. Local storage failure fails closed.

## Verification

- Policy suite `node --experimental-strip-types scripts/nova-queue-qa/nova-context-visits-policy.mjs`: 66 assertions passing.
- `npm run typecheck`: passed.
- Browser fixture `scripts/nova-queue-qa/nova-context-visits.cjs`: uses local synthetic backend, real site routes, no offscreen requests, actual reader opt-in/persistence and no click events. After enlarging the actors at the user's request, the corrected-rig local production-build replay passed **229 assertions** across all six wordmark views (320/390/1366 landing, 768/1366 shared header, workspace desktop), three eligible sponsored-card sizes (320/390/1366), all three reader widths (320/390/1366), no ad without a campaign, focus mode, persistence, no requests while offscreen or suppressed, and no actor on the editor. Six axe scans (320/390/1366 × light/dark) reported zero WCAG violations. Captured 21 screenshots, including close-ups. A final 3px logo contact alignment was rebuilt and passed **84 additional targeted logo assertions** across the six real surfaces; final logo screenshots supersede their earlier captures. Hosted QA and physical devices are not yet verified.
- The existing `nova-mascot-visitors.cjs` QA was extended to check both new gallery scenes (21 choices); 229 browser assertions passed. Flag-off build: 8 new context checks and 10 existing visitor checks passed.

No production changes, no real campaigns or user data in tests; no additional cost.

### Render and asset validation
Two clips were rendered independently using the approved v7 editable rig, retaining face/hood, body, cloak and articulated tail. The first animation had independent foot transforms accumulating across frames. Full rest matrices are now restored before each pose, with ankle pivots embedded in each boot and a continuous fabric link overlapping the torso and boot; the seated and walking motions use smaller, connected swings. Across 96 rendered frames there were 192 leg contact checks (one per leg each frame), minimum signed inside margin 0.2086 on torso and 0.1680 on boots, exceeding 0.045 threshold. The reader translates the enlarged sprite within its opt-in reserved margin. No simulated cloth claim.

| Clip | Distinct frames | Duration | Alpha margin | Animated WebP bytes | Poster bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| sit-perch | 48 | 1600 ms | 17 px | 204564 | 7128 |
| walk | 48 | 1600 ms | 20 px | 176392 | 6072 |

Both are 224×224, silent, one shot at 30 FPS. The first render exposed cropping near the bottom; the camera framing was adjusted and the packed files reverified frame-by-frame. The original GLB and editable model were not altered. No new dependencies.

Final enlarged flag-off regression: 8 browser assertions passed, with no actor markup or asset requests. The two feature-on builds and final feature-off build passed TypeScript.

**Later V8 revision:** the two contextual clips now use an entirely connected skinned body with articulated knees/elbows and rear-driven tail/cape. The previous render table above is historical; see [NOVA_MASCOT_V8_RIG_QA.md](NOVA_MASCOT_V8_RIG_QA.md) for current asset sizes, motion, and repeated site/browser verification.

V8.1 extends the connected rig to eight body clips, including the visitor animations and body stickers; repeated 615 enabled browser and 22 disabled assertions. The historical sizes above no longer correspond to the latest eight V8.1 assets. See NOVA_MASCOT_V8_RIG_QA.md.
