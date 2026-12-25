# Archive Nova — bilingual UI, tranches 1–2 (QA candidate only)

Base: development snapshot 22580057a54c15445584fed1bb6a568ad907f090, plus the ten released visual/Nova Partners files from the root's archive-nova-partners-qa checkout (local baseline commit 1cad13c). The current release has subsequent changes to Nova Partners; see merge notes below. No production changes were made by this work.

## Design
- EN default; explicit PT-BR browser-local preference, same-origin cross-tab synchronization, no new account data. Native accessible choices with aria-pressed and native names; document html lang tracks UI locale.
- 887 hand-curated messages; no translation API, new dependencies, DOM text replacement, or user-content mutation. React renders UI messages. SSR defaults to English; preference applies after hydration. Static English route metadata by default; browser titles for explicitly mapped interface routes follow choice. No translation of author titles, descriptions, original story content, names, tags, posts, comments, database FAQ items or public announcements. Story text keeps the declared language where valid.
- Reader uses locale-aware number/date formatting for visible statistics and comments. Writer uses locale-aware save-time display and TipTap options for the editor's accessible name; switching does not recreate an editor, mutate its content, or persist a draft.
- No route URLs, canonical destinations, login return paths, auth, payment behavior, database, or production configuration changed.

## Coverage matrix: implemented interface copy, not claim of full route translation
| Route(s) | Present coverage | Remaining |
|---|---|---|
| / | Headline, features, navigation and demo, metrics, astral scenes, directory/footer, Root link, neutral pre-existing partner notice and mascot teaser | Conditional ads/plush/quiet surprises; new /partners page to reconcile |
| /explore | Search/filter/sort/loading/empty controls, auth forms and known generic public login/signup errors | Discovery reason text, queue challenge/resume/wait details, shared cards, some legacy archive views and pagination |
| /home | Primary headings, section controls and links | Database-generated recommendations and some feature notices |
| /faq | UI headings, search, help CTAs, admin form labels and empty/error shell | FAQ data untouched; admin editing confirmations and status |
| /feed | Core discovery heading, explanations and empty state | Recommendation reason categories, actionable labels and cards |
| /posts | Primary heading, signed-out gate, composer and empty state | Thread/comment/dialog/reaction/details and toast flows |
| /library | Gate, reading controls/status labels, library shell and primary sections | Shelf creation, details, dates, progress, card text, toasts |
| /works/[id] | Reader loading, work actions, rating/status, kudos, comments, chapter nav, offline and preferences, report label; original work language | Related works, contextual visits, some dynamic toasts/confirmations, existing author-provided report labels |
| /write | Writer Home heading and controls, local editor, toolbar, import and find controls | Templates, image edit dialogs, advanced document options, dynamic notices |
| /write/[draftId] | Cloud editor core, status, controls, fields, dynamic editor accessibility, chapter board/outline and Writer Experience primary labels | Advanced Workspace state/actions, import/export, snippets and collaboration details, all form errors, templates and image tools |
| /settings/profile, /users/[username] | Main profile labels, account gate, links | User media dialogs and preferences, form errors, dynamic profile labels |
| /settings/appearance | Main appearance controls | Full palette/frame names, custom media wallpaper, appearance copy and toast text |
| /cover-studio | Main headings and fields | Advanced CSS import/export, validation, bindings and response text |
| /mascot | Main headings, load/play controls | Scene/mood names and gallery feedback |
| /notifications | Main heading, signed-out/empty/loading and category accessibility | Dynamic notification summaries, dates, category buttons |
| /auth/error, /auth/recover, /auth/update-password | Main entry form copy, account switch and controls | Recovery response messages, queue challenges |
| /admin/ads (Nova Partners private editor) | Main fields, choices, local draft/save/preview/validation feedback, no external URLs, original creative content preserved | Shared Admin sidebar/body, new partner destinations/preview changed by another agent and not yet reconciled; private-only release invariant retained |

Common navigation (NovaHeader, WorkspaceShell, legacy shell and skip link) has translated labels and language selectors. Other pages using NovaHeader inherit localized navigation, not their body. The 62 route-page source inventory cannot be counted as fully localized.

