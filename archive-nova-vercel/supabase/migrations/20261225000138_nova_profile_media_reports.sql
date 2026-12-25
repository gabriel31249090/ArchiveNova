-- Version-bound reporting for normalized avatar/banner uploads.
-- Private table, no realtime/public grants. Staff decisions reuse durable
-- per-kind moderation locks, never hide a replacement based on a stale report.
create table nova_profile_media.reports(
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references public.profiles(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('avatar','banner')),
 asset_id uuid not null,
 reason text not null check(reason in ('HARASSMENT','HATE','SEXUAL','VIOLENCE','SPAM','OTHER')),
 details text not null default '' check(char_length(details)<=500),
 status text not null default 'OPEN' check(status in ('OPEN','REVIEWING','RESOLVED','DISMISSED')),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 unique(reporter_id,asset_id),
 check(reporter_id<>owner_id),
 check((status in ('OPEN','REVIEWING') and resolved_at is null) or (status in ('RESOLVED','DISMISSED') and resolved_at is not null))
);
alter table nova_profile_media.reports enable row level security;
revoke all on nova_profile_media.reports from public,anon,authenticated,service_role;
create index nova_profile_media_reports_queue on nova_profile_media.reports(created_at,id) where status in ('OPEN','REVIEWING');
create index nova_profile_media_reports_owner_asset on nova_profile_media.reports(owner_id,kind,asset_id) where status in ('OPEN','REVIEWING');
create index nova_profile_media_reports_owner_fk on nova_profile_media.reports(owner_id);

create function public.nova_report_profile_media(target_owner uuid,target_kind text,target_asset uuid,report_reason text,report_details text default '')
returns text language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();locked_owner uuid;current_asset uuid;detail text:=btrim(coalesce(report_details,''));
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE') then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if target_owner is null or target_owner=actor or target_kind is null or target_kind not in ('avatar','banner') or target_asset is null or report_reason is null or report_reason not in ('HARASSMENT','HATE','SEXUAL','VIOLENCE','SPAM','OTHER') or char_length(detail)>500 then raise exception 'INVALID_MEDIA_REPORT' using errcode='22023';end if;
 -- Same owner lock as bind/unbind/hide. Reject changed targets without revealing
 -- whether a blocked, hidden or suspended object currently exists.
 select id into locked_owner from public.profiles where id=target_owner for update;
 if locked_owner is null or not nova_profile_media.can_view(target_owner,target_kind) then raise exception 'MEDIA_NOT_AVAILABLE' using errcode='42501';end if;
 select asset_id into current_asset from public.profile_media_assets where owner_id=target_owner and kind=target_kind;
 if current_asset is distinct from target_asset then raise exception 'MEDIA_NOT_AVAILABLE' using errcode='42501';end if;
 if exists(select 1 from nova_profile_media.reports r where r.reporter_id=actor and r.asset_id=target_asset) then return 'already_reported';end if;
 perform public.consume_rate_limit(actor,'PROFILE_MEDIA_REPORT',5,600,null);
 insert into nova_profile_media.reports(reporter_id,owner_id,kind,asset_id,reason,details) values(actor,target_owner,target_kind,target_asset,report_reason,detail)
 on conflict(reporter_id,asset_id) do nothing;
 if not found then return 'already_reported';end if;
 return 'reported';
end $$;
revoke execute on function public.nova_report_profile_media(uuid,text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_report_profile_media(uuid,text,uuid,text,text) to authenticated;

create function public.nova_profile_media_review_queue(limit_count integer default 40)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();lim int:=least(80,greatest(1,coalesce(limit_count,40)));
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE' and p.role in ('ADMIN','MODERATOR')) then raise exception 'STAFF_ONLY' using errcode='42501';end if;
 return jsonb_build_object('reports',coalesce((
  select jsonb_agg(to_jsonb(q) order by q.created_at,q.id) from (
   select r.id,r.owner_id,r.kind,r.asset_id,r.reason,r.details,r.status,r.created_at,p.username,
     coalesce(a.asset_id=r.asset_id,false) as is_current,coalesce(l.hidden,false) as hidden,
     (p.status='ACTIVE') as owner_active
   from nova_profile_media.reports r join public.profiles p on p.id=r.owner_id
   left join public.profile_media_assets a on a.owner_id=r.owner_id and a.kind=r.kind
   left join nova_profile_media.moderation_locks l on l.owner_id=r.owner_id and l.kind=r.kind
   where r.status in ('OPEN','REVIEWING') order by r.created_at,r.id limit lim
  ) q),'[]'::jsonb),'locks',coalesce((
   select jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.owner_id,q.kind) from (
    select l.owner_id,l.kind,l.updated_at,p.username from nova_profile_media.moderation_locks l
    join public.profiles p on p.id=l.owner_id where l.hidden order by l.updated_at desc,l.owner_id,l.kind limit lim
   )q),'[]'::jsonb));
