# Archive Nova — 18+ eligibility and partner placement (QA only)
Product direction requested on 25 December 2026: an adults-only archive. **The current public site is not yet access-restricted by verified age.** Do not treat an age statement, content rating, logged-in session, moderator status, or self-declared date of birth as proof of adulthood.

## Immediate
- QA-only banner layout directly below the landing navigation and before the hero; placeholder text only. No real advertising, third-party URL, analytics, tracking, payments or age data.
- The existing public-age guard migration was designed to restrict readers to GENERAL/TEEN when enabled; it does not verify age, block every feature or enforce an adults-only platform. Preserve all existing content and accounts; no automatic removal.
- Do not publish any adult-directed promotion or grant unverified users access to adult-restricted experiences until a trustworthy verification flow, content controls, and responsible adult/legal review are implemented and validated.

## Implementation gates
1. Confirm the 18+ product policy and publish appropriately reviewed terms, privacy notice and contact. Keep an informational landing/help route, not an adult-content preview.
2. Evaluate reliable age assurance methods under applicable requirements: age-band attestation issued by a trustworthy source, with independent verification, expiry and revocation. No reliable free provider has been selected. No raw IDs, facial images or full birth dates should be stored in Archive Nova. Do not use synthetic/mock confirmations in production.
3. Store only the minimum verified age-band result on the server, bound to the authenticated account, with a validity interval and audit/appeal mechanism. Unknown/failed/expired/revoked => restricted features denied. No user-editable metadata grants access.
4. Apply the same policy to registration, public reading, APIs, discovery, posts, profile previews, uploads, external partner campaigns and caching/offline. Registration queue remains for signup, never for reading; eligibility checking is independent from load management.
5. Verify all denial/allow/error states in isolated QA with fixtures, never real identity data. Confirm preservation of legacy work/account access for age-appropriate administration and recovery; prepare rollback without erasing content.
6. Only after legal and operational review, configure a production-qualified provider and verify real integration without exposing private information. Review any partner advertisement independently for appropriateness and ensure the public landing page cannot disclose age-restricted offers.

Official guidance: [ANPD age assurance guide announcement](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes), [ANPD ECA Digital](https://www.gov.br/anpd/pt-br/assuntos/eca-digital). This technical checklist is not legal advice or a compliance certification.
