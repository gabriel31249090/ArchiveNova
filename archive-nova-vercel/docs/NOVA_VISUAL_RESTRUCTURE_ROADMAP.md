# Archive Nova — Visual restructure / editorial experience

Goal: evolve the product's visual system without changing its identity, author content, business rules or feature availability. Original 10 reference videos were analyzed in NOVA_REFERENCE_DESIGN.md. No source frames, protected artwork, sound or third-party UI code will be redistributed. The recognizable rose/wine Nova identity, serif headings, books, star eye mascot, personal themes, and depth are retained.

## Phased visual checklist (QA first)

Legend: [x] built and test scope stated, [~] in progress, [ ] pending. A tested component does not certify every route.

### System foundations
- [x] Reference analysis: all 10 videos; 60 sampled frames plus selected detail frames.
- [x] Reference decision ledger retaining original brand and no paid dependencies.
- [~] EN/PT interface foundation; author content remains untouched; remaining route copy tracked separately.
- [ ] Single accessible semantic color system (surface, text, borders, focus, status, accent); theme-specific ornament layer.
- [ ] Type hierarchy: serif display, readable UI body, consistent labels and line length.
- [ ] Spacing scale and responsive container system; remove accidental horizontal scroll.
- [ ] One primary action per task area; secondary actions grouped and discoverable.
- [ ] Shared button density, touch states, loading, disabled and error treatment; preserve each theme.
- [ ] Shared icons with consistent sizes and names for assistive technology.
- [ ] Standard form labels, validation, non-destructive confirmations and empty states.
- [ ] Motion primitives: press 120ms, state 180ms, meaningful entrance 220ms; user can interrupt.
- [ ] Verify motion off, reduced motion, data saver and forced colors.
- [ ] Compare CSS/JS transfer and CPU profile before and after; keep feature parity and no new runtime dependency by default.

### Public discovery and editorial surfaces
- [~] Landing page hero, editorial navigation and feature index; existing 3D book scene remains.
- [ ] Landing content real and legible; contact, FAQ and community links in a clear hierarchy.
- [ ] Distinct typography and visual storytelling without excessive cards or glows.
- [~] Home and Explore: books and discovery first; progressive mobile filters and grouped controls.
- [ ] Feed, posts, discovery and fandom pages: consistent reading cards and calm social interactions.
- [ ] Search, filtering, loading and empty states; keyboard and touch behavior.
- [ ] Classics and taxonomy pages: library-like catalog with coherent navigation.
- [ ] 3D library books: spine-first, selected book pulled forward, front/back view and rotate controls where useful.
- [ ] Preserve covers and authors' original text; static accessible fallback.
- [ ] Profile and favorites/saved-to-read themes, media personalization and safe static fallbacks.

### Writing and reading
- [x] Creator Studio resume real most recent draft and responsive metric/action layout, 111 combined local browser assertions.
- [ ] Creator analytics and works management: actual metrics only, no empty decorative graphs.
- [ ] Writer toolbars, focus mode, chapter board and image controls; simplified mobile hierarchy.
- [ ] Reader typography, split content/navigation, accessible chapter progress and non-disruptive reactions.
- [ ] Cover Studio visual editor, clear dimensions and safe CSS import; preserve published cover data.
- [ ] Author publishing, collaboration and beta review; clear progress, status and confirmations.
- [ ] Notifications, profile/settings and library organization; consistent empty/loading/auth gates.

### Contextual motion and product identity
- [ ] Mascot: contextual motion in reading/writing/FAQ, not random repeats or always holding book.
- [ ] Lightweight step-in/out and secondary motion; no unnecessary particle loops, preserve reduced settings.
- [ ] Direct interaction feedback: pressed, focused, selected, success and undo; no delayed navigation.
- [ ] Theme frames and subtle depth consistent across all cards, menus, popups and controls.
- [ ] Motion review at 60fps target (measure actual hardware; no guaranteed frame rate).
- [ ] Partner and advertising editor visual organization; exact safe external reviewed URL gate preserved.
- [ ] FAQ, support, admin and moderation: functional hierarchy is the priority, no misleading interactions.

