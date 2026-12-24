-- Work covers: a new private bucket, never the legacy public work-covers bucket.
-- The feature is disabled until isolated QA validates the app and access policies.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('nova-work-covers-private','nova-work-covers-private',false,524288,array['image/webp']);

create table public.work_cover_assets (
 work_id uuid not null references public.works(id) on delete cascade,
 face text not null check(face in ('front','back','spine')),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 asset_id uuid not null unique,
 display_path text not null unique,
 thumb_path text not null unique,
 width integer not null check(width between 1 and 1600),
 height integer not null check(height between 1 and 2400),
 spine_color text not null check(spine_color~'^#[0-9a-f]{6}$'),
 updated_at timestamptz not null default now(),
 primary key(work_id,face),
 check(display_path=owner_id::text||'/'||work_id::text||'/'||asset_id::text||'/display.webp'),
 check(thumb_path=owner_id::text||'/'||work_id::text||'/'||asset_id::text||'/thumb.webp')
);
create index nova_work_cover_owner_idx on public.work_cover_assets(owner_id);
alter table public.work_cover_assets enable row level security;
revoke all on public.work_cover_assets from public,anon,authenticated;
grant select on public.work_cover_assets to anon,authenticated;
grant select,insert,update,delete on public.work_cover_assets to service_role;
create policy nova_cover_visible_work on public.work_cover_assets for select to anon,authenticated
 using(public.can_read_work(work_id));

-- Direct uploads/updates/deletes by browsers have no policy for the new bucket.
-- Only current, referenced files from readable works can be downloaded.
create policy "Nova cover read referenced visible work" on storage.objects for select to anon,authenticated
 using(bucket_id='nova-work-covers-private' and exists(
   select 1 from public.work_cover_assets c where c.display_path=storage.objects.name or c.thumb_path=storage.objects.name
 ));

-- Rate-limit before expensive server processing. Ownership, active profile and
-- deletion checks are repeated atomically at binding. No actor supplied by client.
create function public.nova_cover_upload_begin(target_work uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles p where p.id=uid and p.status='ACTIVE') or
  not exists(select 1 from public.works w where w.id=target_work and w.creator_id=uid and w.deleted_at is null)
 then raise exception 'COVER_NOT_ALLOWED' using errcode='42501';end if;
 perform public.consume_rate_limit(uid,'WORK_COVER_UPLOAD',6,600,null);
 if (select count(*) from storage.objects where bucket_id='nova-work-covers-private' and split_part(name,'/',1)=uid::text)>=120
 then raise exception 'COVER_STORAGE_QUOTA' using errcode='P0001';end if;
end $$;
revoke execute on function public.nova_cover_upload_begin(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_cover_upload_begin(uuid) to authenticated;

-- Service-only binding called AFTER server validation/re-encoding. No browser
-- moves or binds arbitrary objects, even if it knows a valid path.
create function public.nova_bind_work_cover(actor uuid,target_work uuid,target_face text,target_asset uuid,target_width integer,target_height integer,target_color text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare actual_owner uuid;old_display text;old_thumb text;base text;new_display text;new_thumb text;
begin
 if target_face not in ('front','back','spine') or actor is null or target_asset is null then raise exception 'COVER_INVALID_INPUT' using errcode='22023';end if;
 select w.creator_id into actual_owner from public.works w where w.id=target_work and w.deleted_at is null for update;
 if actual_owner is null or actual_owner<>actor or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE') then raise exception 'COVER_NOT_ALLOWED' using errcode='42501';end if;
 base:=actor::text||'/'||target_work::text||'/'||target_asset::text;
 new_display:=base||'/display.webp';new_thumb:=base||'/thumb.webp';
 if not exists(select 1 from storage.objects where bucket_id='nova-work-covers-private' and name=new_display)
 or not exists(select 1 from storage.objects where bucket_id='nova-work-covers-private' and name=new_thumb)
 then raise exception 'COVER_ASSET_MISSING' using errcode='22023';end if;
 select display_path,thumb_path into old_display,old_thumb from public.work_cover_assets where work_id=target_work and face=target_face;
 insert into public.work_cover_assets(work_id,face,owner_id,asset_id,display_path,thumb_path,width,height,spine_color)
 values(target_work,target_face,actor,target_asset,new_display,new_thumb,target_width,target_height,target_color)
 on conflict(work_id,face) do update set owner_id=excluded.owner_id,asset_id=excluded.asset_id,display_path=excluded.display_path,thumb_path=excluded.thumb_path,width=excluded.width,height=excluded.height,spine_color=excluded.spine_color,updated_at=now();
 return jsonb_build_object('old_display',old_display,'old_thumb',old_thumb);
end $$;
revoke execute on function public.nova_bind_work_cover(uuid,uuid,text,uuid,integer,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_bind_work_cover(uuid,uuid,text,uuid,integer,integer,text) to service_role;

create function public.nova_unbind_work_cover(actor uuid,target_work uuid,target_face text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare actual_owner uuid;old_display text;old_thumb text;
begin
 if target_face not in ('front','back','spine') then raise exception 'COVER_INVALID_INPUT' using errcode='22023';end if;
 select creator_id into actual_owner from public.works where id=target_work and deleted_at is null for update;
 if actor is null or actual_owner is null or actual_owner<>actor then raise exception 'COVER_NOT_ALLOWED' using errcode='42501';end if;
 delete from public.work_cover_assets where work_id=target_work and face=target_face returning display_path,thumb_path into old_display,old_thumb;
 return jsonb_build_object('old_display',old_display,'old_thumb',old_thumb);
end $$;
revoke execute on function public.nova_unbind_work_cover(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_unbind_work_cover(uuid,uuid,text) to service_role;
