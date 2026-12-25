# Archive Nova — reference-led UI and motion direction

Reviewed 10 user-provided video clips, 299.1 seconds total, using six visual samples per clip plus detail frames from the motion and design-system videos. Sources are private references, not redistributed footage or site assets. This is an inspiration ledger, not a license to copy other sites or their layouts.

## Decision ledger

| Clip | Observed direction | Archive Nova application | Guardrail |
|---|---|---|---|
| 01 Dashboard V22 | Compact metric dashboard, visual hierarchy and clustered actions | Creator Studio: one prominent next action, recognizable metric icons, small readable labels, real data only | No invented metrics, no charts for values without series |
| 02 Nine open-source swaps | Alternatives rather than mandatory paid tools | Review licenses and active maintenance before incorporating any package; retain working stack | No paid API, no abandoned dependency without justification |
| 03 UI skill and contrast review | Automated checks for mobile and contrast | QA with keyboard, real text, 320/390/1366 widths, theme and reduced motion | No claim that visual automation proves accessibility by itself |
| 04 19 UX/motion principles | Direction, timing, continuity, touch origin, stagger, squash/stretch, secondary action and feedback | Shared movement scale: 120ms press, 180–220ms transitions, concise feedback, visible focus, interruption-safe UI; expressive movement reserved for mascot | Never delay navigation or obscure text; reduced motion and effect-off respected |
| 05 Ice VFX | Build up, impact, breakup, readable silhouette | Refer to visual arc for optional star effects and mascot gestures | No intense effects, gameplay belongs to a separate project, no copying art/music |
| 06 GetLayers cinematic websites | One strong visual, layout rhythm, design source/reference workflows | Retain Archive's original book/mascot scenes with simple editorial whitespace and visual depth | No downloaded third-party template code or paid service needed |
| 07 Meta Astryx | Semantic token/theme architecture, reusable accessible component patterns | Consolidate existing colors, type, surfaces, motion and interaction defaults into the Nova design system; avoid wholesale replacement | Repository MIT is confirmed; use as architecture reference first |
| 08 Fixing AI-generated websites | Restraint, strong typography, unexpected yet readable composition | Reduce decorative layers in reading/writing; keep intentional art for landing and library | No generic gradient wallpaper, excessive identical cards, or imitation of example brands |
| 09 Interactive apartment view | Real spatial scene, state-driven inspection, seamless orientation | Bookshelf 3D: spine initially, pull selected book toward reader, focus context, keyboard/mobile equivalent, detail review | Use existing original book artwork and inexpensive transforms; no continuous WebGL on low-end devices |
| 10 Refero/Mobbin/Awwwards/60fps | Separate visual style, interaction flows, and motion references | Reference-lock before each feature, evaluate one primary aesthetic and borrow only narrow details | Do not claim paid libraries are free; no account or subscription required for visible reference material |

Verified reference sources: https://github.com/meta/astryx (MIT architecture and reusable components), https://styles.refero.design/ (visual style research; no paid activation), https://doc.refero.design/skill/overview (reference-led process). The other names were observed in the supplied clips; their current plans and licenses are not assumed. No dependency was installed from these videos.

## Implementation order

1. Creator Studio dashboard: prioritize the most recently edited real draft; one obvious continuation CTA; tab/filter pressed states; responsive hierarchy.
2. Audit UI copy and locale consistency (EN default and PT-BR switch), including managed Nova Partners; do not translate user-written manuscripts.
3. Mobile home/Explore and profile: remove competing visual emphasis, align cards and navigation widths, validate touch targets.
4. Reading/writing: lightweight feedback, clear focus, no automatic or intrusive decorative motion; keep author data intact.
5. Bookshelf and landing: realistic spatial selection, decor separated from UI, reduced-motion/static equivalents; real measurements before promising performance.
6. Mascot: motions have a purpose (welcome, thinking, reading), shorter readable anticipation and secondary tail/cloth movement. Preserve one star eye and connected body.
7. Performance/accessibility gates: no new runtime dependency for the first polish; existing theme tokens; keyboard, touch, widths, reduced motion, contrast, switch persistence; compare screenshots from actual local fixture.

No private video or screenshot will be committed. All test data must be synthetic.
