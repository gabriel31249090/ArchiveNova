# Writer Cloud tools — SQL regression

24 December 2026, isolated native PostgreSQL fixture.

Reproduced a false search/replace preview: searching for a literal percent sign reported a chapter with no percent sign because SQL interpreted the user's text as a LIKE wildcard. The same applied to underscore. Replaced wildcard matching with literal substring checks while preserving the existing case-insensitive search and case-sensitive replace behavior. No existing manuscript is changed by the migration.

The new rollback fixture goes through real Writer RPCs: create a manuscript, import two chapters, reorder three chapters, search for literal percent, preview a literal underscore, create a snapshot, replace text, restore the original version, delete a chapter and renumber, and reject foreign-account import/replace/restore. Local migration sequencing and grouped tests both passed all 60 migrations with 67 RLS-enabled public tables and 160 public policies. No actual user manuscript, hosted Auth, or production touched. Test real document import and browser workflows in the final hosted QA; prior browser import guard tests remain separate.
