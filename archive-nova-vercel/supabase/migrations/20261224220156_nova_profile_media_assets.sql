-- Dedicated private raster bucket for opt-in profile media. Staged until
-- isolated QA; legacy external URL fields are preserved.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('nova-profile-media-private','nova-profile-media-private',false,1048576,array['image/webp']);

create schema nova_profile_media;
revoke all on schema nova_profile_media from public,anon,authenticated,service_role;
grant usage on schema nova_profile_media to anon,authenticated;
create table nova_profile_media.moderation_locks(
 owner_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('avatar','banner')),
 hidden boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key(owner_id,kind)
);
alter table nova_profile_media.moderation_locks enable row level security;
revoke all on nova_profile_media.moderation_locks from public,anon,authenticated,service_role;

create table public.profile_media_assets(
 owner_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('avatar','banner')),
 asset_id uuid not null unique,
 poster_path text not null unique,
 animation_path text unique,
 width integer not null check(width between 1 and 1280),
 height integer not null check(height between 1 and 720),
 frames integer not null check(frames between 1 and 60),
 duration_ms integer not null check(duration_ms between 0 and 10000),
 updated_at timestamptz not null default now(),
 primary key(owner_id,kind),
 check(poster_path=owner_id::text||'/'||kind||'/'||asset_id::text||'/poster.webp'),
 check(animation_path is null or animation_path=owner_id::text||'/'||kind||'/'||asset_id::text||'/animation.webp'),
 check((frames=1 and duration_ms=0 and animation_path is null) or (frames>1 and duration_ms>=frames*100 and animation_path is not null))
);
alter table public.profile_media_assets enable row level security;
revoke all on public.profile_media_assets from public,anon,authenticated;
grant select on public.profile_media_assets to anon,authenticated;
grant select,insert,update,delete on public.profile_media_assets to service_role;

-- Read gate mirrors get_public_profile: active profile, no block in either
-- direction, plus per-kind moderation lock. Viewer cannot be supplied.
create function nova_profile_media.can_view(target uuid,target_kind text)
returns boolean language sql stable security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
 select target_kind in ('avatar','banner')
 and exists(select 1 from public.profiles p where p.id=target and p.status='ACTIVE')
 and not exists(select 1 from nova_profile_media.moderation_locks l where l.owner_id=target and l.kind=target_kind and l.hidden)
 and not exists(select 1 from public.user_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=target) or (b.blocker_id=target and b.blocked_id=auth.uid()))
$$;
revoke execute on function nova_profile_media.can_view(uuid,text) from public,anon,authenticated,service_role;
grant execute on function nova_profile_media.can_view(uuid,text) to anon,authenticated;

create policy nova_profile_asset_read on public.profile_media_assets for select to anon,authenticated
 using(nova_profile_media.can_view(owner_id,kind));
create policy "Nova profile media read currently referenced" on storage.objects for select to anon,authenticated using(
 bucket_id='nova-profile-media-private' and exists(
  select 1 from public.profile_media_assets p where p.poster_path=storage.objects.name or p.animation_path=storage.objects.name
 )
);
-- No direct insert/update/delete policies: raw client bytes cannot be hosted.
create function public.nova_profile_media_begin(target_kind text)
returns void language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or target_kind is null or target_kind not in ('avatar','banner') or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE') then raise exception 'PROFILE_MEDIA_NOT_ALLOWED' using errcode='42501';end if;
 if exists(select 1 from nova_profile_media.moderation_locks l where l.owner_id=actor and l.kind=target_kind and l.hidden) then raise exception 'PROFILE_MEDIA_MODERATED' using errcode='42501';end if;
 perform public.consume_rate_limit(actor,'PROFILE_MEDIA_UPLOAD',4,600,null);
 if (select count(*) from storage.objects where bucket_id='nova-profile-media-private' and split_part(name,'/',1)=actor::text)>=12 then raise exception 'PROFILE_MEDIA_STORAGE_LIMIT' using errcode='P0001';end if;
end $$;
revoke execute on function public.nova_profile_media_begin(text) from public,anon,authenticated,service_role;
grant execute on function public.nova_profile_media_begin(text) to authenticated;

