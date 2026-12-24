-- Server-owned work/chapter counters and moderation state. All supported
-- publication/edit/schedule/moderation flows already use audited RPCs.
revoke insert,update,delete on public.works,public.chapters,public.work_authors,public.kudos from public,anon,authenticated;

-- Counter triggers run with their owner's privileges so a reader's comment
-- or bookmark updates the aggregate even when RLS denies updating the work.
alter function public.refresh_work_chapter_totals() security definer;
alter function public.adjust_kudos_counter() security definer;
alter function public.adjust_bookmarks_counter() security definer;
alter function public.refresh_comments_counter() security definer;
alter function public.adjust_hits_counter() security definer;
-- Fixed search_path and trigger-only execution. Preserve existing totals,
-- including historical values; reconciliation needs a separately reviewed rollout.
revoke execute on function public.refresh_work_chapter_totals(),public.adjust_kudos_counter(),public.adjust_bookmarks_counter(),public.refresh_comments_counter(),public.adjust_hits_counter() from public,anon,authenticated;

-- Serialize aggregate recomputation per work; use a fresh snapshot after acquiring
-- the lock. A pair of simultaneous comments must not overwrite the other's count.
create or replace function public.refresh_comments_counter()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare target_work uuid;
begin
 select c.work_id into target_work from public.chapters c where c.id=case when tg_op='DELETE' then old.chapter_id else new.chapter_id end;
 if target_work is not null then
  perform 1 from public.works where id=target_work for no key update;
  update public.works set comments_count=(select count(*) from public.comments cm
   join public.chapters ch on ch.id=cm.chapter_id where ch.work_id=target_work and cm.status='VISIBLE') where id=target_work;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;

create or replace function public.refresh_work_chapter_totals()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare target_work uuid;
begin
 target_work:=case when tg_op='DELETE' then old.work_id else new.work_id end;
 perform 1 from public.works where id=target_work for no key update;
 update public.works w set
   word_count=coalesce((select sum(c.word_count) from public.chapters c where c.work_id=target_work and c.status='PUBLISHED'),0),
   chapter_count=(select count(*) from public.chapters c where c.work_id=target_work and c.status='PUBLISHED'),
   comments_count=case when tg_op='DELETE' then (select count(*) from public.comments cm join public.chapters c on c.id=cm.chapter_id where c.work_id=target_work and cm.status='VISIBLE') else w.comments_count end
 where w.id=target_work;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;

-- The original social migration applied bidirectional blocks to works.
-- Restore this condition while retaining owner/staff and staged age rules.
create or replace function public.can_read_work(target_work uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
 select exists(
   select 1 from public.works w join public.profiles creator on creator.id=w.creator_id
   where w.id=target_work and w.deleted_at is null and (
     w.creator_id=auth.uid()
     or (public.is_staff() and not (select enabled from nova_security.public_age_guard where singleton))
     or (
       creator.status='ACTIVE'
       and (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'))
       and w.status<>'DRAFT' and (w.visibility in ('PUBLIC','UNLISTED') or (w.visibility='REGISTERED' and auth.uid() is not null))
       and (auth.uid() is null or not exists(select 1 from public.user_blocks b
         where (b.blocker_id=auth.uid() and b.blocked_id=w.creator_id)
            or (b.blocker_id=w.creator_id and b.blocked_id=auth.uid())))
     )
   )
 );
$$;

-- Retain the existing boolean toggle RPC; serialize concurrent same-account clicks.
-- Only new kudos consume quota. Historical private work kudos can be removed
-- without revealing the work itself.
create or replace function public.toggle_kudos(target_work uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); owner_id uuid;
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then
  raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||coalesce(target_work::text,''),202612247));
 delete from public.kudos where work_id=target_work and user_id=uid;
 if found then return false;end if;
 select creator_id into owner_id from public.works where id=target_work and status<>'DRAFT'
  and deleted_at is null and visibility in ('PUBLIC','UNLISTED','REGISTERED');
 if owner_id is null then raise exception 'WORK_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(uid,owner_id)::text||':'||greatest(uid,owner_id)::text,202612245));
 if not public.can_read_work(target_work) or exists(select 1 from public.user_blocks b
    where (b.blocker_id=uid and b.blocked_id=owner_id) or (b.blocker_id=owner_id and b.blocked_id=uid)) then
  raise exception 'WORK_NOT_FOUND' using errcode='P0002';end if;
 perform public.consume_rate_limit(uid,'WORK_KUDOS',30,60,null);
 insert into public.kudos(work_id,user_id) values(target_work,uid);
 return true;
end $$;
revoke execute on function public.toggle_kudos(uuid) from public,anon;
grant execute on function public.toggle_kudos(uuid) to authenticated;

create index if not exists nova_kudos_notification_pair_idx
 on public.notifications(user_id,actor_user_id,work_id,created_at desc) where type='KUDOS';
create or replace function public.notify_kudos_event()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare owner_id uuid;
begin
 select creator_id into owner_id from public.works where id=new.work_id;
 if owner_id is not null and owner_id<>new.user_id
   and not exists(select 1 from public.user_blocks b where
    (b.blocker_id=owner_id and b.blocked_id=new.user_id) or (b.blocker_id=new.user_id and b.blocked_id=owner_id))
   and not exists(select 1 from public.notifications n where n.user_id=owner_id and n.actor_user_id=new.user_id
      and n.work_id=new.work_id and n.type='KUDOS' and n.created_at>=clock_timestamp()-interval '24 hours') then
   insert into public.notifications(user_id,type,actor_user_id,work_id,payload)
   values(owner_id,'KUDOS',new.user_id,new.work_id,'{}'::jsonb);
 end if;
 return new;
end $$;
revoke execute on function public.notify_kudos_event() from public,anon,authenticated;
