-- Chapter updates must not disclose a work after it becomes private/draft.
-- Invitation and contribution alert types retain their separate workflows.
create function nova_security.chapter_notice_allowed(viewer uuid,target_work uuid,target_chapter text)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
 select exists(
   select 1 from public.works w
   join public.profiles a on a.id=w.creator_id and a.status='ACTIVE'
   join public.profiles v on v.id=viewer and v.status='ACTIVE'
   join public.chapters c on c.work_id=w.id and c.id=case when target_chapter~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then target_chapter::uuid else null end and c.status='PUBLISHED'
   where w.id=target_work and w.deleted_at is null and w.status<>'DRAFT'
     and w.visibility in ('PUBLIC','UNLISTED','REGISTERED')
     and (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'))
     and not exists(select 1 from public.user_blocks b
       where (b.blocker_id=viewer and b.blocked_id=w.creator_id)
          or (b.blocker_id=w.creator_id and b.blocked_id=viewer))
 );
$$;
revoke all on function nova_security.chapter_notice_allowed(uuid,uuid,text) from public,anon,authenticated,service_role;

-- Unexposed policy helper checks only the current caller.
create function nova_security.own_chapter_notice_allowed(target_work uuid,target_chapter text)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$ select nova_security.chapter_notice_allowed(auth.uid(),target_work,target_chapter) $$;
revoke all on function nova_security.own_chapter_notice_allowed(uuid,text) from public,anon,authenticated,service_role;
grant execute on function nova_security.own_chapter_notice_allowed(uuid,text) to authenticated;

-- Prevent new arbitrary subscriptions; the app uses the existing RPC.
revoke insert,update,delete on public.work_subscriptions from public,anon,authenticated;
create index if not exists nova_work_subscriptions_work_user_idx on public.work_subscriptions(work_id,user_id);

-- Do not copy titles or identifiers to an ineligible recipient.
create or replace function public.notify_chapter_event()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare owner_id uuid;
begin
 if new.status<>'PUBLISHED' then return new;end if;
 if tg_op='UPDATE' and old.status='PUBLISHED' then return new;end if;
 select creator_id into owner_id from public.works where id=new.work_id;
 insert into public.notifications(user_id,type,actor_user_id,work_id,payload)
 select s.user_id,'NEW_CHAPTER',owner_id,new.work_id,
   jsonb_build_object('chapter_id',new.id,'chapter_number',new.chapter_number,'chapter_title',new.title)
 from public.work_subscriptions s
 join public.works w on w.id=s.work_id and w.deleted_at is null and w.status<>'DRAFT'
 join public.profiles a on a.id=w.creator_id and a.status='ACTIVE'
 join public.profiles v on v.id=s.user_id and v.status='ACTIVE'
 where s.work_id=new.work_id and s.user_id<>owner_id
   and w.visibility in ('PUBLIC','UNLISTED','REGISTERED')
   and (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'))
   and not exists(select 1 from public.user_blocks b
      where (b.blocker_id=s.user_id and b.blocked_id=owner_id)
         or (b.blocker_id=owner_id and b.blocked_id=s.user_id));
 return new;
end $$;
revoke execute on function public.notify_chapter_event() from public,anon,authenticated;

-- Existing rows are preserved; the same current visibility condition applies
-- to direct inbox reads, badge counts, feed and mark-as-read.
drop policy notifications_self_all on public.notifications;
create policy notifications_self_read on public.notifications for select to authenticated
 using(user_id=auth.uid() and (type<>'NEW_CHAPTER' or
   nova_security.own_chapter_notice_allowed(work_id,payload->>'chapter_id')));
create index if not exists nova_notifications_user_created_idx on public.notifications(user_id,created_at desc);
create index if not exists nova_notifications_user_unread_idx on public.notifications(user_id) where read_at is null;

create or replace function public.notifications_feed(limit_count integer default 50,unread_only boolean default false)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select jsonb_build_object(
 'unread_count',(select count(*) from public.notifications n where n.user_id=uid and n.read_at is null
   and (n.type<>'NEW_CHAPTER' or nova_security.own_chapter_notice_allowed(n.work_id,n.payload->>'chapter_id'))),
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select n.id,n.type,n.actor_user_id,n.work_id,n.comment_id,n.payload,n.read_at,n.created_at,
   p.username::text as actor_username,coalesce(p.display_name,p.username::text) as actor_display_name,w.title as work_title
   from public.notifications n left join public.profiles p on p.id=n.actor_user_id left join public.works w on w.id=n.work_id
   where n.user_id=uid and (not coalesce(unread_only,false) or n.read_at is null)
     and (n.type<>'NEW_CHAPTER' or nova_security.own_chapter_notice_allowed(n.work_id,n.payload->>'chapter_id'))
   order by n.created_at desc limit greatest(1,least(coalesce(limit_count,50),100))
 ) x),'[]'::jsonb)) into result;
 return result;
end $$;
revoke execute on function public.notifications_feed(integer,boolean) from public,anon;
grant execute on function public.notifications_feed(integer,boolean) to authenticated;

create or replace function public.mark_notification_read(target_notification uuid)
returns void language sql security definer
set search_path=pg_catalog,public,pg_temp
as $$
 update public.notifications n set read_at=coalesce(n.read_at,now())
 where n.id=target_notification and n.user_id=auth.uid()
 and (n.type<>'NEW_CHAPTER' or nova_security.own_chapter_notice_allowed(n.work_id,n.payload->>'chapter_id'));
$$;
create or replace function public.mark_all_notifications_read()
returns void language sql security definer
set search_path=pg_catalog,public,pg_temp
as $$
 update public.notifications n set read_at=now() where n.user_id=auth.uid() and n.read_at is null
 and (n.type<>'NEW_CHAPTER' or nova_security.own_chapter_notice_allowed(n.work_id,n.payload->>'chapter_id'));
$$;
revoke execute on function public.mark_notification_read(uuid),public.mark_all_notifications_read() from public,anon;
grant execute on function public.mark_notification_read(uuid),public.mark_all_notifications_read() to authenticated;
