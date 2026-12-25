# RLS and privilege census — 25/12 01h20 MT

This is a local PostgreSQL metadata census after all 82 source migrations, not a hosted security certification. The source fixture has 69 public RLS-enabled tables, 162 public policies and 16 Storage policies (178 combined). The initial 167-policy task was a historical count; policies and schema evolved. Inventory includes exact policy expressions, effective table/column grants, callable security-definer signatures and configured search paths. No real row values or credentials.

## Results
- No unprotected ordinary relation directly readable/writable by anon/authenticated in the enumerated local schemas; 19 columns have effective partial table grants (profiles, chapter comments, post comments). Profile email is not among these public columns.
- 190 security definers callable by an external role; 34 by anon including three helpers in private schemas; none missing a configured search path. A configured path is not proof of correctly qualified references or safe function semantics.
- No effective policy with a trivially unconditional write predicate under the simple metadata heuristic. This does **not** detect all conditional logic, policy interactions, race conditions or privilege abuse.
- Reviewed the anonymously readable policy categories (public works/chapters/credits, public profile identity and support, community visibility, taxonomy, public lists, visible assets, classic literature/FAQ). Legacy public Storage buckets remain an explicit compatibility/retention review: private new upload policies exist, but do not claim historical public URLs can be revoked.

## Pseudonym exposure
The historical `pseuds_public_read` allowed every unused pen name to be enumerated alongside its account ID, including a blocked identity. Two baseline cases reproduced locally. Replaced it with owner access plus active, unblocked identity credited on a readable work (registered-only credits require a signed-in viewer). The owner may still see and rename their own unused aliases; public credited names remain available, draft-only/uncredited aliases hidden. Added reverse index on work credits for the visibility predicate, kept existing write policy and all data. Ten local checks, full schema and defensive regression run passed. No hosted migration applied.

## Restore and next reviews
Rehearsed full logical backup/restore again after the 82nd migration: 93 tables, 178 policies, 356 function ACL snapshots, 98 relation ACL snapshots, 10 schema ACL snapshots; 128 checks. Source preserved. Still requires individual business-logic review of each function/policy, hosted QA RLS/Auth/Storage (41 migrations previously hosted, 41 staged), and real backup/release gate. Existing public-media migration must account for user links and licenses; no deletion on this evidence alone.

Reproduce: run `scripts/nova-native-qa/full-schema.mjs` and `backup-restore.mjs` with NOVA_QA_POLICY_INVENTORY set to a local output path. All fixtures are synthetic; no production queries.
