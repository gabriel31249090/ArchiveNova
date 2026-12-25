-- Phase 1: clean only exact object keys which were formerly bound to
-- work_cover_assets. Never infer retirement from a Storage listing or
-- an ambiguous bind response. Storage metadata is read-only here.
create schema nova_work_cover_private;
revoke all on schema nova_work_cover_private from public,anon,authenticated,service_role;
lock table public.work_cover_assets in share row exclusive mode;

-- A permanent ID ledger (not a foreign key to profiles): known active IDs
-- become tombstones in the same transaction as replacement/delete/cascade.
-- After successful cleanup, retain only the anonymous asset UUID to forbid
-- reusing that object namespace; scrub the identifying owner and paths.
create table nova_work_cover_private.asset_history(
 asset_id uuid primary key,
 owner_id uuid,
 work_id uuid,
 face text,
 display_path text,
 thumb_path text,
 retired_at timestamptz,
 completed_at timestamptz,
 lease_id uuid,
 lease_until timestamptz,
 attempts integer not null default 0 check(attempts>=0),
 check((lease_id is null)=(lease_until is null)),
 check(
   (completed_at is null and owner_id is not null and work_id is not null and face is not null and face in ('front','back','spine')
    and display_path is not null
    and display_path=owner_id::text||'/'||work_id::text||'/'||asset_id::text||'/display.webp'
    and (thumb_path is not null and thumb_path=owner_id::text||'/'||work_id::text||'/'||asset_id::text||'/thumb.webp')
    and (retired_at is not null or (lease_id is null and attempts=0)))
   or
   (completed_at is not null and retired_at is not null and owner_id is null and work_id is null and face is null
    and display_path is null and thumb_path is null and lease_id is null)
 )
);
alter table nova_work_cover_private.asset_history enable row level security;
revoke all on nova_work_cover_private.asset_history from public,anon,authenticated,service_role;

create index nova_work_cover_private_pending_owner on nova_work_cover_private.asset_history(owner_id,retired_at,asset_id)
 where retired_at is not null and completed_at is null;

-- Seed only verified current references; legacy unknown files are excluded.
insert into nova_work_cover_private.asset_history(asset_id,owner_id,work_id,face,display_path,thumb_path)
select asset_id,owner_id,work_id,face,display_path,thumb_path from public.work_cover_assets;

-- Stage exact fresh namespaces before storage writes. No legacy listing sweep.
alter table nova_work_cover_private.asset_history add column staged_until timestamptz;
alter table nova_work_cover_private.asset_history add constraint nova_cover_stage_state
 check(staged_until is null or (retired_at is null and completed_at is null and lease_id is null and attempts=0));
create index nova_cover_stage_expiration on nova_work_cover_private.asset_history(owner_id,staged_until,asset_id)
 where staged_until is not null;

create function nova_work_cover_private.track_bound_asset()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,nova_work_cover_private,pg_temp
as $$
begin
 if tg_op='UPDATE' and new.asset_id=old.asset_id then
  -- Idempotent repeat binding can refresh updated_at, but it cannot
  -- reinterpret the same storage namespace as a different asset.
  if row(new.owner_id,new.work_id,new.face,new.display_path,new.thumb_path,new.width,new.height,new.spine_color)
     is distinct from row(old.owner_id,old.work_id,old.face,old.display_path,old.thumb_path,old.width,old.height,old.spine_color) then
   raise exception 'WORK_COVER_ASSET_REUSE' using errcode='42501';
  end if;
  return null;
 end if;
 if tg_op in ('UPDATE','DELETE') then
  update nova_work_cover_private.asset_history h set retired_at=clock_timestamp()
   where h.asset_id=old.asset_id and h.owner_id=old.owner_id and h.work_id=old.work_id and h.face=old.face
     and h.display_path=old.display_path and h.thumb_path is not distinct from old.thumb_path
     and h.retired_at is null and h.completed_at is null;
  if not found then raise exception 'WORK_COVER_HISTORY_MISSING' using errcode='55000';end if;
 end if;
 if tg_op in ('UPDATE','INSERT') then
  -- A matching upload-stage lease can be consumed exactly once. Expired
  -- stages cannot be bound, even before the cleanup worker sees them.
  update nova_work_cover_private.asset_history h set staged_until=null
    where h.asset_id=new.asset_id and h.owner_id=new.owner_id and h.work_id=new.work_id and h.face=new.face
      and h.display_path=new.display_path and h.thumb_path is not distinct from new.thumb_path
      and h.retired_at is null and h.completed_at is null and h.staged_until>clock_timestamp();
  if found then return null;end if;
  -- A unique ledger insert is the rebind gate, not a read-before-write
  -- check. Even concurrent old-ID attempts (including after cleanup)
  -- abort the whole binding transaction, preserving the current row.
  insert into nova_work_cover_private.asset_history(asset_id,owner_id,work_id,face,display_path,thumb_path)
   values(new.asset_id,new.owner_id,new.work_id,new.face,new.display_path,new.thumb_path)
   on conflict(asset_id) do nothing;
  if not found then raise exception 'WORK_COVER_ASSET_REUSE' using errcode='42501';end if;
 end if;
 return null;
