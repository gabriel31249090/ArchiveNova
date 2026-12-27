-- PROTOTYPE ONLY. Do not apply until isolated schema rehearsal is approved.
-- Strict revision binding intentionally hides art after any notice revision change.
begin;
create table nova_security.landing_notice_art (
 singleton boolean primary key default true check (singleton),
 notice_revision integer not null check (notice_revision>0),
 media_id uuid not null unique,
 alt_text text not null check (char_length(alt_text)<=180),
 raster_base64 text not null check (char_length(raster_base64)<=349528 and char_length(raster_base64)>0),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table nova_security.landing_notice_art enable row level security;
revoke all on nova_security.landing_notice_art from public,anon,authenticated,service_role;

create function public.nova_landing_art_read(include_bytes boolean)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp
as $$
 select jsonb_build_object('revision',n.revision,'notice',n.published,
 'art',case when n.published->'enabled'='true'::jsonb and m.media_id is not null
 then jsonb_build_object('id',m.media_id,'alt',m.alt_text) ||
 case when include_bytes then jsonb_build_object('image',m.raster_base64) else '{}'::jsonb end else null end)
 from nova_security.partner_notice n left join nova_security.landing_notice_art m on m.singleton and m.notice_revision=n.revision
 where n.singleton
$$;
revoke execute on function public.nova_landing_art_read(boolean) from public,anon,authenticated,service_role;
grant execute on function public.nova_landing_art_read(boolean) to service_role;

create function public.nova_landing_art_write(actor_id uuid,expected_revision integer,expected_art uuid,new_art uuid,new_alt text,new_image text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp
as $$
declare current_revision integer; current_notice jsonb; current_art uuid;
begin
 if not exists(select 1 from public.profiles p where p.id=actor_id and p.role='ADMIN' and p.status='ACTIVE') then return false; end if;
 -- Same singleton lock as the existing notice update, without modifying that record.
 select revision,published into current_revision,current_notice from nova_security.partner_notice where singleton for update;
 if current_revision is distinct from expected_revision or current_notice->'enabled' is distinct from 'true'::jsonb then return false; end if;
 select media_id into current_art from nova_security.landing_notice_art where singleton and notice_revision=current_revision;
 if current_art is distinct from expected_art then return false; end if;
 if new_art is null then
  if new_alt is not null or new_image is not null then return false; end if;
  delete from nova_security.landing_notice_art where singleton;
 else
  if new_alt is null or char_length(new_alt)>180 or new_image is null or char_length(new_image)>349528 or char_length(new_image)=0 then return false; end if;
  insert into nova_security.landing_notice_art(singleton,notice_revision,media_id,alt_text,raster_base64,updated_by)
   values(true,current_revision,new_art,new_alt,new_image,actor_id)
   on conflict(singleton) do update set notice_revision=excluded.notice_revision,media_id=excluded.media_id,alt_text=excluded.alt_text,raster_base64=excluded.raster_base64,updated_by=excluded.updated_by,updated_at=now();
 end if;
 return true;
end
$$;
revoke execute on function public.nova_landing_art_write(uuid,integer,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_landing_art_write(uuid,integer,uuid,uuid,text,text) to service_role;
commit;