## Remaining by route family
1. /classics and /classics/[slug]: browse and reader. Default metadata already English; author texts not translated.
2. /works/[id]/{contribute,export,manage,schedule,versions}: contribution, management, offline/export and chapter history.
3. /write/[draftId]/collaborate; /publish and /publish/[draftId]: complete writing and publication flows, forms, import/export dialogs and validation.
4. /dashboard and /dashboard/{analytics,comments,works,library}, /dashboard/library/{collections,series,shelves}/[id]: Creator Studio body.
5. /fandoms/[slug], /tags/[slug], /characters/[slug], /relationships/[slug], /collections/[id], /series/[id], /shelves/[id]: taxonomy/collections.
6. /settings/{blocks,notifications,privacy,support}, /collaboration, /beta/[token]: account and communication settings.
7. /sac, /sac/staff, /support, /support/[username], /advertise, /monetization-preview, /trust, and new /partners: all body text and user-facing flows; keep payments inactive unless separately approved.
8. /legal and /queue: professionally reviewed separate PT-BR/EN legal documents; mandatory consent/version consistency; wait, capacity, challenge and errors. Do not change queue or legal contract logic.
9. /admin/[[...section]] and /moderation, aside from Nova Partners editor: body and confirmations.
10. /offline, not-found, error boundary and service worker offline fallback; miscellaneous route loading states.
11. Shared work cards, shelves, toast and confirmation dialogs, dates, plurals, labels and metadata. Continue dictionary audit. Do not translate data values.
12. QA all actual route views at 320/390/1366 px with English/Portuguese, keyboard, theme variations, physical mobile, screen readers, actual authorized QA fixtures, no production. No full-site certification yet.

## Merge notes for root's newer Nova Partners work
This isolated patch was rebased onto released visual and private-partner files. app/nova-appearance.css, app/nova-ad-preview.css, app/admin/layout.tsx, components/admin/admin-center.tsx, lib/nova-partner-drafts.ts, private styles and Python prototype are unchanged in the diff. The new clickable internal /partners page, RPC-backed published notice, and newer private destination/model UI were announced after this work began. They must retain new logic: app/page.tsx reads public_get_partner_notice server-side; LandingPage receives notice: PartnerNotice|null; NovaPartnerNotice receives published notice prop. Do not restore hardcoded campaign text, the old inert banner, or old destination options. Admin-managed published text is NOT translated automatically; translate only interface labels, and explicitly declared language metadata if present. The new ManagedPartnerNoticeAdmin controls and /partners page await localization after reconciliation.

- components/ads/nova-ad-preview.tsx: only port translated notice copy and locale/lang/accessible labels onto the current internal-link banner. Do not remove its new navigation.
- components/admin/nova-partners-admin.tsx: port translated text/feedback and authored-content preservation onto current editor, not old routing/model behavior.
- components/landing/landing-page.tsx: preserve current import/render of partner notice while retaining translations; no reorder.
- Full patch, core-only patch (excluding landing/ads/admin partner implementations), separate landing overlay, and partner overlay are delivered to root. The overlays are reference diffs, not safe to apply unchanged after the new RPC work. Retest updated partner internal navigation separately; the previous baseline test expected no link on the notice, intentionally not applicable to the new internal destination.

## Verification
Typecheck and diff check passed. Webpack full build passed with mock-only synthetic localhost credentials. Turbopack linked-dependency limitation remains environment-only. Unit checks: five passed. SSR assertions: eleven passed, covering English headings, document language and selector state on core public routes. Chromium first-tranche browser smoke passed 320/390/1366 including interactions, refresh, auth registration UI and overflow; authenticated synthetic fixture 75 assertions passed for the reconciled pre-/partners baseline, including author text preservation, Reader, Writer switching without save, both toolbar language labels, private preview creative preservation/local save, and no page errors. No production data touched. Final rebuilt candidate: enhanced public smoke passed 320/390/1366 including cross-tab storage synchronization, client-side link navigation, refresh, title metadata, login/register switch and overflow; 75 authenticated assertions reran successfully after that rebuild. Browser fixtures used only localhost and synthetic data.

## Reconciliation with the managed banner and reference-led dashboard
The next local tranche reconciles the three overlays with the actual managed banner code. The server RPC and published snapshot remain unchanged; public CTA/ARIA is localized, administrator-authored title/body are preserved exactly. The /partners page and managed administrator editor interface are localized. Creator Studio receives a real recent-draft continuation card, accessible pressed tabs, two-column mobile navigation, clearer metrics and an opt-out-respecting subtle action motion. This is a partial UI translation, not an all-routes certification. Some dashboard inline counts and dialogs still need a full linguistic review.

Verification of combined local synthetic candidate: 111 browser assertions across 320/390/1366, 16 unit/static SSR checks (homepage is dynamic and tested via the mocked RPC). Complete webpack build and TypeScript. Tested original reader/writer content, language changes without saving, navigation to /partners via the live managed notice, both admin editors, dashboard draft continuation and overflow. No real account, data, hosted mutation, payments or external link activation. See NOVA_REFERENCE_DESIGN.md for design decisions.
