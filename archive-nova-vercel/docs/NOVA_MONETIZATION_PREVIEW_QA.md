# Nova Patron / Nova Partners / literary storefront — fictional beta

## User intent and boundary
Free reading, writing, publishing and basic personalization remain the default.
Opt-in voluntary support and original/licensed works are potential future revenue sources, not requirements for any existing user.
The laboratory route is `/monetization-preview`, behind `NEXT_PUBLIC_NOVA_MONETIZATION_PREVIEW=false`. With the flag off the page returns 404 and its link on project support is absent. Styles are imported only by this route.
The flag is a visual preview switch, not a payment feature. No provider, real transaction, PIX generation, payment card or bank information, external checkout, contact form, campaign placement, commission, account badge, publication, entitlement, analytics or persistent preview data is added.
Existing direct support and existing advertisement flows are left untouched. No actual price, fee, partner, account or authorization is asserted. All authors, books, chapters and promotions in this screen are fictional. The sample prose is original test text.

## Implemented
- Nova Patron: project/fictitious author destination, simulated voluntary amount with integer-cent bounds and two-decimal format, optional recognition without benefits, explicit simulated confirmation and reset. Invalid values cannot submit.
- Nova Partners: example labeled sponsor context (home/feed/outside reading text), no purchasing ranking, no editor or chapter interruption, no actual tracking or campaign.
- Vitrine: free book first/default, sample optional paid works with illustrative pricing, 3D cover card, synopsis and freely visible sample first chapter; no actual checkout or unlock. Author's local preview selection is free by default and requires fictional rights confirmation before a paid price example.
- Mobile compact navigation, theme-aware panels, no dependencies, no extra media, keyboard and touch target checks.

## Validation
- TypeScript and hosted-style Next.js build locally passed in both flag states.
- 156 browser checks at 320, 390, 768, 1366 px, light and dark, including 12 axe scans, valid/invalid amounts, optional badge, free sample, paid example rights gate, no mutation/external request from actions, no persistent preview storage, refresh reset, viewport and touch targets.
- 3 default-off checks: 404, no preview content, no support link.
- Screenshot evidence local; images depict test content and demonstration currency, not real offers. Production remains unchanged.

## Before any live monetization
Confirm eligible legal/financial responsible person and platform terms; verify original/licensed rights, contract and tax/reporting obligations, transparent pricing/commission and refund policy, privacy and age protection, hosting eligibility, provider conditions and cost. Implement actual server-side purchase/entitlement validation, idempotent verified webhooks, refunds and reconciliation in isolated tests; a checkbox or visual paywall is not authorization. Review content and sponsorship placement, get approval, and measure hosted QA capacity. Do not activate any provider or payment until those prerequisites are satisfied.

## English release-note addition (preview, not live)
✦ **NOVA PATRON — voluntary support laboratory:** explore an optional contribution experience and a demonstration acknowledgement. No subscriptions or payments are active.
📚 **LITERARY STOREFRONT PREVIEW:** fictional free and optional paid examples, synopsis, first-chapter preview and author publishing-choice simulator. Reading free works and creating stories stay free.
🤝 **NOVA PARTNERS — sponsorship concept:** clearly labeled fictional placements outside the reading text and editor. No campaigns, partners or trackers are active.
🔒 **IMPORTANT:** the beta is an isolated demonstration. Real pricing, fees, purchases, rights and payment systems have not been launched.
- 25 existing public profile and support recipient/session browser regression assertions passed.
