# Archive Nova — design system direction
## Identity
An independent digital literary archive. Prioritize reading, writing and discovery, not decoration. Preserve the rose mark, literary serif headings, readable sans-serif controls and restrained spaces. Nova Experience explores a *Biblioteca Astral*: midnight/plum atmospheres, parchment surfaces, subtle depth and orbit motifs. The default classic appearance stays intact.
## Tokens
Use existing CSS variables --bg, --surface, --surface-2, --text, --muted, --accent, --accent-2, --accent-soft, --border, --shadow; in dark mode use --accent-fill for white-on-color buttons. Semantic success/warning/error remain distinct from theme colors. Nova Appearance adds optional palettes (classic, astral, paper, aurora, contrast), independent of base light/dark/system. Keep the Reader Pro paper and Writer page preferences independent. Do not put manuscript text directly over stars or busy assets.
## Components
Prefer existing controls; only extract reusable components where repetition matters. Use focus visible, semantic roles, keyboard/touch paths, 44px action targets where possible, clear labels rather than icon-only guesses, narrow mobile widths 320/360/390/430. Treat error/empty/loading states as part of the product; never invent example data as real statistics.
## Depth and motion
CSS-first, static fallback. Use one intentional focal point (book/orbit or editorial cover) in the landing/hero; never add WebGL to every route, and never require it to read/write. Keep decorative animation optional, respect reduced motion and device settings. Benchmark cost before adding Three.js/Fiber; use only needed pieces, no unreviewed hooks/scripts or paid API. All backgrounds are noninteractive, never block controls. 
## Personalization
Local preferences must remain optional and resettable. Whitelist known palettes/effects/background IDs and validate contrast. Until account sync has its own permission/design review, do not write settings to DB or expose another user's preferences.
## Verification
Use the actual existing app, test new settings in isolation, then run visual/a11y regressions of all public and roles, compare before/after varied screenshots, test with physical devices where possible. Automated accessibility is a signal, not certification. Production remains protected until QA/rollback gates pass.
## Consulted references
- [Vercel Agent Skills](https://github.com/vercel-labs/agent-skills): performance and interface review.
- [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance): web platform behavior and accessibility.
- [Impeccable](https://github.com/pbakaus/impeccable): intentional visual hierarchy and critique.
- [Addy Osmani Agent Skills](https://github.com/addyosmani/agent-skills): existing design system and responsive interaction.
- [Emil Kowalski Skills](https://github.com/emilkowalski/skills): motion and interaction judgment.
References only; no third-party skill scripts installed. Further repos in docs/NOVA_EXPERIENCE_ROADMAP.md.
