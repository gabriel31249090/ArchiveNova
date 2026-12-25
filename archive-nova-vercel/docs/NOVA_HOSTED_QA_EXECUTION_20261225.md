# Archive Nova — free QA migration execution, 25 December 2026

Scope: isolated free ArchiveNova QA only, owner approval explicit. The public site, production database, payment features, actual emails and billing were not changed. This document tracks hosted schema execution and structural verification, **not** full hosted feature correctness or login/registration capacity.

## Preconditions
- Verified free organization, QA healthy, 0 accounts, profiles, works, community posts and storage objects; production not queried for execution.
- Source #1–41 mapped to 16 existing hosted batches; previous hosted batch ended at #41. Fresh 7/7 metadata fingerprints matched local source #41, 41/41 staged file SHA-256 values verified.
- Owner accepted the empty QA checkpoint reconstructed from migrations 1–41 after the local dump was restored to a separate disposable database and matched 7/7 metadata categories (836,444 bytes, SHA-256 `5c15d06e2a5ddbb997cbb6800da649d634e6b6d7e0f2d37be9bf6dd6e3de0cff`). It is **not a direct hosted dump**; do not use it as a substitute for production backup.
- Each QA batch uses exact reviewed source content in sequence, and native approval when required. After migration, check hosted ledger, structural fingerprints against the same local boundary, and zero user content. Stop on drift/error.

## Execution log
| Source migration boundary | Hosted ledger name | Version | Result |
|---|---|---|---|
| 42–45 | qa_42_45_poll_draft_list_contribution_integrity | 20261225115116 | applied, 7/7 fingerprints matched, 0 user content |
| 46–53 | qa_46_53_statistics_search_reports_social_library_integrity | 20261225115517 | applied, 7/7 fingerprints matched, 0 user content |

| 54–62 | qa_54_62_sponsored_support_posts_writer_integrity | 20261225151548 | applied, 7/7 fingerprints matched, 0 user content |
| 63–71 | qa_63_71_cover_profile_media_lifecycle | 20261225151756 | applied, 7/7 fingerprints matched, 0 user content |
| 72–82 | qa_72_82_shelves_appearance_social_discovery_integrity | 20261225152017 | applied, 7/7 fingerprints matched, 0 user content |

Current verified hosted checkpoint: **82/82 source migrations**, none remaining. All 41 staged source files were matched to their SHA-256 manifest; the five new batches are verified in the hosted migration ledger (21 total batch records). The final expected local #82 structural census matches hosted QA in all seven categories: 69 public tables, 568 columns, 162 public policies, 16 Storage policies, 31 public anonymous-executable security-definer functions, 238 effective public security-definer grants, two custom Auth triggers. All five checked user-content counts remain zero. This structural evidence is not a hosted functional or security certification. Do not replay any batch. Next: functional smoke tests with isolated synthetic data, Auth/queue/legal flows, actual hosted UI and capacity/rollback gates. Production and monetization unchanged, R$0 additional.


## Initial hosted functional smoke — 11h43 MT
- Vercel preview commit 7c62a1d815c73423200d4f11447b1f360daa2f9a READY (non-production); verified both browser/server Supabase URL variables point to the isolated QA. Existing branch flags signup/queue/legal approval/recovery remain false; legal draft preview true. The QA database queue and legal flags remain disabled; configured capacity 300 is not a measured capacity.
- Six ordinary authorized HTTP fetches returned 200 (landing, explore, classics, FAQ, SAC, explore login query). Separate real Chrome session: landing, login modal, signup form display/close without submission, explore filter selection/clear, dark theme, compact navigation, posts empty state, profile and logout. No page-level overflow/broken image on sampled Explore/Posts states; no claim about all screens or actual mobile hardware.
- Two fictional accounts created with explicit auto-confirm via the free isolated Supabase dashboard (reserved example.invalid addresses, dashboard indicated no confirmation email sent). No Auth configuration was changed. Sign-in/redirect verified for each account in the preview. Author created private synthetic document, edited title/chapter/text, saved, reloaded and saw exact content + reading mode; reader's normal Writer list showed zero drafts. Read-only QA aggregate confirmed 2 accounts, 2 profiles, 1 draft, 1 chapter, 0 works and 0 uploaded objects. These accounts are temporary test fixtures; passwords not recorded. No claim of full access control or automatic registration based on this smoke test.
- Supabase health advisor zero notices; remaining advisory groups are queued for contextual review (not proof of an exploit). Email confirmation currently enabled in QA Auth configuration; no configured Auth hook shown. The queue and legal test-only flow still needs explicit configuration in QA and normal signup validation without real emails. Recovery, payments, and production remain untouched. No COGS or paid-plan changes.
