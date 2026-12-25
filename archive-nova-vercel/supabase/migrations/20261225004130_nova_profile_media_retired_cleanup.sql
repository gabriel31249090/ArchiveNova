-- Phase 1: clean only exact object keys which were formerly bound to
-- profile_media_assets. Never infer retirement from a Storage listing or
-- an ambiguous bind response. Storage metadata is read-only here.
lock table public.profile_media_assets in share row exclusive mode;

-- A permanent ID ledger (not a foreign key to profiles): known active IDs
-- become tombstones in the same transaction as replacement/delete/cascade.
-- After successful cleanup, retain only the anonymous asset UUID to forbid
-- reusing that object namespace; scrub the identifying owner and paths.
create table nova_profile_media.asset_history(
 asset_id uuid primary key,
 owner_id uuid,
 kind text,
 poster_path text,
 animation_path text,
 retired_at timestamptz,
 completed_at timestamptz,
 lease_id uuid,
 lease_until timestamptz,
 attempts integer not null default 0 check(attempts>=0),
 check((lease_id is null)=(lease_until is null)),
 check(
   (completed_at is null and owner_id is not null and kind is not null and kind in ('avatar','banner')
    and poster_path is not null
    and poster_path=owner_id::text||'/'||kind||'/'||asset_id::text||'/poster.webp'
    and (animation_path is null or animation_path=owner_id::text||'/'||kind||'/'||asset_id::text||'/animation.webp')
    and (retired_at is not null or (lease_id is null and attempts=0)))
   or
   (completed_at is not null and retired_at is not null and owner_id is null and kind is null
    and poster_path is null and animation_path is null and lease_id is null)
 )
);
alter table nova_profile_media.asset_history enable row level security;
revoke all on nova_profile_media.asset_history from public,anon,authenticated,service_role;

create index nova_profile_media_pending_owner on nova_profile_media.asset_history(owner_id,retired_at,asset_id)
 where retired_at is not null and completed_at is null;

-- Seed only verified current references; legacy unknown files are excluded.
insert into nova_profile_media.asset_history(asset_id,owner_id,kind,poster_path,animation_path)
select asset_id,owner_id,kind,poster_path,animation_path from public.profile_media_assets;

create function nova_profile_media.track_bound_asset()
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
revoke all on function nova_profile_media.track_bound_asset() from public,anon,authenticated,service_role;
create trigger nova_track_bound_profile_media after insert or update or delete on public.profile_media_assets
 for each row execute function nova_profile_media.track_bound_asset();

-- Private service worker claim. At most two outstanding asset leases per
-- owner, even across parallel requests; each asset has at most two exact
-- keys. A transaction advisory lock serializes the owner-wide budget only.
-- There is no dependency on a surviving profile (account cascade).
create function public.nova_claim_retired_profile_media(target_owner uuid)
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
revoke all on function public.nova_claim_retired_profile_media(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_claim_retired_profile_media(uuid) to service_role;

-- Only the current, unexpired lease can acknowledge. The caller must have
-- successfully used the Storage API first; never delete metadata by SQL.
-- Reconfirm the exact object keys are absent, not just "remove returned OK".
create function public.nova_ack_retired_profile_media(target_owner uuid,target_asset uuid,target_lease uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare h nova_profile_media.asset_history%rowtype;
begin
 if target_owner is null or target_asset is null or target_lease is null then return false;end if;
 select * into h from nova_profile_media.asset_history a
  where a.owner_id=target_owner and a.asset_id=target_asset and a.lease_id=target_lease
   and a.retired_at is not null and a.completed_at is null and a.lease_until>clock_timestamp()
  for update;
 if not found then return false;end if;
 if exists(select 1 from public.profile_media_assets p
       where p.asset_id=h.asset_id or p.poster_path=h.poster_path
          or (h.animation_path is not null and p.animation_path=h.animation_path))
 or exists(select 1 from storage.objects o where o.bucket_id='nova-profile-media-private'
      and (o.name=h.poster_path or (h.animation_path is not null and o.name=h.animation_path))) then
  return false;
 end if;
 update nova_profile_media.asset_history a
  set completed_at=clock_timestamp(),owner_id=null,kind=null,poster_path=null,animation_path=null,
      lease_id=null,lease_until=null
  where a.asset_id=h.asset_id;
 return true;
end $$;
revoke all on function public.nova_ack_retired_profile_media(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_ack_retired_profile_media(uuid,uuid,uuid) to service_role;
