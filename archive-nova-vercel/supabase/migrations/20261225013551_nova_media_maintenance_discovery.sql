-- Discover bounded batches of known retired/expired namespaces, including
-- owners whose profile was deleted. Do not inspect or mutate Storage metadata
-- here. The existing per-owner claim/ack RPCs still enforce every deletion.
-- Never give this inventory to the browser or require a surviving profile.
create index nova_profile_pending_global on nova_profile_media.asset_history(retired_at,owner_id)
 where retired_at is not null and completed_at is null;
create index nova_profile_stage_global on nova_profile_media.asset_history(staged_until,owner_id)
 where staged_until is not null;
create index nova_cover_pending_global on nova_work_cover_private.asset_history(retired_at,owner_id)
 where retired_at is not null and completed_at is null;
create index nova_cover_stage_global on nova_work_cover_private.asset_history(staged_until,owner_id)
 where staged_until is not null;

create function public.nova_media_cleanup_owners(max_per_bucket integer default 2)
returns table(media_kind text,owner_id uuid)
language plpgsql security definer
set search_path=pg_catalog,public,nova_profile_media,nova_work_cover_private,pg_temp
as $$
declare at_time timestamptz:=clock_timestamp(); lim integer:=greatest(1,least(coalesce(max_per_bucket,2),2));
begin
 -- Retry priority is the earliest eligible time, not the oldest initial
 -- retirement forever. A failed lease moves behind never-attempted records.
 -- Exclude an owner with its full current lease budget. A concurrent
 -- discovery may return the same candidate; claiming remains authoritative.
 return query
 with eligible as (
  select 'profile'::text kind,h.owner_id,min(coalesce(h.lease_until,h.retired_at,h.staged_until)) ready_at
   from nova_profile_media.asset_history h where h.owner_id is not null and h.completed_at is null and
     ((h.retired_at is not null and (h.lease_until is null or h.lease_until<=at_time)) or h.staged_until<=at_time)
   group by h.owner_id
 ), ready as (
  select e.kind,e.owner_id,e.ready_at from eligible e
   where (select count(*) from nova_profile_media.asset_history h where h.owner_id=e.owner_id and h.retired_at is not null and h.completed_at is null and h.lease_until>at_time)<2
   order by e.ready_at,e.owner_id limit lim
 )
 select r.kind,r.owner_id from ready r;
 return query
 with eligible as (
  select 'cover'::text kind,h.owner_id,min(coalesce(h.lease_until,h.retired_at,h.staged_until)) ready_at
   from nova_work_cover_private.asset_history h where h.owner_id is not null and h.completed_at is null and
     ((h.retired_at is not null and (h.lease_until is null or h.lease_until<=at_time)) or h.staged_until<=at_time)
   group by h.owner_id
 ), ready as (
  select e.kind,e.owner_id,e.ready_at from eligible e
   where (select count(*) from nova_work_cover_private.asset_history h where h.owner_id=e.owner_id and h.retired_at is not null and h.completed_at is null and h.lease_until>at_time)<2
   order by e.ready_at,e.owner_id limit lim
 )
 select r.kind,r.owner_id from ready r;
end $$;
revoke all on function public.nova_media_cleanup_owners(integer) from public,anon,authenticated,service_role;
grant execute on function public.nova_media_cleanup_owners(integer) to service_role;