create function public.nova_bind_profile_media(actor uuid,target_kind text,target_asset uuid,target_width integer,target_height integer,target_frames integer,target_duration integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare base text;new_poster text;new_animation text;old_poster text;old_animation text;active_id uuid;
begin
 if actor is null or target_kind is null or target_kind not in ('avatar','banner') or target_asset is null or target_frames is null or target_frames not between 1 and 60 then raise exception 'PROFILE_MEDIA_INVALID' using errcode='22023';end if;
 select p.id into active_id from public.profiles p where p.id=actor and p.status='ACTIVE' for update;
 if active_id is null or exists(select 1 from nova_profile_media.moderation_locks l where l.owner_id=actor and l.kind=target_kind and l.hidden) then raise exception 'PROFILE_MEDIA_NOT_ALLOWED' using errcode='42501';end if;
 base:=actor::text||'/'||target_kind||'/'||target_asset::text;
 new_poster:=base||'/poster.webp';
 new_animation:=case when target_frames>1 then base||'/animation.webp' else null end;
 if not exists(select 1 from storage.objects where bucket_id='nova-profile-media-private' and name=new_poster)
 or (new_animation is not null and not exists(select 1 from storage.objects where bucket_id='nova-profile-media-private' and name=new_animation)) then raise exception 'PROFILE_MEDIA_ASSET_MISSING' using errcode='22023';end if;
 select poster_path,animation_path into old_poster,old_animation from public.profile_media_assets where owner_id=actor and kind=target_kind;
 insert into public.profile_media_assets(owner_id,kind,asset_id,poster_path,animation_path,width,height,frames,duration_ms)
 values(actor,target_kind,target_asset,new_poster,new_animation,target_width,target_height,target_frames,target_duration)
 on conflict(owner_id,kind) do update set asset_id=excluded.asset_id,poster_path=excluded.poster_path,animation_path=excluded.animation_path,width=excluded.width,height=excluded.height,frames=excluded.frames,duration_ms=excluded.duration_ms,updated_at=now();
 return jsonb_build_object('old_poster',old_poster,'old_animation',old_animation);
end $$;
revoke execute on function public.nova_bind_profile_media(uuid,text,uuid,integer,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.nova_bind_profile_media(uuid,text,uuid,integer,integer,integer,integer) to service_role;

create function public.nova_unbind_profile_media(actor uuid,target_kind text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare owner uuid;old_poster text;old_animation text;
begin
 if actor is null or target_kind is null or target_kind not in ('avatar','banner') then raise exception 'PROFILE_MEDIA_INVALID' using errcode='22023';end if;
 select id into owner from public.profiles where id=actor for update;
 if owner is null then raise exception 'PROFILE_MEDIA_NOT_ALLOWED' using errcode='42501';end if;
 delete from public.profile_media_assets where owner_id=actor and kind=target_kind returning poster_path,animation_path into old_poster,old_animation;
 -- Moderation lock persists even when author removes the image.
 return jsonb_build_object('old_poster',old_poster,'old_animation',old_animation);
end $$;
revoke execute on function public.nova_unbind_profile_media(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_unbind_profile_media(uuid,text) to service_role;

-- Staff can suppress/restore a kind without deleting the account. The lock
-- persists across reupload or removal. Audit records contain no media bytes.
create function public.nova_moderate_profile_media(target_owner uuid,target_kind text,target_hidden boolean)
returns void language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();target uuid;
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.role in ('ADMIN','MODERATOR') and p.status='ACTIVE') then raise exception 'STAFF_ONLY' using errcode='42501';end if;
 if target_kind is null or target_kind not in ('avatar','banner') or target_hidden is null then raise exception 'PROFILE_MEDIA_INVALID' using errcode='22023';end if;
 select id into target from public.profiles where id=target_owner for update;
 if target is null then raise exception 'PROFILE_MEDIA_NOT_FOUND' using errcode='P0002';end if;
 insert into nova_profile_media.moderation_locks(owner_id,kind,hidden) values(target_owner,target_kind,target_hidden)
 on conflict(owner_id,kind) do update set hidden=excluded.hidden,updated_at=now();
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,metadata) values(actor,case when target_hidden then 'PROFILE_MEDIA_HIDE' else 'PROFILE_MEDIA_RESTORE' end,'PROFILE_MEDIA',target_owner,jsonb_build_object('kind',target_kind));
end $$;
revoke execute on function public.nova_moderate_profile_media(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.nova_moderate_profile_media(uuid,text,boolean) to authenticated;

-- Expose permission booleans only, not staff lock records or media paths,
-- so the same moderation gate can suppress legacy profile image URLs too.
create function public.nova_profile_media_visibility(target_owner uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
 select jsonb_build_object(
  'avatar_allowed',nova_profile_media.can_view(target_owner,'avatar'),
  'banner_allowed',nova_profile_media.can_view(target_owner,'banner')
 )
$$;
revoke execute on function public.nova_profile_media_visibility(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_profile_media_visibility(uuid) to anon,authenticated;
