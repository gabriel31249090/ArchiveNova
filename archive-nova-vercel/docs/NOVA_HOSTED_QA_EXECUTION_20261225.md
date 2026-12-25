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

## Hosted publication round and saved-bookmark correction — 11h56 MT
- Existing fictional author reopened the 20-word draft from Writer Home after switching accounts. Completed the four-step publication wizard (title, summary, fictional fandom/tag, general rating, review). Published only on protected QA. Reader signed in separately, found the synthetic work in Explore, opened the exact chapter, saved a bookmark, gave one kudo, selected a reading state and posted a fictional comment; the work appeared on the 3D shelf, with a spine-to-front preview and rotating back cover.
- Bug observed: bookmark button claimed “Salvar na biblioteca”, and toggled successfully, but the authenticated library initially showed zero entries until the reading state was assigned. Root cause: the existing my_library payload contained explicit states and reading history, but not bookmarks.
- Candidate solution keeps both concepts independent: one combined library RPC, a Salvas tab, deduplicated main shelf, explicit state untouched, separate idempotent removal of the reader's own saved bookmark. Existing RLS/grants retained. No additional library read request. Migration #83 `20261225155115_nova_library_saved_bookmarks.sql` (SHA-256 `fd649baa85ca8075919367372c788a3134bfabf9069295be11c0edf3e8640431`) is additive and compatibility-preserving; the old payload is tolerated.
- Local synthetic PostgreSQL reconstructed all 83 migrations; targeted bookmark fixtures passed, #82 and #83 structural census matched 7/7. TypeScript/build passed (same pinned three@0.183.2 from lockfile, local browser dependencies uncommitted). Chrome 45 targeted checks at 320/390/1366 plus 45 existing library-lifecycle regression checks passed. Screenshots taken of the three widths. QA #83 is not yet applied; no production change or new paid service.
