-- One managed community announcement, with draft/published snapshots.
-- Public readers can see only the published, enabled copy. No external links.
create table nova_security.partner_notice (
  singleton boolean primary key default true check(singleton),
  revision integer not null default 1 check(revision >= 1),
  draft jsonb not null check(jsonb_typeof(draft) = 'object'),
  published jsonb not null check(jsonb_typeof(published) = 'object'),
  updated_at timestamptz not null default now()
);
alter table nova_security.partner_notice enable row level security;
revoke all on nova_security.partner_notice from public, anon, authenticated, service_role;

insert into nova_security.partner_notice(singleton, draft, published)
select true, notice, notice
from (select jsonb_build_object(
  'title', 'More connections. More stories. Creative freedom.',
  'body', 'Archive Nova and The Lustice Empire are partnering to support independent creativity and community growth. Partner community: 18+.',
  'destination', 'partners',
  'enabled', true
) as notice) as seed;

create function nova_security.partner_notice_payload()
returns jsonb language sql stable security invoker set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('revision', revision, 'published', published, 'draft', draft)
  from nova_security.partner_notice where singleton;
$$;
revoke execute on function nova_security.partner_notice_payload() from public, anon, authenticated, service_role;

create function public.public_get_partner_notice()
returns jsonb language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select case when published->'enabled' = 'true'::jsonb then published else null end
  from nova_security.partner_notice where singleton;
$$;
revoke execute on function public.public_get_partner_notice() from public, anon, authenticated, service_role;
grant execute on function public.public_get_partner_notice() to anon, authenticated;

create function public.admin_get_partner_notice()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  result := nova_security.partner_notice_payload();
  if result is null then raise exception 'NOTICE_UNAVAILABLE'; end if;
  return result;
end;
$$;

create function public.admin_save_partner_notice(
  expected_revision integer, p_title text, p_body text, p_destination text, p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  if expected_revision is null or p_title is null or p_body is null or p_enabled is null
    or char_length(btrim(p_title)) not between 1 and 100
    or char_length(btrim(p_body)) not between 1 and 320
    or p_destination is null or p_destination not in ('partners','explore','faq','home','support','mascot','write')
    or concat(p_title,' ',p_body) ~* '(https?://|www[.]|://|[[:alnum:]-]+[.][[:alpha:]]{2,}([/:?#[:space:]]|$))'
  then raise exception 'INVALID_NOTICE' using errcode='22023'; end if;

  update nova_security.partner_notice set
    draft=jsonb_build_object('title',btrim(p_title),'body',btrim(p_body),'destination',p_destination,'enabled',p_enabled),
    revision=revision+1, updated_at=now()
  where singleton and revision=expected_revision;
  if not found then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
  result:=nova_security.partner_notice_payload();

  insert into public.audit_log(actor_user_id,action,entity_type,metadata)
  values(auth.uid(),'PARTNER_NOTICE_DRAFT_SAVED','PLATFORM',jsonb_build_object('revision',result->'revision','destination',p_destination,'enabled',p_enabled));
  return result;
end;
$$;

create function public.admin_publish_partner_notice(expected_revision integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  if expected_revision is null then raise exception 'INVALID_NOTICE' using errcode='22023'; end if;

  update nova_security.partner_notice set published=draft,revision=revision+1,updated_at=now()
  where singleton and revision=expected_revision;
  if not found then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
  result:=nova_security.partner_notice_payload();

  insert into public.audit_log(actor_user_id,action,entity_type,metadata)
  values(auth.uid(),'PARTNER_NOTICE_PUBLISHED','PLATFORM',jsonb_build_object('revision',result->'revision','destination',result->'published'->'destination','enabled',result->'published'->'enabled'));
  return result;
end;
$$;

revoke execute on function public.admin_get_partner_notice() from public, anon, authenticated, service_role;
revoke execute on function public.admin_save_partner_notice(integer,text,text,text,boolean) from public, anon, authenticated, service_role;
revoke execute on function public.admin_publish_partner_notice(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_get_partner_notice() to authenticated;
grant execute on function public.admin_save_partner_notice(integer,text,text,text,boolean) to authenticated;
grant execute on function public.admin_publish_partner_notice(integer) to authenticated;
