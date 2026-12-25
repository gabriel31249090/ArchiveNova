-- Preserve all existing feedback; fail safely if a legacy association needs review.
lock table public.draft_chapters, public.draft_inline_comments in share row exclusive mode;
do $$
begin
  if exists(select 1 from public.draft_inline_comments cm join public.draft_chapters ch on ch.id=cm.chapter_id where cm.draft_id<>ch.draft_id) then
    raise exception 'NOVA_DRAFT_COMMENT_LEGACY_MISMATCH_REQUIRES_REVIEW';
  end if;
end $$;
alter table public.draft_chapters add constraint nova_draft_chapter_identity unique(draft_id,id);
create index if not exists nova_draft_inline_comment_chapter_idx on public.draft_inline_comments(chapter_id);
alter table public.draft_inline_comments add constraint nova_draft_comment_same_draft
  foreign key(draft_id,chapter_id) references public.draft_chapters(draft_id,id) on delete cascade;

-- The supported app reads via review RPC and Realtime; only vetted RPCs mutate feedback.
drop policy draft_inline_comments_members_all on public.draft_inline_comments;
create policy nova_draft_inline_comments_members_read on public.draft_inline_comments for select to authenticated
  using(public.can_review_draft(draft_id));
revoke insert,update,delete on public.draft_inline_comments from public,anon,authenticated;

create or replace function public.add_draft_inline_comment(target_draft uuid,target_chapter uuid,anchor text,comment_body text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare cid uuid; uid uuid:=auth.uid();
begin
  if uid is null or not public.can_review_draft(target_draft)
    or not exists(select 1 from public.profiles p where p.id=uid and p.status='ACTIVE')
    then raise exception 'NO_ACCESS' using errcode='42501'; end if;
  if not exists(select 1 from public.draft_chapters ch where ch.id=target_chapter and ch.draft_id=target_draft)
    then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002'; end if;
  if char_length(btrim(coalesce(comment_body,''))) not between 1 and 12000
    then raise exception 'INVALID_COMMENT' using errcode='22023'; end if;
  perform public.consume_rate_limit(uid,'DRAFT_REVIEW_COMMENT',12,60,null);
  insert into public.draft_inline_comments(draft_id,chapter_id,author_id,anchor_text,body)
  values(target_draft,target_chapter,uid,nullif(left(btrim(coalesce(anchor,'')),500),''),btrim(comment_body))
  returning id into cid;
  return cid;
end $$;

create or replace function public.resolve_draft_inline_comment(target_comment uuid,resolved boolean default true)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare did uuid; current_status text; uid uuid:=auth.uid(); desired_status text;
begin
  if uid is null or not exists(select 1 from public.profiles p where p.id=uid and p.status='ACTIVE')
    then raise exception 'NO_ACCESS' using errcode='42501';end if;
  if resolved is null then raise exception 'INVALID_STATUS' using errcode='22023';end if;
  desired_status:=case when resolved then 'RESOLVED' else 'OPEN' end;
  -- Preserve the existing reviewer ability to resolve/reopen, not to change authors or bodies.
  select cm.draft_id,cm.status into did,current_status from public.draft_inline_comments cm
    where cm.id=target_comment and public.can_review_draft(cm.draft_id) for update;
  if did is null or not public.can_review_draft(did) then raise exception 'NO_ACCESS' using errcode='42501';end if;
  if current_status=desired_status then return;end if;
  perform public.consume_rate_limit(uid,'DRAFT_REVIEW_RESOLVE',60,60,null);
  update public.draft_inline_comments set status=desired_status,resolved_at=case when resolved then now() else null end
    where id=target_comment;
end $$;
revoke execute on function public.add_draft_inline_comment(uuid,uuid,text,text),public.resolve_draft_inline_comment(uuid,boolean) from public,anon;
grant execute on function public.add_draft_inline_comment(uuid,uuid,text,text),public.resolve_draft_inline_comment(uuid,boolean) to authenticated;
