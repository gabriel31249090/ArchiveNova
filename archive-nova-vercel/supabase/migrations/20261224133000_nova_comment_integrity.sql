-- Preserve existing comments. Any legacy mismatched parent must be reviewed
-- before rollout; never silently delete or move a user's text.
alter table public.comments add constraint nova_comment_chapter_id_unique unique (chapter_id,id);
alter table public.post_comments add constraint nova_post_comment_post_id_unique unique (post_id,id);
alter table public.comments add constraint nova_comment_parent_same_chapter
  foreign key (chapter_id,parent_id) references public.comments(chapter_id,id) on delete cascade;
alter table public.post_comments add constraint nova_post_comment_parent_same_post
  foreign key (post_id,parent_id) references public.post_comments(post_id,id) on delete cascade;
alter table public.comments add constraint nova_comment_not_self_parent check (parent_id is distinct from id);
alter table public.post_comments add constraint nova_post_comment_not_self_parent check (parent_id is distinct from id);

-- Existing clients insert only these fields. Status, identity, scope and
-- timestamps are server-owned. Existing audited moderation RPCs retain access.
revoke insert,update on public.comments,public.post_comments from public,anon,authenticated;
grant insert (chapter_id,user_id,parent_id,body),update (body) on public.comments to authenticated;
grant insert (post_id,user_id,parent_id,body),update (body) on public.post_comments to authenticated;
drop policy comments_self_update on public.comments;
create policy comments_self_update on public.comments for update to authenticated
  using (user_id=auth.uid() and status='VISIBLE') with check (user_id=auth.uid() and status='VISIBLE');
drop policy post_comments_self_update on public.post_comments;
create policy post_comments_self_update on public.post_comments for update to authenticated
  using (user_id=auth.uid() and status='VISIBLE') with check (user_id=auth.uid() and status='VISIBLE');

create or replace function public.nova_guard_comment_write()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
  -- Trusted maintenance/seed operations are not affected by browser checks;
  -- FK and self-parent constraints apply to every principal.
  if uid is null then return new; end if;
  if tg_op='UPDATE' then
    if new.body is not distinct from old.body then return new; end if;
    if new.user_id<>uid or old.status<>'VISIBLE' then
      raise exception 'COMMENT_EDIT_FORBIDDEN' using errcode='42501'; end if;
  elsif new.user_id<>uid or new.status<>'VISIBLE' then
    raise exception 'COMMENT_AUTHOR_FORBIDDEN' using errcode='42501';
  end if;
  if nullif(btrim(new.body),'') is null then
    raise exception 'EMPTY_COMMENT' using errcode='22023'; end if;
  if tg_table_name='comments' then
    if not exists(select 1 from public.chapters c join public.works w on w.id=c.work_id
       where c.id=new.chapter_id and c.status='PUBLISHED' and w.allow_comments and public.can_read_work(w.id)) then
      raise exception 'COMMENT_TARGET_UNAVAILABLE' using errcode='P0002'; end if;
    if tg_op='INSERT' and new.parent_id is not null and not exists(
       select 1 from public.comments p where p.id=new.parent_id and p.chapter_id=new.chapter_id and p.status='VISIBLE') then
      raise exception 'COMMENT_PARENT_UNAVAILABLE' using errcode='P0002'; end if;
    if tg_op='UPDATE' then perform public.consume_rate_limit(uid,'WORK_COMMENT',8,60,new.body); end if;
  else
    if not public.can_read_post(new.post_id) or not exists(select 1 from public.community_posts p
       where p.id=new.post_id and p.comments_enabled) then
      raise exception 'COMMENT_TARGET_UNAVAILABLE' using errcode='P0002'; end if;
    if tg_op='INSERT' and new.parent_id is not null and not exists(
       select 1 from public.post_comments p where p.id=new.parent_id and p.post_id=new.post_id and p.status='VISIBLE') then
      raise exception 'COMMENT_PARENT_UNAVAILABLE' using errcode='P0002'; end if;
    if tg_op='UPDATE' then perform public.consume_rate_limit(uid,'POST_COMMENT',10,60,new.body); end if;
  end if;
  return new;
end $$;
revoke execute on function public.nova_guard_comment_write() from public,anon,authenticated;
create trigger nova_comment_guard before insert or update on public.comments
for each row execute function public.nova_guard_comment_write();
create trigger nova_post_comment_guard before insert or update on public.post_comments
for each row execute function public.nova_guard_comment_write();