end $$;

revoke all on function nova_work_cover_private.track_bound_asset() from public,anon,authenticated,service_role;
create trigger nova_track_bound_work_cover after insert or update or delete on public.work_cover_assets
 for each row execute function nova_work_cover_private.track_bound_asset();

-- Private service worker claim. At most two outstanding asset leases per
-- owner, even across parallel requests; each asset has at most two exact
-- keys. A transaction advisory lock serializes the owner-wide budget only.
-- There is no dependency on a surviving work/profile (cascade).
create function public.nova_claim_retired_work_cover(target_owner uuid)
returns table(asset_id uuid,work_id uuid,face text,display_path text,thumb_path text,lease_id uuid)
language plpgsql security definer
set search_path=pg_catalog,public,nova_work_cover_private,pg_temp
as $$
declare at_time timestamptz;available integer;
begin
 if target_owner is null then raise exception 'WORK_COVER_OWNER_REQUIRED' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(target_owner::text,817446));
 at_time:=clock_timestamp();
 select greatest(0,2-count(*))::integer into available from nova_work_cover_private.asset_history h
  where h.owner_id=target_owner and h.retired_at is not null and h.completed_at is null
    and h.lease_until>at_time;
 if available=0 then return;end if;
 -- Same history row lock as the bind trigger; SKIP LOCKED never waits
 -- on a binding transaction or touches any active work cover row.
 with expired as (
  select h.asset_id from nova_work_cover_private.asset_history h where h.owner_id=target_owner
   and h.staged_until<=at_time and h.retired_at is null and h.completed_at is null
   and not exists(select 1 from public.work_cover_assets p where p.asset_id=h.asset_id
      or p.display_path=h.display_path or (h.thumb_path is not null and p.thumb_path=h.thumb_path))
   order by h.staged_until,h.asset_id limit available for update of h skip locked
 )
 update nova_work_cover_private.asset_history h set retired_at=at_time,staged_until=null from expired
 where h.asset_id=expired.asset_id;
 return query with selected as (
  select h.asset_id from nova_work_cover_private.asset_history h
   where h.owner_id=target_owner and h.retired_at is not null and h.completed_at is null
     and (h.lease_until is null or h.lease_until<=at_time)
     and not exists(select 1 from public.work_cover_assets p
       where p.asset_id=h.asset_id or p.display_path=h.display_path
          or (h.thumb_path is not null and p.thumb_path=h.thumb_path))
   order by h.retired_at,h.asset_id limit available for update of h skip locked
 ), leased as (
  update nova_work_cover_private.asset_history h
   set lease_id=gen_random_uuid(),lease_until=at_time+interval '2 minutes',
       attempts=case when h.attempts<1000000 then h.attempts+1 else h.attempts end
   from selected where h.asset_id=selected.asset_id
   returning h.asset_id,h.work_id,h.face,h.display_path,h.thumb_path,h.lease_id
 )
 select l.asset_id,l.work_id,l.face,l.display_path,l.thumb_path,l.lease_id from leased l;
