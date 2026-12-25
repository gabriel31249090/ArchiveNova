-- Reverse lookup supports the new visibility predicate without scanning all credits.
create index if not exists work_authors_pseud_work_idx on public.work_authors(pseud_id,work_id);
-- Spare pen names and aliases are not a public directory of account-linked identities.
-- Preserve an author's own aliases and public pseudonyms credited on a readable work.
drop policy if exists pseuds_public_read on public.pseuds;
create policy pseuds_public_read on public.pseuds for select to anon,authenticated
using (
  user_id=(select auth.uid())
  or (
    nova_profile_media.can_see_identity(user_id)
    and exists(select 1 from public.profiles p where p.id=pseuds.user_id and p.status='ACTIVE')
    and exists(select 1 from public.work_authors wa where wa.pseud_id=pseuds.id and public.can_read_work(wa.work_id))
  )
);
-- Owner-write policy is retained; no changes to author association or publication.
