-- Stage exact fresh namespaces before storage writes. No legacy listing sweep.
alter table nova_profile_media.asset_history add column staged_until timestamptz;
alter table nova_profile_media.asset_history add constraint nova_profile_stage_state
 check(staged_until is null or (retired_at is null and completed_at is null and lease_id is null and attempts=0));
create index nova_profile_stage_expiration on nova_profile_media.asset_history(owner_id,staged_until,asset_id)
 where staged_until is not null;

create function public.nova_stage_profile_media(actor uuid,target_kind text,target_asset uuid,target_animated boolean)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare base text; active_id uuid;
begin
 if actor is null or target_kind is null or target_kind not in ('avatar','banner')
    or target_asset is null or target_animated is null then raise exception 'PROFILE_MEDIA_INVALID' using errcode='22023';end if;
 select p.id into active_id from public.profiles p where p.id=actor and p.status='ACTIVE' for update;
 if active_id is null or exists(select 1 from nova_profile_media.moderation_locks l where l.owner_id=actor and l.kind=target_kind and l.hidden)
 then raise exception 'PROFILE_MEDIA_NOT_ALLOWED' using errcode='42501';end if;
 -- Protect the existing owner storage quota from parallel staging. Reserve
 -- conservative two-key capacity for each outstanding lease.
 if (select count(*) from storage.objects where bucket_id='nova-profile-media-private' and split_part(name,'/',1)=actor::text)
   + 2*(select count(*) from nova_profile_media.asset_history h where h.owner_id=actor and h.staged_until is not null) + (case when target_animated then 2 else 1 end) >12
 then raise exception 'PROFILE_MEDIA_STORAGE_LIMIT' using errcode='P0001';end if;
 base:=actor::text||'/'||target_kind||'/'||target_asset::text;
 if exists(select 1 from storage.objects where bucket_id='nova-profile-media-private' and name in (base||'/poster.webp',base||'/animation.webp'))
 then raise exception 'PROFILE_MEDIA_ASSET_REUSE' using errcode='42501';end if;
 insert into nova_profile_media.asset_history(asset_id,owner_id,kind,poster_path,animation_path,staged_until)
 values(target_asset,actor,target_kind,base||'/poster.webp',case when target_animated then base||'/animation.webp' end,clock_timestamp()+interval '24 hours')
 on conflict(asset_id) do nothing;
 if not found then raise exception 'PROFILE_MEDIA_ASSET_REUSE' using errcode='42501';end if;
 return true;
end $$;
revoke all on function public.nova_stage_profile_media(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.nova_stage_profile_media(uuid,text,uuid,boolean) to service_role;

create or replace function nova_profile_media.track_bound_asset()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
begin
 if tg_op='UPDATE' and new.asset_id=old.asset_id then
  -- Idempotent repeat binding can refresh updated_at, but it cannot
  -- reinterpret the same storage namespace as a different asset.
  if row(new.owner_id,new.kind,new.poster_path,new.animation_path,new.width,new.height,new.frames,new.duration_ms)
     is distinct from row(old.owner_id,old.kind,old.poster_path,old.animation_path,old.width,old.height,old.frames,old.duration_ms) then
   raise exception 'PROFILE_MEDIA_ASSET_REUSE' using errcode='42501';
  end if;
  return null;
 end if;
 if tg_op in ('UPDATE','DELETE') then
  update nova_profile_media.asset_history h set retired_at=clock_timestamp()
   where h.asset_id=old.asset_id and h.owner_id=old.owner_id and h.kind=old.kind
     and h.poster_path=old.poster_path and h.animation_path is not distinct from old.animation_path
     and h.retired_at is null and h.completed_at is null;
  if not found then raise exception 'PROFILE_MEDIA_HISTORY_MISSING' using errcode='55000';end if;
 end if;
 if tg_op in ('UPDATE','INSERT') then
  -- A matching upload-stage lease can be consumed exactly once. Expired
  -- stages cannot be bound, even before the cleanup worker sees them.
  update nova_profile_media.asset_history h set staged_until=null
    where h.asset_id=new.asset_id and h.owner_id=new.owner_id and h.kind=new.kind
      and h.poster_path=new.poster_path and h.animation_path is not distinct from new.animation_path
      and h.retired_at is null and h.completed_at is null and h.staged_until>clock_timestamp();
  if found then return null;end if;
  -- A unique ledger insert is the rebind gate, not a read-before-write
  -- check. Even concurrent old-ID attempts (including after cleanup)
  -- abort the whole binding transaction, preserving the current row.
  insert into nova_profile_media.asset_history(asset_id,owner_id,kind,poster_path,animation_path)
   values(new.asset_id,new.owner_id,new.kind,new.poster_path,new.animation_path)
   on conflict(asset_id) do nothing;
  if not found then raise exception 'PROFILE_MEDIA_ASSET_REUSE' using errcode='42501';end if;
 end if;
 return null;
end $$;

create or replace function public.nova_claim_retired_profile_media(target_owner uuid)
returns table(asset_id uuid,kind text,poster_path text,animation_path text,lease_id uuid)
language plpgsql security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare at_time timestamptz;available integer;
begin
 if target_owner is null then raise exception 'PROFILE_MEDIA_OWNER_REQUIRED' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(target_owner::text,817445));
 at_time:=clock_timestamp();
 select greatest(0,2-count(*))::integer into available from nova_profile_media.asset_history h
  where h.owner_id=target_owner and h.retired_at is not null and h.completed_at is null
    and h.lease_until>at_time;
 if available=0 then return;end if;
 -- Same history row lock as the bind trigger; SKIP LOCKED never waits
 -- on a binding transaction or touches any active profile row.
 with expired as (
  select h.asset_id from nova_profile_media.asset_history h where h.owner_id=target_owner
   and h.staged_until<=at_time and h.retired_at is null and h.completed_at is null
   and not exists(select 1 from public.profile_media_assets p where p.asset_id=h.asset_id
      or p.poster_path=h.poster_path or (h.animation_path is not null and p.animation_path=h.animation_path))
   order by h.staged_until,h.asset_id limit available for update of h skip locked
 )
 update nova_profile_media.asset_history h set retired_at=at_time,staged_until=null from expired
 where h.asset_id=expired.asset_id;
 return query with selected as (
  select h.asset_id from nova_profile_media.asset_history h
   where h.owner_id=target_owner and h.retired_at is not null and h.completed_at is null
     and (h.lease_until is null or h.lease_until<=at_time)
     and not exists(select 1 from public.profile_media_assets p
       where p.asset_id=h.asset_id or p.poster_path=h.poster_path
          or (h.animation_path is not null and p.animation_path=h.animation_path))
   order by h.retired_at,h.asset_id limit available for update of h skip locked
 ), leased as (
  update nova_profile_media.asset_history h
   set lease_id=gen_random_uuid(),lease_until=at_time+interval '2 minutes',
       attempts=case when h.attempts<1000000 then h.attempts+1 else h.attempts end
   from selected where h.asset_id=selected.asset_id
   returning h.asset_id,h.kind,h.poster_path,h.animation_path,h.lease_id
 )
 select l.asset_id,l.kind,l.poster_path,l.animation_path,l.lease_id from leased l;
end $$;
