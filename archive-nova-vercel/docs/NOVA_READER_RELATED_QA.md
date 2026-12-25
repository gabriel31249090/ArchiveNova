# Reader Pro — related public books

Development branch only. Uses the existing default-off discovery shelf flag, never changes production.
The panel is after the chapter and comments, initially collapsed; no related data or 3D model is requested before an explicit click. At most eight records from the existing permission-filtered public_work_cards view, same author, different work, PUBLIC, published, non-draft, deterministic order. Defensively rejects mismatched rows; RLS is authoritative. Query authenticated with matching verified bearer and abort/stale guard. No panel in focus, offline, private or registered works. No automatic carousel or ads. Two views (3D and lightweight list) retain the same rows and do not re-query on switch. A reader can rotate a selected book, view the cover/contracapa and open the real work/profile. Loading, empty, failure and retry are explicit.

## QA
- 102 local browser checks, including three axe scans at 320, 390, 1366 px (light and dark), no initial fetch, query filter/limit, guest and owner/reader scope, unpublished/other author/duplicate rejection, focus, slow response discarded on account change, empty/error/retry, no horizontal overflow. Flag-off build: 2 checks.
- 7 native SQL assertions across guest, reader, owner and blocked-reader visibility. Full current 81-migration local PostgreSQL schema validated.
- 90 existing discovery/public list regressions, 85 reader progress/kudos, 18 offline privacy, 28 reader lifecycle checks.
- Manual screenshots caught sticky reader controls covering the below-chapter panel and a 3D preview extending onto its rotation slider. Restricted the sticky toolbar to the chapter and reserved a compact model's actual height; verified bounding separation from the slider at 0°, 90°, 180° and 270° across all three sizes. Fixed a shared shelf visible-name mismatch caught by axe; visible title, badge and metadata plus full rating are announced.
- Actual local screenshots in desktop light, mobile dark shelf, selected book and list. Fixture titles are fictional, not site content.

No hosting, user data, payment, migration or deployment changes. Hosted QA, physical devices and broader final audit remain pending.
