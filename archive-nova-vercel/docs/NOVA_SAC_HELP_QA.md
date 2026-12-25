# NovaCare mascot: verified FAQ retrieval and site discovery

## Scope / implementation

The optional mascot card in `/sac` gives logged-in users and visitors access to a simple Portuguese-language help assistant. It is gated by `NEXT_PUBLIC_NOVA_MASCOT_PREVIEW=true` (off by default). It has two modes:

- **Dúvida sobre o site:** retrieves up to 120 current **published** `faq_items` once when the panel opens, with a strict `published=eq.true` filter. It also rejects unpublished/malformed rows locally, including if an admin session or buggy backend returns drafts. Accent-insensitive, conservative title-term matching and a fixed set of Portuguese synonyms find related FAQ entries; answers are quoted as plain text with their source question and category. It refuses to fabricate answers, and routes clear navigation questions to known, existing pages.
- **Encontrar obras:** prepares a user-confirmed link to `/explore?q=...`, preserving the exact title, author, fandom, or tag through URL encoding. Clicking that link goes through the existing Explore component and its normal `search_works` RPC, so existing visibility rules, filters, and permissions still apply. The assistant does not claim to have found or verified search results before the user opens Explore.

The help interface tells users it is **not a trained AI**, and that individual issues require human support. The mascot uses local static head expressions, the paper-note poster for a prepared search, and the writing-note poster for individual support. No autoplay, overlay, sound, external images, WebGL, or animated downloads are used here. The feature is free and adds no package, database migration, backend or external inference endpoint. Training a large model is not part of this change.

## Safety and privacy boundaries

- The question itself is **never sent** to the FAQ backend. Only a bounded published list is read; retrieval is in browser memory and collapsing the panel removes the transient state. Account switching unmounts the assistant with the rest of NovaCare. No cookies/localStorage/telemetry for the assistant.
- No arbitrary route, link injection, HTML rendering, or AI prompt interpretation. User input is rendered as escaped text; search links are made with a fixed same-origin path and `URLSearchParams`. Link prefetch is disabled so the term is sent to Explore only when the user opens the search.
- Prompt-level warning against personal/confidential data; common obvious e-mails, URLs, long numeric identifiers, password/token assignments are rejected. This is intentionally not described as a comprehensive secret scanner.
- For private/account-specific cases or ambiguous/no related FAQ matches, the existing authenticated ticket composer (or existing guest login flow) is offered. It does not prefill or submit a ticket. The user chooses what to send. Existing support permissions, RLS, rate limits, ticket status and staff workflows are unchanged.
- Network failure retains the normal SAC path. No production data was used in validation.

## Verification

- `node --experimental-strip-types scripts/nova-queue-qa/sac-help-unit.mjs`: **76 assertions passed** for normalization, published-only rows, safe bounded matching, disambiguation, navigation, sensitive-input handling and URL encoding.
- `npm run typecheck`: passed.
- Browser fixture `scripts/nova-queue-qa/sac-help-ui.cjs` targets a synthetic local Supabase service on port 3119 and Next on port 3163; tests reflow at 320/390/430/1366, both themes, real FAQ and search entry points, guest/human fallback, error/race, no leaked draft, no injected HTML, and no animation download. The same fixture has a flag-off mode. **138 browser assertions passed** on the combined build: 4 viewports, real search entry point, privacy/escaping, error and race handling, guest and human fallback. 8 axe audits (2 themes × 4 widths) found zero automated violations, 2 incomplete checks per run requiring human review. Screenshots inspected for light/dark phone and desktop. Flag-off fixture remains available for the separate off build; not counted as executed yet.
- Existing `support-ui.cjs` remains the support transaction/race regression suite.

- Flag-off fixture: 3 assertions passed; no assistant UI, FAQ read, or mascot media request. Existing support regression: 52 assertions passed.
