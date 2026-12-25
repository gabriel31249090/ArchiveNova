-- Additive external-resource QA workflow; the existing singleton row is untouched.
-- No resource is approved by this migration. Review exact URL and copy separately.
create function nova_security.partner_notice_external_url_ok(p_url text)
returns boolean language sql immutable security invoker set search_path=pg_catalog,pg_temp
as $$
  select coalesce(char_length(p_url)<=200 and p_url !~ '[[:space:][:cntrl:]]' and (
    p_url ~ '^https://www[.]gutenberg[.]org/ebooks/[1-9][0-9]{0,8}$'
    or p_url ~ '^https://openlibrary[.]org/works/OL[1-9][0-9]{0,8}W$'
    or p_url = 'https://github.com/gabriel31249090/ArchiveNova'
  ),false)
$$;
revoke execute on function nova_security.partner_notice_external_url_ok(text) from public,anon,authenticated,service_role;

create table nova_security.partner_notice_external_reviews (
  url text primary key check(nova_security.partner_notice_external_url_ok(url)),
  approved_notice jsonb not null check(jsonb_typeof(approved_notice)='object'
    and approved_notice->>'destination'='external' and approved_notice->>'external_url'=url),
  active boolean not null default false,
  reviewed_at timestamptz not null default now()
);
alter table nova_security.partner_notice_external_reviews enable row level security;
revoke all on nova_security.partner_notice_external_reviews from public,anon,authenticated,service_role;

create function nova_security.partner_notice_review_ok(p_notice jsonb)
returns boolean language sql stable security invoker set search_path=pg_catalog,pg_temp
as $$
  select nova_security.partner_notice_external_url_ok(p_notice->>'external_url')
    and exists(select 1 from nova_security.partner_notice_external_reviews r
      where r.url=p_notice->>'external_url' and r.active and r.approved_notice=p_notice)
$$;
revoke execute on function nova_security.partner_notice_review_ok(jsonb) from public,anon,authenticated,service_role;

create or replace function nova_security.partner_notice_payload()
returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp
as $$
  select jsonb_build_object('revision',revision,'published',published,'draft',draft,
    'external_reviewed',coalesce(draft->>'destination'='external' and nova_security.partner_notice_review_ok(draft),false))
  from nova_security.partner_notice where singleton
$$;

create or replace function public.public_get_partner_notice()
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp
as $$
  select case when published->'enabled'='true'::jsonb and
    (published->>'destination' in ('partners','explore','faq','home','support','mascot','write')
      or (published->>'destination'='external' and nova_security.partner_notice_review_ok(published)))
    then published else null end
  from nova_security.partner_notice where singleton
$$;

create function public.admin_save_external_partner_notice(
  expected_revision integer,p_title text,p_body text,p_external_url text,p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp
as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  if expected_revision is null or p_title is null or p_body is null or p_enabled is null
    or char_length(btrim(p_title)) not between 1 and 100
    or char_length(btrim(p_body)) not between 1 and 320
    or not nova_security.partner_notice_external_url_ok(p_external_url)
    or concat(p_title,' ',p_body) ~* '(https?://|www[.]|://|[[:alnum:]-]+[.][[:alpha:]]{2,}([/:?#[:space:]]|$))'
  then raise exception 'INVALID_NOTICE' using errcode='22023'; end if;
  update nova_security.partner_notice set
    draft=jsonb_build_object('title',btrim(p_title),'body',btrim(p_body),'destination','external','external_url',p_external_url,'enabled',p_enabled),
    revision=revision+1,updated_at=now()
  where singleton and revision=expected_revision;
  if not found then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
  result:=nova_security.partner_notice_payload();
  insert into public.audit_log(actor_user_id,action,entity_type,metadata)
    values(auth.uid(),'PARTNER_NOTICE_DRAFT_SAVED','PLATFORM',jsonb_build_object('revision',result->'revision','destination','external','enabled',p_enabled));
  return result;
end
$$;
revoke execute on function public.admin_save_external_partner_notice(integer,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_save_external_partner_notice(integer,text,text,text,boolean) to authenticated;

-- The existing publish RPC is the only publishing entry point; even an older
-- client cannot publish a pending external draft without exact operator review.
create or replace function public.admin_publish_partner_notice(expected_revision integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp
as $$
declare result jsonb; next_draft jsonb;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  if expected_revision is null then raise exception 'INVALID_NOTICE' using errcode='22023'; end if;
  select draft into next_draft from nova_security.partner_notice where singleton and revision=expected_revision for update;
  if not found then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
  if next_draft->>'destination'='external' then
    if not nova_security.partner_notice_external_url_ok(next_draft->>'external_url')
      then raise exception 'INVALID_NOTICE' using errcode='22023'; end if;
    if next_draft->'enabled'='true'::jsonb and not nova_security.partner_notice_review_ok(next_draft)
      then raise exception 'PARTNER_URL_REVIEW_REQUIRED' using errcode='42501'; end if;
  end if;
  update nova_security.partner_notice set published=draft,revision=revision+1,updated_at=now()
    where singleton and revision=expected_revision;
  result:=nova_security.partner_notice_payload();
  insert into public.audit_log(actor_user_id,action,entity_type,metadata)
    values(auth.uid(),'PARTNER_NOTICE_PUBLISHED','PLATFORM',jsonb_build_object('revision',result->'revision','destination',result->'published'->'destination','enabled',result->'published'->'enabled'));
  return result;
end
$$;
