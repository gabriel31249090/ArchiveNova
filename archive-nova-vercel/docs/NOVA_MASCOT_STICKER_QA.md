# Mascot comment stickers (development preview)

Feature gate: `NEXT_PUBLIC_NOVA_MASCOT_PREVIEW=true`. Default off; a known saved sticker remains legible as plain text while the flag is off. No production migration, dependency, storage bucket or external media service is required.

## User flow

- Expand comments on a community post while signed in.
- Open **Figurinhas Nova**. Choose a head-only expression (Feliz, Carinho, Surpreso, Pensativo, Triste, Bravo) and **Estática** or **Animada**.
- Confirm using **Comentar figurinha**. A sticker is a stand-alone comment; an unfinished text comment is kept intact. The same comment counter and pending lock handle both types, so double clicks cannot send two comments.
- All readers get the small static art. Animated comments add a **Reproduzir animação** control, never autoplay. Playback is permitted only on-screen with full effects, normal motion, without data saver, in an active tab, and outside the high-contrast palette; disabling any condition restores the poster and never resumes automatically.
- A one-shot animation returns to its poster so the reader may explicitly repeat it. The expression label is available to screen readers and is also the readable fallback if art fails to load.

## Data and security

The existing `post_comments.body` remains text and uses an exact versioned token, such as `[[nova-sticker:v1:happy:still]]` or `[[nova-sticker:v1:heart:animated]]`. The only 12 recognised tokens come from six fixed IDs and two fixed modes. Unknown, mixed or malformed strings are rendered as ordinary React-escaped text. The renderer never accepts a user URL, path, HTML, script, remote GIF, or file upload. Paths are derived solely from the bundled allowlist. No new Supabase permissions or endpoints; registration, post visibility, existing anti-spam guards, moderation, and existing comment RLS continue to govern the same insertion. Older clients show the text token rather than loading arbitrary content. With the preview off, upgraded clients show an accessible plain-text description with no asset fetch.

## Test plan

- `node --experimental-strip-types scripts/nova-queue-qa/mascot-sticker-policy.mjs`: 161 assertions passed (token round trip, all known asset locations, unknown ids/modes, malformed values/URLs/markup, exact token only).
- `CHROMIUM_EXECUTABLE=/tmp/chromium node scripts/nova-queue-qa/mascot-sticker-comments.cjs` after the local preview build using the mocked Supabase URL `http://127.0.0.1:3119`; 157 assertions passed for authenticated picker, static/animated comments and fallback, duplicate click, rate-limit failure, normal text comments and preserved draft, absent guest/disabled picker, motion/data-saver/contrast restrictions, explicit replay, one-shot poster restoration, scroll stop without resuming, real bundled 224px posters, screenshots and layout at 320/390/430/1366px. All eight automated axe runs (both themes at four widths) returned zero violations, with two incomplete checks in each run that still need human review.
- Preview-off build: 4 assertions passed; no mascot file request, known tokens use plain-text fallback. Community regression: 62 assertions passed.
- Combined development build and typechecks passed. Eight browser PNGs captured; inspected picker in dark mobile/desktop and sent comments in light mobile for readability and overlap. Preview-off fixture passed. No claim of hosted QA or physical-device validation.

### 30 FPS revision
The six versioned reaction IDs and comment controls stay unchanged; all posters and animated assets are now 224×224, 30 frames over one second. The original star is the only eye, with heart morph, animated emphasis, thought bubble, tear and a single eyebrow. All 161 policy and 157 local browser assertions were repeated, with the revised dimensions and motion gating.
