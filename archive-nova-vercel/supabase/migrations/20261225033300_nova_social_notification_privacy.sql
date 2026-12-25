-- Historical social alerts must not reveal a blocked/inactive actor, an
-- inaccessible work or a withdrawn/hidden comment. Keep collaboration and
-- moderation workflows separate; they can legitimately refer to private work.
create function nova_security.own_notification_visible(notice_type text,actor uuid,target_work uuid,target_comment uuid,notice_payload jsonb)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
 select case
  when auth.uid() is null then false
  when notice_type='NEW_CHAPTER' then nova_security.own_chapter_notice_allowed(target_work,notice_payload->>'chapter_id')
  when notice_type in ('KUDOS','COMMENT','COMMENT_REPLY','NEW_FOLLOWER') then
   exists(select 1 from public.profiles u where u.id=auth.uid() and u.status='ACTIVE')
   and exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE')
   and nova_profile_media.can_see_identity(actor)
   and (notice_type='NEW_FOLLOWER' or exists(select 1 from nova_security.viewer_readable_work_ids d where d.id=target_work))
   and (notice_type not in ('COMMENT','COMMENT_REPLY') or exists(
     select 1 from public.comments c join public.chapters ch on ch.id=c.chapter_id
     where c.id=target_comment and c.user_id=actor and c.status='VISIBLE' and ch.work_id=target_work and ch.status='PUBLISHED'))
  else true
 end;
$$;
revoke all on function nova_security.own_notification_visible(text,uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function nova_security.own_notification_visible(text,uuid,uuid,uuid,jsonb) to authenticated;

alter policy notifications_self_read on public.notifications using(
 user_id=(select auth.uid()) and nova_security.own_notification_visible(type,actor_user_id,work_id,comment_id,payload)
);

create or replace function public.notifications_feed(limit_count integer default 50,unread_only boolean default false)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select jsonb_build_object(
 'unread_count',(select count(*) from public.notifications n where n.user_id=uid and n.read_at is null
   and nova_security.own_notification_visible(n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload)),
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select n.id,n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload,n.read_at,n.created_at,
   p.username::text as actor_username,coalesce(p.display_name,p.username::text) as actor_display_name,w.title as work_title
   from public.notifications n left join public.profiles p on p.id=n.actor_user_id left join public.works w on w.id=n.work_id
   where n.user_id=uid and (not coalesce(unread_only,false) or n.read_at is null)
     and nova_security.own_notification_visible(n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload)
   order by n.created_at desc limit greatest(1,least(coalesce(limit_count,50),100))
 ) x),'[]'::jsonb)) into result;
 return result;
end $$;
revoke execute on function public.notifications_feed(integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.notifications_feed(integer,boolean) to authenticated;

create or replace function public.mark_notification_read(target_notification uuid)
returns void language sql security definer
set search_path=pg_catalog,public,pg_temp
as $$
 update public.notifications n set read_at=coalesce(n.read_at,now())
 where n.id=target_notification and n.user_id=auth.uid()
 and nova_security.own_notification_visible(n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload);
$$;
create or replace function public.mark_all_notifications_read()
returns void language sql security definer
set search_path=pg_catalog,public,pg_temp
as $$
 update public.notifications n set read_at=now() where n.user_id=auth.uid() and n.read_at is null
 and nova_security.own_notification_visible(n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload);
$$;
revoke execute on function public.mark_notification_read(uuid),public.mark_all_notifications_read() from public,anon,authenticated,service_role;
grant execute on function public.mark_notification_read(uuid),public.mark_all_notifications_read() to authenticated;