### Validation & launch gate
- [ ] Inventory every route and confirm existing controls/links before making replacements.
- [ ] Compare before/after screenshots 320/390/430/768/1366, light/dark plus theme frames.
- [ ] Test authenticated and guest journeys with synthetic fixture, not production accounts.
- [ ] Keyboard focus, touch targets, readable contrast, reduced motion, screen-reader sampling.
- [ ] Firefox/Chromium/WebKit minimum; actual mobile device when available.
- [ ] Build, TypeScript and regression suites; no destructive data/schema changes from visual work.
- [ ] Report verified routes, measured performance, remaining limitations and English/Portuguese coverage.
- [ ] Release candidate in QA; preserve rollback; publish visual redesign only after final verification and explicit rollout.

Visual sources verified for this study: Astryx MIT design-system architecture and public Refero research methodology; other video-mentioned tools are reference candidates only. Do not blindly install untrusted skills or templates. Prefer existing Nova CSS, semantic React components and native browser affordances.

## Tranche 1 checkpoint
- Landing feature index implemented in three editorial chapters with all eight original destinations retained. 69 local browser assertions at 320/390/1366, EN/PT and normal/reduced motion; TypeScript/full build pass. Public managed banner is unchanged. Screenshot review confirmed desktop/mobile layouts.
- Released reviewed URL editor carried forward into the development candidate, without depending on unrelated preview flags. 101 local browser regression assertions passed after combining landing/index and bilingual interface; 35 URL parser assertions. No actual external campaign or review created.
- Home/Explore redesign in progress in a separate QA workspace.

### Tranche 2 checkpoint
Home and Explore redesigned and merged over the released reviewed-link-compatible QA trunk. Continue reading is prioritized, metric tiles compact, mobile header search/language/filters coherent, result controls grouped, work card copy contrast improved. Actual authored content and existing RPC handlers/links retained. Final integrated 145 synthetic assertions passed on 320/390/1366, light/dark, guest, keyboard, reduced motion, filters, bookmarks and no overflow. No new package. TypeScript and full build passed.

### Tranche 3 checkpoint
- Profile and Library: editorial layouts with compact shelving, improved small-screen settings forms, keyboard reorder and cover inspection, original work data and RPC actions retained. Integrated browser suite: 184 checks.
- Writer and Reader: responsive title/toolbars, document and workspace layout, readable navigation and chapter display; no persistence or author-content changes. Integrated browser suite: 264 checks.
- FAQ and NovaCare: compact search-first interface and contextual mascot, published FAQ retrieval, no new AI provider or database. Integrated visual suite: 204 checks, separate feature suites previously passed 566 checks.
- Posts and Feed: compact editorial flow, localized controls and time, grouped tabs, 44px targets. Integrated private-media synthetic browser suite: 208 checks at all four widths (320/390/768/1366), both themes, with local fixture-only media.
- Integrated TypeScript and production-shaped webpack build passed. 860 integrated visual browser assertions on synthetic-only local content, at 320/390/1366 in both themes. Earlier fixture-only failure traced to an unsafe Chromium port and resolved by using loopback port 3499. No real accounts or production data used.
- Hosted preview pending; Vercel capacity returned after earlier build quota. Keep production untouched and preserve the working public banner. No new dependency.

### Tranche 4 checkpoint — Notifications
- Notifications and delivery preferences now use the bilingual UI dictionary, locale-aware timestamps, readable compact filter groups and notification rows. Authored titles, actor names, session gates and existing database mutations are unchanged.
- Added the existing preferences and return routes as visible navigation. Mobile buttons and categories meet 44px touch targets; unread and selected filter states have accessible labels.
- Local fictional user tests: 20 notification session checks, 27 preference lifecycle checks (including scoped axe scan), 55 notification visual checks, and 49 preference visual checks across 320/390/1366, light/dark and EN/PT. Build and TypeScript passed; no real notifications or emails sent.