end $$;
revoke all on function public.nova_claim_retired_work_cover(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_claim_retired_work_cover(uuid) to service_role;

-- Only the current, unexpired lease can acknowledge. The caller must have
-- successfully used the Storage API first; never delete metadata by SQL.
-- Reconfirm the exact object keys are absent, not just "remove returned OK".
create function public.nova_ack_retired_work_cover(target_owner uuid,target_asset uuid,target_lease uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,nova_work_cover_private,pg_temp
as $$
declare h nova_work_cover_private.asset_history%rowtype;
begin
 if target_owner is null or target_asset is null or target_lease is null then return false;end if;
 select * into h from nova_work_cover_private.asset_history a
  where a.owner_id=target_owner and a.asset_id=target_asset and a.lease_id=target_lease
   and a.retired_at is not null and a.completed_at is null and a.lease_until>clock_timestamp()
  for update;
 if not found then return false;end if;
 if exists(select 1 from public.work_cover_assets p
       where p.asset_id=h.asset_id or p.display_path=h.display_path
          or (h.thumb_path is not null and p.thumb_path=h.thumb_path))
 or exists(select 1 from storage.objects o where o.bucket_id='nova-work-covers-private'
      and (o.name=h.display_path or (h.thumb_path is not null and o.name=h.thumb_path))) then
  return false;
 end if;
 update nova_work_cover_private.asset_history a
  set completed_at=clock_timestamp(),owner_id=null,work_id=null,face=null,display_path=null,thumb_path=null,
      lease_id=null,lease_until=null
  where a.asset_id=h.asset_id;
 return true;
end $$;
revoke all on function public.nova_ack_retired_work_cover(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_ack_retired_work_cover(uuid,uuid,uuid) to service_role;

create function public.nova_stage_work_cover(actor uuid,target_work uuid,target_face text,target_asset uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,nova_work_cover_private,pg_temp
as $$
declare base text; active_id uuid;
begin
 if actor is null or target_face is null or target_face not in ('front','back','spine')
    or target_asset is null or target_work is null then raise exception 'WORK_COVER_INVALID' using errcode='22023';end if;
 select p.id into active_id from public.profiles p where p.id=actor and p.status='ACTIVE' for update;
 if active_id is null or not exists(select 1 from public.works w where w.id=target_work and w.creator_id=actor and w.deleted_at is null)
 then raise exception 'WORK_COVER_NOT_ALLOWED' using errcode='42501';end if;
 -- Protect the existing owner storage quota from parallel staging. Reserve
 -- conservative two-key capacity for each outstanding lease.
 if (select count(*) from storage.objects where bucket_id='nova-work-covers-private' and split_part(name,'/',1)=actor::text)
   + 2*(select count(*) from nova_work_cover_private.asset_history h where h.owner_id=actor and h.staged_until is not null) + 2 >120
 then raise exception 'WORK_COVER_STORAGE_LIMIT' using errcode='P0001';end if;
 base:=actor::text||'/'||target_work::text||'/'||target_asset::text;
 if exists(select 1 from storage.objects where bucket_id='nova-work-covers-private' and name in (base||'/display.webp',base||'/thumb.webp'))
 then raise exception 'WORK_COVER_ASSET_REUSE' using errcode='42501';end if;
 insert into nova_work_cover_private.asset_history(asset_id,owner_id,work_id,face,display_path,thumb_path,staged_until)
 values(target_asset,actor,target_work,target_face,base||'/display.webp',base||'/thumb.webp',clock_timestamp()+interval '24 hours')
 on conflict(asset_id) do nothing;
 if not found then raise exception 'WORK_COVER_ASSET_REUSE' using errcode='42501';end if;
 return true;
end $$;
revoke all on function public.nova_stage_work_cover(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_stage_work_cover(uuid,uuid,text,uuid) to service_role;

