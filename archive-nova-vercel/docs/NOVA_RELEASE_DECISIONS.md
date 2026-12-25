# Archive Nova — decisions and release gates (25 December)

This is a consolidated handoff, not a request to approve production changes or to purchase a service. The development branch remains separate. Finish independent local validation while the owner is away; collect decisions only when they are needed.

## What can continue without a hosted write

- Maintain the original 155-item checklist and the separate experience checklist; differentiate implementation, local validation and hosted validation.
- Run compiled builds with feature flags on and off, local synthetic role data, keyboard/mobile/desktop checks, supported browser engines and screenshots. Complete visual and functional defects before final regression.
- Review the release documentation, migration order/compatibility, free-plan constraints, and rehearse logical backup/restore on disposable data.
- Keep the public website, existing accounts, data, billing and flags unchanged.

## Decisions to group for Gabriel

| Decision | Meaning | Before action |
|---|---|---|
| Isolated Supabase QA | Apply the already staged, reviewed migrations in batches to ArchiveNova QA only, then test synthetic accounts and role journeys | Reconfirm free plan, project identity, baseline parity, snapshot/restore, exact ordered manifest and stop conditions; no production access or writes |
| Registration configuration | Validate immediate login and the queue end-to-end on free QA, with legal draft acceptance clearly identified as test data only | Keep existing production signup/auth settings; assess free capacity based on measured results, not desired 300/3,000 |
| Conditional verification | Configure a free test widget for QA if appropriate; the owner completes any real provider challenge manually | Server-only secrets, QA-specific hostname/configuration; no forced CAPTCHA for ordinary visitors, no real challenge automation or fees |
| Account recovery | Decide on a permissible free email sender and verify recovery on isolated fictional accounts | Do not send actual email or activate recovery until configuration is confirmed; no mandatory registration email confirmation |
| Legal publication | Confirm the responsible controller, contact and actual terms/privacy/copyright/cookie/minor policies, including applicable retention/deletion decisions | Prospective legal text remains a draft until responsible review; no effective consent to an unfinished document |
| Visual, device and partner gates | Provide banner location/art and test actual devices/browsers that remain unavailable in the local lab; confirm partner permission separately | No announcement, partner publication or banner invented from assumptions |
| Monetization/mascot | Keep optional creator support and commercial plans as disabled previews | Separate future decision about payment ownership, rights, fees and manufacturing; basic writing/reading remain free |
| Stable publication | Review the actual hosted QA evidence, backup/restore, compatibility and rollback; decide whether to release | Separate approval after QA; production promotion, database changes and paid services are not covered by previous local/QA test authorization |

## Last confirmed evidence

- The non-production Vercel preview for commit `2dd7e4ad700d69fa1c505ceddaf379d662b7ac1f` was READY in the 04h00 check. This confirms a build, not hosted feature correctness.
- The prior isolated hosted QA read-only census matched source migration #41; the subsequent 41 staged source migrations have been tested locally, not applied to hosted QA. See `NOVA_HOSTED_QA_HANDOFF.md` for the ordered manifest; reconfirm rather than assuming a still-current baseline.
- Local tests use fictional data and do not establish free hosted capacity, physical browser compatibility or legal compliance.
- Additional contracted cost: R$0. No production changes, paid subscriptions or actual payment flows have been authorized or performed in this round.

Use this decision list at handoff, alongside `NOVA_CHECKLIST_STATUS.json`, `NOVA_FINAL_AUDIT.md`, and `NOVA_RELEASE_AND_ROLLBACK.md`. Do not mark a hosted, legal, physical-device or production task as complete solely because local code/tests exist.

## Owner's QA decision and hosted checkpoint — 25 December 08h30 MT
The owner accepted proceeding solely on free empty QA with the reconstructed local #41 checkpoint, explicitly not a hosted dump; production backup gate is unchanged. The first two hosted batches now map source migrations #42–53, with exact metadata parity. Current verified boundary #53/82; #54–62 approval card was issued but the latest hosted migration ledger does not contain it. Hold until verified. All separate legal, provider configuration, actual hosted functional and capacity checks, payment and stable-publication gates remain unchanged.