end $$;
revoke execute on function public.nova_profile_media_review_queue(integer) from public,anon,authenticated,service_role;
grant execute on function public.nova_profile_media_review_queue(integer) to authenticated;

create function public.nova_review_profile_media_report(target_report uuid,decision text)
returns text language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();owner uuid;r nova_profile_media.reports%rowtype;current_asset uuid;
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE' and p.role in ('ADMIN','MODERATOR')) then raise exception 'STAFF_ONLY' using errcode='42501';end if;
 if decision is null or decision not in ('REVIEWING','DISMISSED','HIDE') then raise exception 'INVALID_REPORT_DECISION' using errcode='22023';end if;
 select owner_id into owner from nova_profile_media.reports where id=target_report;
 if owner is null then raise exception 'REPORT_NOT_AVAILABLE' using errcode='P0002';end if;
 perform 1 from public.profiles where id=owner for update;
 select * into r from nova_profile_media.reports where id=target_report for update;
 if not found or r.status not in ('OPEN','REVIEWING') then raise exception 'REPORT_NOT_AVAILABLE' using errcode='P0002';end if;
 if decision='HIDE' then
  select asset_id into current_asset from public.profile_media_assets where owner_id=r.owner_id and kind=r.kind;
  if current_asset is distinct from r.asset_id then raise exception 'REPORT_STALE_ASSET' using errcode='P0001';end if;
  perform public.nova_moderate_profile_media(r.owner_id,r.kind,true);
  update nova_profile_media.reports set status='RESOLVED',resolved_at=now()
   where owner_id=r.owner_id and kind=r.kind and asset_id=r.asset_id and status in ('OPEN','REVIEWING');
 elsif decision='DISMISSED' then
  update nova_profile_media.reports set status='DISMISSED',resolved_at=now() where id=r.id;
 else
  update nova_profile_media.reports set status='REVIEWING' where id=r.id;
 end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
 values(actor,'PROFILE_MEDIA_REPORT_'||decision,'PROFILE_MEDIA_REPORT',r.id,jsonb_build_object('owner_id',r.owner_id,'kind',r.kind,'asset_id',r.asset_id));
 return decision;
end $$;
revoke execute on function public.nova_review_profile_media_report(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_review_profile_media_report(uuid,text) to authenticated;

-- Prevent a stale moderation screen from restoring a more recent hide.
create function public.nova_restore_profile_media_lock(target_owner uuid,target_kind text,expected_updated_at timestamptz)
returns void language plpgsql security definer set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE' and p.role in ('ADMIN','MODERATOR')) then raise exception 'STAFF_ONLY' using errcode='42501';end if;
 if target_owner is null or target_kind is null or target_kind not in ('avatar','banner') or expected_updated_at is null then raise exception 'INVALID_MEDIA_LOCK' using errcode='22023';end if;
 perform 1 from public.profiles where id=target_owner for update;
 if not exists(select 1 from nova_profile_media.moderation_locks l where l.owner_id=target_owner and l.kind=target_kind and l.hidden and l.updated_at=expected_updated_at) then raise exception 'MEDIA_LOCK_CHANGED' using errcode='P0001';end if;
 perform public.nova_moderate_profile_media(target_owner,target_kind,false);
end $$;
revoke execute on function public.nova_restore_profile_media_lock(uuid,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.nova_restore_profile_media_lock(uuid,text,timestamptz) to authenticated;
