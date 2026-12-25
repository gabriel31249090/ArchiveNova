# Mascot comment stickers (development preview)

Feature gate: `NEXT_PUBLIC_NOVA_MASCOT_PREVIEW=true`. Default off; a known saved sticker remains legible as plain text while the flag is off. No production migration, dependency, storage bucket or external media service is required.

## User flow

- Expand comments on a community post while signed in.
- Open **Figurinhas Nova**. Choose **Expressões** (Feliz, Carinho, Surpreso, Pensativo, Triste, Bravo) or **Corpo inteiro** (Acenando, Agradecendo, Pulando, Festa, Lendo, Correndo, Sonolento, Buscando um livro, Escrevendo) and **Estática** or **Animada**.
- Confirm using **Comentar figurinha**. A sticker is a stand-alone comment; an unfinished text comment is kept intact. The same comment counter and pending lock handle both types, so double clicks cannot send two comments.
- All readers get the small static art. Animated comments add a **Reproduzir animação** control, never autoplay. Playback is permitted only on-screen with full effects, normal motion, without data saver, in an active tab, and outside the high-contrast palette; disabling any condition restores the poster and never resumes automatically.
- A one-shot animation returns to its poster so the reader may explicitly repeat it. The expression label is available to screen readers and is also the readable fallback if art fails to load.

## Data and security

The existing `post_comments.body` remains text and uses an exact versioned token, such as `[[nova-sticker:v1:happy:still]]` or `[[nova-sticker:v1:heart:animated]]`. The vocabulary has 30 recognised stand-alone tokens: six head IDs, nine body IDs, and two fixed modes; all original tokens remain compatible. Unknown, mixed or malformed strings are rendered as ordinary React-escaped text. The renderer never accepts a user URL, path, HTML, script, remote GIF, or file upload. Paths are derived solely from the bundled allowlist. No new Supabase permissions or endpoints; registration, post visibility, existing anti-spam guards, moderation, and existing comment RLS continue to govern the same insertion. Older clients show the text token rather than loading arbitrary content. With the preview off, upgraded clients show an accessible plain-text description with no asset fetch.

## Test plan

- `node --experimental-strip-types scripts/nova-queue-qa/mascot-sticker-policy.mjs`: 161 assertions passed (token round trip, all known asset locations, unknown ids/modes, malformed values/URLs/markup, exact token only).
- `CHROMIUM_EXECUTABLE=/tmp/chromium node scripts/nova-queue-qa/mascot-sticker-comments.cjs` after the local preview build using the mocked Supabase URL `http://127.0.0.1:3119`; 157 assertions passed for authenticated picker, static/animated comments and fallback, duplicate click, rate-limit failure, normal text comments and preserved draft, absent guest/disabled picker, motion/data-saver/contrast restrictions, explicit replay, one-shot poster restoration, scroll stop without resuming, real bundled 224px posters, screenshots and layout at 320/390/430/1366px. All eight automated axe runs (both themes at four widths) returned zero violations, with two incomplete checks in each run that still need human review.
- Preview-off build: 4 assertions passed; no mascot file request, known tokens use plain-text fallback. Community regression: 62 assertions passed.
- Combined development build and typechecks passed. Eight browser PNGs captured; inspected picker in dark mobile/desktop and sent comments in light mobile for readability and overlap. Preview-off fixture passed. No claim of hosted QA or physical-device validation.

### 30 FPS revision
The six versioned reaction IDs and comment controls stay unchanged; all posters and animated assets are now 224×224, 30 frames over one second. The original star is the only eye, with heart morph, animated emphasis, thought bubble, tear and a single eyebrow. All 161 policy and 157 local browser assertions were repeated, with the revised dimensions and motion gating.


## Inline emoji picker and full-body collection

Version extension: the **Emojis** control inserts Unicode emoji directly into ordinary comments or one of the six Nova head shortcodes, e.g. `:nova_feliz:`. The input shows the shortcode and an inline rendered preview; after publishing it becomes a static head image with accessible text. Normal emoji remain Unicode (including multi-codepoint families and skin-tone modifiers); insertion preserves the caret and grapheme boundaries and rejects overflow instead of truncating. Six categories, accent-insensitive search across the catalog, keyboard arrow/Home/End navigation and Escape closing; 44px minimum taps. Ordinary Unicode remains available with the mascot preview off. The preview gate controls all Nova artwork, and disabled inline Nova tokens fall back unchanged to their original plain text.

The renderer maps exactly six inline tokens, renders at most 20 local static head images per comment, escapes all other content, and never renders arbitrary URLs/HTML. Exact whole-comment tokens continue to select still or one-shot animated stickers. Nine body expressions reuse same-origin 224px visitor posters and 1.6s clips; six head stickers keep 1s duration and previous IDs. Animated assets are loaded only after explicit playback under the same motion/visibility/data-saver gate. The draft stays intact when sending a separate sticker. Existing `post_comments` writes/counters/limits/RLS/moderation still apply; no schema change.

- `node --experimental-strip-types scripts/nova-queue-qa/comment-emoji-policy.mjs`: 91 new assertions passed (finite vocabulary, Unicode grapheme preservation, selection/length handling, search, limits, malformed content and exact fallback).
- `node --experimental-strip-types scripts/nova-queue-qa/mascot-sticker-policy.mjs`: 266 total assertions passed (including all legacy head and all new body IDs/modes/file paths/durations).
- `CHROMIUM_EXECUTABLE=/tmp/chromium node scripts/nova-queue-qa/comment-emoji-browser.cjs`: 194 browser assertions passed in synthetic QA, 320/390/430/1366px; mixed inline Unicode + Nova, family/skin tone intact, keyboard/search/category, max 20 heads, rejected markup and unknown tokens, 9 body posters, explicit clip playback/reset, existing draft preserved, text send, guest and closed comments withheld. 16 axe runs returned zero violations; incomplete color contrast and label-content-name mismatch checks need human review. 16 final original PNGs captured on the combined feature-on rebuild; four distinct layouts inspected. A long label was shortened to prevent single-letter wrap on a 320px phone, confirmed visually after the final rebuild. 
- The final combined feature-on rebuild repeated all 194 new checks, the 157 original sticker-comment checks, and all 62 original community-post integrity checks (413 browser checks); 91 emoji policy + 266 sticker codec checks also passed (357 unit checks). Final flag-off build passed 7 new emoji/body assertions and 4 original sticker assertions; Unicode remains available, Nova images are never requested. No production, real-user, hosted QA or physical-device claims.
