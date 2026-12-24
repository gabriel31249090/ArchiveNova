# Nova mascot — opt-in 3D preview, isolated development

Gabriel approved the refined character silhouette after the neutral-light multi-angle pose audit on 24/12. Do not claim a manufactured product or launch the production feature without the normal validation and publication process.

- Landing and Home show a lightweight 512 px transparent WebP teaser only under NEXT_PUBLIC_NOVA_MASCOT_PREVIEW=true (default false). Dedicated /mascot preview route is gated by the same flag.
- The real GLB model is only loaded by an explicit button on the dedicated route; @google/model-viewer 4.4.0 (Apache-2.0) is dynamically imported after the click. No WebGL in Reader or Writer; no external CDN or AR camera request. No auto-play.
- Model optimized from the editable original: 12 mesh groups, ~45.8k triangles, five tail bones; six embedded clips (including technical T-pose, not presented to readers), all 48 animation channels complete per clip. Approx. 1.71 MB GLB; poster ~15 KB. Source .blend and high-detail model remain separate, not published in source repo.
- Verified actual Chromium WebGL rendering with SwiftShader. Visual review identified omitted parent animation transforms and incorrect camera framing, corrected full TRS channels + default standing pose and fixed camera. Also tuned web material sheen and landing contrast; tested real frames including reading, rotation, standing and jump, not just compilation.
- Playback optional, pausing on reduced motion/hidden/offscreen. Reader and writer unaffected. WebGL fallback returns to light image.
- 49 checks in 320/390/1366 viewports, including compact home teaser, actual model loaded only after click, camera rotation, clip switching, no duplicate model request, reduced motion, return to poster, no browser errors. Three additional default-off checks: landing excludes teaser and route returns 404. Actual device GPU and wider cross-browser checks outstanding. npm audit --omit=dev: zero known advisories; dependency lock only 11 added package entries, no existing versions changed/removed.
- Nova Plushie: announces only future concept, no purchasing functionality; later publicity must follow real prototype, safety/quality, manufacturing, pricing and shipping assessment and responsible legal party confirmation. No presale or paid services.

Reference: https://modelviewer.dev/docs/ and https://modelviewer.dev/examples/loading/index.html (manual/on-demand loading and playback). All models/textures here are authored from user-provided character reference; the references themselves are not redistributed.
