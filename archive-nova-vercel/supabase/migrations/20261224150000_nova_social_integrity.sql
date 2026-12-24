-- The application already follows, blocks and reads notifications through RPCs.
-- Close alternate writes while retaining self-scoped reads and trusted server paths.
-- Do not silently remove historic relationships; review conflicts before rollout.
do $$
begin
 if exists(select 1 from public.user_subscriptions s join public.user_blocks b
   on (s.subscriber_id=b.blocker_id and s.author_id=b.blocked_id)
   or (s.subscriber_id=b.blocked_id and s.author_id=b.blocker_id)) then
   raise exception 'NOVA_SOCIAL_EXISTING_BLOCK_CONFLICTS_REQUIRE_REVIEW';
 end if;
end $$;
revoke insert,update,delete on public.user_subscriptions,public.user_blocks,public.notifications from public,anon,authenticated;
create index if not exists nova_follow_notification_pair_idx
 on public.notifications(user_id,actor_user_id,created_at desc) where type='NEW_FOLLOWER';

create or replace function public.toggle_user_subscription(target_author uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then
   raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if uid=target_author then raise exception 'CANNOT_FOLLOW_SELF';end if;
 if not exists(select 1 from public.profiles p where p.id=target_author and p.status='ACTIVE') then
   raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 -- Follow and block use the same unordered pair lock, including reversed roles.
 perform pg_advisory_xact_lock(hashtextextended(least(uid,target_author)::text||':'||greatest(uid,target_author)::text,202612245));
 if exists(select 1 from public.user_blocks b where
   (b.blocker_id=uid and b.blocked_id=target_author) or (b.blocker_id=target_author and b.blocked_id=uid)) then
   raise exception 'PROFILE_BLOCKED' using errcode='42501';end if;
 delete from public.user_subscriptions where subscriber_id=uid and author_id=target_author;
 if found then return false;end if;
 -- Unfollowing remains available even after the new-follow quota is reached.
 perform public.consume_rate_limit(uid,'USER_FOLLOW',30,60,null);
 insert into public.user_subscriptions(subscriber_id,author_id) values(uid,target_author);
 return true;
end $$;
revoke execute on function public.toggle_user_subscription(uuid) from public,anon;
grant execute on function public.toggle_user_subscription(uuid) to authenticated;

create or replace function public.toggle_user_block(target_user uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid) then
   raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if uid=target_user then raise exception 'CANNOT_BLOCK_SELF';end if;
 if not exists(select 1 from public.profiles p where p.id=target_user) then raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(uid,target_user)::text||':'||greatest(uid,target_user)::text,202612245));
 delete from public.user_blocks where blocker_id=uid and blocked_id=target_user;
 if found then return false;end if;
 delete from public.user_subscriptions where (subscriber_id=uid and author_id=target_user)
   or (subscriber_id=target_user and author_id=uid);
 insert into public.user_blocks(blocker_id,blocked_id) values(uid,target_user);
 return true;
end $$;
revoke execute on function public.toggle_user_block(uuid) from public,anon;
grant execute on function public.toggle_user_block(uuid) to authenticated;

create or replace function public.notify_follow_event()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
begin
 -- A repeated unfollow/refollow changes the relationship but cannot repeatedly
 -- notify the same person. Existing read/unread notification history stays intact.
 if not exists(select 1 from public.notifications n where n.user_id=new.author_id
   and n.actor_user_id=new.subscriber_id and n.type='NEW_FOLLOWER'
   and n.created_at>=clock_timestamp()-interval '24 hours') then
   insert into public.notifications(user_id,type,actor_user_id,payload)
   values(new.author_id,'NEW_FOLLOWER',new.subscriber_id,'{}'::jsonb);
 end if;
 return new;
end $$;
revoke execute on function public.notify_follow_event() from public,anon,authenticated;
