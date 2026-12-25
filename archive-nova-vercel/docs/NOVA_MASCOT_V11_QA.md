# Nova V11 — mascot visual QA (2026-12-25)

This is a development/QA checkpoint, not a production release.

## Mesh and animation
- Corrected the lower hood/face intersection using geometric comparison: 126 triangle-overlap pairs in V10f versus zero in 75 sampled frames spanning all 15 V11d clips (150 comparative samples total). No eye/hood overlap in those samples.
- Resculpted the face into a softened shield silhouette, added subtle panel seams, a continuous collar and more connected, compact mitten/foot shapes. The original star-eye identity remains intact.
- Verified 21 joints, same 15 animation names and durations, six named morphs, connected body topology and normalized weights; GLB reimported in Blender. No external URIs.
- 5,109,456 bytes; SHA-256 f4fb0e78f496dbf41ef9b29286010f0c80a2b2a1724d6e2aac60c2f707b0957e.
- Optimizer: 10,235 semantic checks. Existing browser regression executed against the isolated replacement asset: **105 assertions passed**, 320/390/1366 widths, all 15 animation choices, reduced-motion and lazy viewer behavior; 16 real screenshots captured. Node 22 build of the viewer checkpoint passed.
- Browser rendering and sampled geometry do not prove that every possible frame and device is free from artifacts.

## Advertising concept
- Marquee is continuous horizontal movement with manual pause and accessibility behavior, and a dismissible contextual card, validated locally (229 assertions, 12 screenshots). QA flag only, default-off for release.
- New plush illustration is a 480-square WebP, 9,212 bytes, rendered from V11d. It represents a future concept, not an available product, preorder or real-world sale.
- No advertising network, payment, tracking or user-interest collection. No paid service.
- The revised 6.6-second 1080×1080 H.264 silent teaser is now available after an explicit button activation; native controls require a separate Play action. No video request before opening. Accessible dialog, escape/close and focus return.

## Deployment
Only the development branch was modified. Production data and deployments are unchanged by this checkpoint; the independent production backup/restore and migration gates still apply.

## Contextual assets and mobile regression
- Replaced all 15 contextual single-play WebP animations and 15 exact midpoint posters; 48 distinct frames, 224×224, 1600 ms, 0–255 alpha and loop=1. Exact file sizes and SHA-256 in NOVA_MASCOT_V11_CONTEXT_MANIFEST.json. Total pair size 2,276,970 bytes vs 2,744,144 previously (17% reduction). Main static poster is also updated; existing older unused alias and 2D emoji/sticker assets are unchanged.
- Final browser runs: 336 focused assertions, 45 actual scene plays at 320/390/1366; 403 visitor checks; 96 non-WebGL fallback checks. Separate teaser-on (224), teaser-off (44), and FAQ/menu (232) suites passed with the same V11 assets/feature gate. All tested with fictional local data. No video/animated WebP/GLB transfer before required interaction in the tested paths.
- Fixed real keyboard focus obstruction behind the fixed header/mobile navigation bar: CSS scroll margins for scene controls, 63 out of 63 real focus checks visible across three widths. Preserved previous tap size, alignment, and exact intended Root CTA while updating the regression assertion.
