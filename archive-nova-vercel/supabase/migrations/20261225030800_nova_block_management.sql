-- Account-owned block list and idempotent desired state. Never expose users
-- who blocked the viewer. A suspended target is represented without identity
-- details but can still be unblocked by the account that created the relation.
create function public.nova_my_blocked_profiles(target_owner uuid,offset_count integer default 0)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare actor uuid:=auth.uid();result jsonb;offset_value integer;
begin
 if actor is null or actor is distinct from target_owner
 or not exists(select 1 from public.profiles p where p.id=actor)
 then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if offset_count is null or offset_count<0 or offset_count>100000 then
  raise exception 'BLOCK_OFFSET_INVALID' using errcode='22023';end if;
 offset_value:=offset_count;
 with own_rows as (
  select b.blocked_id,p.status,p.username,p.display_name,b.created_at
  from public.user_blocks b join public.profiles p on p.id=b.blocked_id
  where b.blocker_id=actor
  order by b.created_at desc,b.blocked_id
  limit 51 offset offset_value
 ), limited as (
  select * from own_rows order by created_at desc,blocked_id limit 50
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
  'id',blocked_id,'username',case when status='ACTIVE' then username::text else null end,
  'display_name',case when status='ACTIVE' then display_name else null end
 ) order by created_at desc,blocked_id) from limited),'[]'::jsonb),
 'has_more',(select count(*)>50 from own_rows),'offset',offset_value) into result;
 return result;
end $$;
revoke all on function public.nova_my_blocked_profiles(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.nova_my_blocked_profiles(uuid,integer) to authenticated;

create function public.nova_set_user_block(target_owner uuid,target_user uuid,desired_blocked boolean)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or actor is distinct from target_owner or not exists(select 1 from public.profiles p where p.id=actor)
 then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if target_user is null or actor=target_user or desired_blocked is null then raise exception 'BLOCK_TARGET_INVALID' using errcode='22023';end if;
 -- Use the same unordered pair lock as legacy follow/block calls.
 perform pg_advisory_xact_lock(hashtextextended(least(actor,target_user)::text||':'||greatest(actor,target_user)::text,202612245));
 if not desired_blocked then
  delete from public.user_blocks where blocker_id=actor and blocked_id=target_user;
  return false; -- retries are harmless; never accidentally re-block
 end if;
 if not exists(select 1 from public.profiles p where p.id=target_user) then
  raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 delete from public.user_subscriptions where (subscriber_id=actor and author_id=target_user) or (subscriber_id=target_user and author_id=actor);
 insert into public.user_blocks(blocker_id,blocked_id) values(actor,target_user) on conflict do nothing;
 return true;
end $$;
revoke all on function public.nova_set_user_block(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.nova_set_user_block(uuid,uuid,boolean) to authenticated;
