# Archive Nova — hosted free QA handoff (2026-12-25)

## Read-only inventory

- Supabase project `archivenova-qa`: ACTIVE_HEALTHY, us-east-1, PostgreSQL 17.12. Production is separate; no data or settings changed in either project in this review.
- Hosted migration history has 16 applied batch records. Last batch `qa_adaptive_capacity_stage_disabled` (20261224050640) corresponds to source migration #41 (`20261224050600_nova_queue_adaptive_capacity_stage.sql`). These batches were previously mapped to 41 source migrations; do not replay them blindly. The 41 later source migrations below are staged, not yet verified on hosted QA.
- Read-only schema census in hosted QA: 67 public tables, zero without RLS; 157 public and 11 Storage policies; 28 public SECURITY DEFINER functions executable by anon, two non-internal triggers on `auth.users`. The previous 27-grant snapshot preceded the private post-media reader helper; the currently observed 28 count is not the target after staged changes. `track_ad_event` is still present in that grant inventory and its revocation is staged (#54). Do not infer policy correctness from counts alone; compare identities, grants and predicates at each batch.
- Vercel project `archive-nova-ewp5`: newest inspected preview for `nova-edges-security` is READY, commit `09e9d14b7953fcf37fa9bb9d9f565d50c8dd63f2`, non-production target. [Preview under protected access](https://archive-nova-ewp5-l6q51n04k-gabriel31249090s-projects.vercel.app). READY means build completed, **not** that hosted database/API feature checks have passed. Older production uses separate environment configuration.
- 82 migrations have passed locally with synthetic Auth/Storage/Cron fixtures; local restore test passed 128 checks. Local capacity and CSS/browser results are not hosted production measurements. Additional contracted cost: R$0. No new service or paid plan.

## Metadata parity and local batch checkpoints

The exact same read-only structural census was run against hosted QA and a local disposable PostgreSQL reconstruction through source migration #41. All seven category counts **and deterministic fingerprints** matched: 67 public tables, 548 public columns, 157 public policy definitions, 11 Storage policy definitions, 28 anonymous-executable public security-definer signatures, 197 public security-definer effective grants and two custom Auth triggers. This compares structural metadata and canonical policy predicates, not actual rows, function bodies, external Auth configuration, indexes, provider behavior or semantic security. It is not a cryptographic proof of database integrity. No hosted data was read or changed. The full local continuation produced baseline checkpoints #53/#62/#71/#82; each is recorded in `NOVA_HOSTED_QA_CENSUS_20261225.json` and can be compared read-only after approved batches. Final local #82: 69 public tables, 568 columns, 162 public and 16 Storage policies, 31 public anon-executable definer functions, 238 total public definer functions, 2 Auth triggers. Broader prior census includes private-schema functions, so those numbers differ.

Reproduce locally with `node scripts/nova-native-qa/qa-schema-parity.mjs` (embedded PostgreSQL dependency, loopback only, disposable fixtures). Optionally set `NOVA_QA_CENSUS_BASELINE` to a JSON array of a fresh authorized read-only result of `scripts/nova-native-qa/qa-schema-census.sql`; the test reports and fails for any mismatch. No connection to a hosted database is made by the local script.

## Before the hosted write session

1. Group the remaining approval requests for the owner; continue reversible local tasks meanwhile. Confirm the target is only the free QA project, credentials are server-only, no real data, emails, payments, ads or production writes. Reconfirm the environment's plan/quotas and running build SHA. Do not change existing QA flags automatically.
2. Compare actual QA schema, RLS, grants, Auth hooks, migration ledger and Storage policies to expected #41 baseline; detect drift and stop if unexpected. Snapshot the QA schema/fixtures and verify restore path (no real account data). Preserve batch history; do not reset a remote database.
3. Apply staged migrations in dependency order. Review each migration's locks, grants and public API compatibility; run a named batch in a transaction where SQL permits, reconcile history and test before the next batch. The proposed groups below are review boundaries rather than executed deployments. Do not publish secrets or grant service-role capabilities to the browser.
4. After each batch: check schema versions, flags, role grants, RLS, API compatibility, logs and side-effect counts using synthetic fixtures. For irreversible or unexpected changes stop, document, and request approval. Final hosted checks must cover queue/direct signup bypass, legal version, auth recovery + immediate login, multi-account access, writer/image/cover isolation, social blocks, admin roles, and regression of existing features.
5. Isolated free QA load testing only, gradually ramp against quotas with stopping thresholds and cleanup. No external stress on production. Leave real monetization/recovery email disabled without approved configuration. No production merge, promotion, domain change, or database alteration is included in this plan.
6. Confirm actual hosted browser flows and visual QA at the deployed SHA, including mobile and accessibility/manual testing; run production backup/restore and complete release gates separately using `NOVA_RELEASE_AND_ROLLBACK.md`.

## Ordered staged migration manifest

SHA-256 of the exact local SQL file, not the applied database schema. Recompute before the approved write session. Count: 41.

| # | Source file | SHA-256 |
|---:|---|---|
| 42 | `20261224060100_nova_poll_integrity.sql` | `cbf388a834969288f689b473ee3d781e884c39426d585ada7e7bb249acf4bf57` |
| 43 | `20261224073100_nova_draft_review_integrity.sql` | `273b572e7fb9c5ebac1aec0f04498bcaec4649ea7ea1c199c59c04611798b080` |
| 44 | `20261224073500_nova_list_membership_visibility.sql` | `4abb4dfb88c8771640165c16f4e3a10243543767131bfc5b9d9bcfd6081c7350` |
| 45 | `20261224073700_nova_contribution_visibility.sql` | `38f47e098d0fae1a52dc6c77510e77558fdc3937222ac6758938e249f23efe0c` |
| 46 | `20261224090100_nova_public_stats_efficiency.sql` | `72bc16e3ce88f003b2ccc4b5b97535c79739c40db86e7e20642a9cc18d2e2a96` |
| 47 | `20261224093100_nova_search_taxonomy_efficiency.sql` | `00425cc6a1e349b425f4d9c0ee1aa4187ab6928f3b14d49ef5d42981883e5cd8` |
| 48 | `20261224110000_nova_report_integrity.sql` | `9b0a9accbd438e46749ad2f027c166028717d5d87bb70d76ed62a94cbd63f69b` |
| 49 | `20261224133000_nova_comment_integrity.sql` | `94c781b65b60b4d0371b08371a0c8c441374a61f37a0e3f3156308104be288e5` |
| 50 | `20261224143000_nova_hit_integrity.sql` | `8dd0b6cf3016c22835816812d5d5d446aee72fc39556a44509c6fbfa3bf9d942` |
| 51 | `20261224150000_nova_social_integrity.sql` | `b189c8879130a94de65cdf4433422cd7ece9252a5db35bdc2c9d145fde908fcb` |
| 52 | `20261224150500_nova_chapter_notification_privacy.sql` | `01c0ae29d598d0ed572d254793e9873bf7b1cf4870edf82230c8ba2aee5762ec` |
| 53 | `20261224153000_nova_library_progress_integrity.sql` | `ea26b76f85c7d2f01302e1a1d6fece71ea7912e012fe9eaeabdd043ac4d0b007` |
| 54 | `20261224163000_nova_sponsored_metrics_integrity.sql` | `e4abc98064411f89bad264971886d7a05247d7886b02db59e0d61e49edf9df71` |
| 55 | `20261224163500_nova_ad_request_integrity.sql` | `1580cd84a625851148d79068456c29f9c09f2ecb004ae8eed0a5a8ea4a437d50` |
| 56 | `20261224170000_nova_support_integrity.sql` | `4e9b14b20e4560aee3ef156c0fe29644d14295568d63eb831459066c4cdb555c` |
| 57 | `20261224173000_nova_work_engagement_integrity.sql` | `e68fdf6f38f1c7b87bdf6b36ae3fbce49a1f95ac64b0ca8b4ce54bbb8e415a0b` |
| 58 | `20261224180000_nova_community_post_integrity.sql` | `1dec3eb673095a1b9474002cc9f4fd5f3654892097e184dc38e99176f34dc6ee` |
| 59 | `20261224183000_nova_writer_publish_integrity.sql` | `cac2953d24502bcbb585a7b470dac5f0a70fdf6bd37070b6f3de86d6b591bda6` |
| 60 | `20261224184500_nova_writer_literal_search.sql` | `31d31adb14bc82e3716e770a31fab2815516bc1f8b51ad14242e9ae5b11993b5` |
| 61 | `20261224185000_nova_writer_private_images.sql` | `33bc42f837193f120293535f95f77b75976441a729b418e6899736d099d55658` |
| 62 | `20261224194800_nova_writer_text_only_replace.sql` | `6a333452c10278a64d8b24106155a5aca176b58455aaca82d15b59d068931a32` |
| 63 | `20261224212101_nova_work_cover_assets.sql` | `ba37a991be12d83a4bbaf8fa3f105fd98ddab50d87b1751b592e8a1ac5fc7eed` |
| 64 | `20261224220156_nova_profile_media_assets.sql` | `3c83fa28f68f3a01fe70991eb4d041db7865d455ea066ac7d69795697d5c507c` |
| 65 | `20261224224204_nova_profile_avatar_manifest.sql` | `af40776016ee4d7eff380465341795737097cd35c10385b94cba6272f26aa5b5` |
| 66 | `20261225000138_nova_profile_media_reports.sql` | `2da5e846e35c994576d07d6d52c27f6c398542b8538832f0658e6423b21825f7` |
| 67 | `20261225004130_nova_profile_media_retired_cleanup.sql` | `7774d7ffb39796e034cdf6a812775e9be9d105094a8f87604d4e20edd119595d` |
| 68 | `20261225010134_nova_profile_legacy_visibility.sql` | `28df623d713ad83a719a3d47652dbe04d501d53a8dd3610a7b6b90520f29d9a5` |
| 69 | `20261225011010_nova_profile_media_upload_stage.sql` | `ca861a314f8303e805acf988edf286cf1b391580adf7a57b3a7c1b23a73b1da3` |
| 70 | `20261225013156_nova_work_cover_lifecycle.sql` | `58394e3c5fd0c1004ee8843eb1bd227d4f45f0be4fd2874fd00e7650ddca204a` |
| 71 | `20261225013551_nova_media_maintenance_discovery.sql` | `d8d5914df32aabb9e2bd018f1489c5119c2121015acdd2a170a880fddabb711c` |
| 72 | `20261225015102_nova_shelf_order_sync.sql` | `6943216a9f4c98f7e25e4d8d51e96a68572d288dbca97fe0581dbe140a1c4a1e` |
| 73 | `20261225020416_nova_list_owner_privacy.sql` | `7d52d768f214309d36b9757a4095241305fa3eeb672bf81d05e78bae011b683c` |
| 74 | `20261225023200_nova_appearance_sync.sql` | `907eeb7bb766cae679d30c5c1db47a1afa8cd69f063865bc0b24cf45e5f843a2` |
| 75 | `20261225030200_nova_profile_calendar_support_privacy.sql` | `93f184d04ef00f60c1b814fb8c7b47dc8817cacabe12d00a979d55766dd32d81` |
| 76 | `20261225030800_nova_block_management.sql` | `9a612bf04da90f3f5df1904c2b76a966a766e9e6e5b78a233e253fbc53cb8b8b` |
| 77 | `20261225031000_nova_taxonomy_discovery_privacy.sql` | `f450ffbdcb57efa50df94cbe370ba725747ef7313c29d230f1e745d218ab0a83` |
| 78 | `20261225032100_nova_recommendation_resume_privacy.sql` | `6d1c0ea4889b20a9649cfd9cf8a1062f4b8c12bc44fcc17a77e8ad757dd47659` |
| 79 | `20261225033300_nova_social_notification_privacy.sql` | `fcba7421471b5c65c5cf705febffe3389ded8163994797a0b54ba95afa3c4979` |
| 80 | `20261225033800_nova_collaboration_invite_integrity.sql` | `57d901e2c18899f964b269c8a2304ef0599808c8b628e29d7816c05d83415e2d` |
| 81 | `20261225034700_nova_extra_palette_copy.sql` | `887dba5127f9c60bfb5360f7beef0279cee90a5c0714e1f8406a5806f43853d9` |
| 82 | `20261225051900_nova_pseud_visibility.sql` | `476415c6f99ccc890fd46f855d8025b80c03a45eb2eaf4ce60ef8c8e01023777` |

Review boundaries (sequential; do not reorder):
- #42–53: polls, drafts/lists/contributions, statistics/search, reports/comments, reads/social, notifications/library.
- #54–62: sponsored/support/engagement, posts, writer publish/search/private assets.
- #63–71: cover/profile media, report/retirement, upload and lifecycle/maintenance. Validate object access and never delete real objects.
- #72–82: shelf and appearance synchronization, profile/support/block, taxonomy, recommendations, social/collaboration/palette/pseudonym visibility.

All four groups remain pending hosted write + validation. The original checklist status is unchanged by this read-only inventory.

### Updated preview observation — 25/12 02h07 MT
The development commit `8a0ec7b150a347565eb822179d05f433ae14c90d` reached READY as a non-production preview. Subsequent commit `31009dc4945ee8643a1744cf6b6b6d5344554e2c` is present and verified on GitHub; Vercel did not create a deployment for that SHA and GitHub combined status reports Vercel failure with the provider's `build-rate-limit` target. Last READY preview therefore does not yet include the lossless GLB. Do not upgrade, manually retrigger, bypass limits or promote an old/incompatible preview. Continue local validation and consolidate changes; verify the latest exact SHA when free builds become available. No production change or additional cost.

### Preview and grouped review — 25/12 04h00 MT
Read-only Vercel deployment inventory confirmed both `430155534f6b4e7c1c6a69dbb68efc3ad1a80d5e` and `2dd7e4ad700d69fa1c505ceddaf379d662b7ac1f` READY, each with non-production target. Latest observed preview: https://archive-nova-ewp5-rhhtg28sw-gabriel31249090s-projects.vercel.app. No manual deployment, promotion or configuration change. The owner decisions and remaining release gates are consolidated in `NOVA_RELEASE_DECISIONS.md`; the prior hosted census/migration ledger has not been re-applied or written.

### Hosted execution update — 25 December 08h30 MT (supersedes pending inventory above)
The owner approved the free empty QA and explicitly accepted the reconstructed #41 local restore checkpoint, not a direct hosted dump. Exact staged hashes verified. Source #42–45 and #46–53 were applied as two hosted batches, ledger versions 20261225115116 and 20261225115517; after each, all seven read-only structural fingerprints matched the corresponding local boundary and all checked user-content/storage counts were still zero. **53/82 hosted source migrations confirmed**, 29 remain. A native approval card for #54–62 was issued; latest hosted ledger still ends at #53, so do not assume or replay that batch without checking the actual outcome/approval. See NOVA_HOSTED_QA_EXECUTION_20261225.md. Hosted functional, legal, capacity and production gates remain open.
