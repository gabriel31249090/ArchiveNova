-- Append-only versioned consent. Disabled until the reviewed legal document exists.
create schema nova_legal;
revoke all on schema nova_legal from public, anon, authenticated, service_role;
create table nova_legal.settings (
  singleton boolean primary key default true check (singleton),
  version text check (version ~ '^[A-Za-z0-9._-]{1,64}$'),
  enabled boolean not null default false,
  check (not enabled or version is not null)
);
insert into nova_legal.settings(singleton) values(true);
create table nova_legal.acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (version ~ '^[A-Za-z0-9._-]{1,64}$'),
  accepted_at timestamptz not null default clock_timestamp(),
  primary key(user_id,version)
);
alter table nova_legal.settings enable row level security;
alter table nova_legal.acceptances enable row level security;
revoke all on all tables in schema nova_legal from public, anon, authenticated, service_role;

-- The server obtains account_id from a verified Auth session, never request JSON.
create function public.nova_legal_status(account_id uuid, expected_version text)
returns text language plpgsql security definer stable set search_path=pg_catalog,nova_legal as $$
begin
  if not exists(select 1 from nova_legal.settings where singleton and enabled and version=expected_version) then return 'unavailable'; end if;
  if not exists(select 1 from auth.users where id=account_id) then return 'unauthorized'; end if;
  if exists(select 1 from nova_legal.acceptances where user_id=account_id and version=expected_version)
     or exists(select 1 from auth.users where id=account_id and raw_app_meta_data->'nova_legal'->>'terms_version'=expected_version
                  and nullif(raw_app_meta_data->'nova_legal'->>'accepted_at','') is not null)
  then return 'accepted'; end if;
  return 'required';
end; $$;

create function public.nova_legal_accept(account_id uuid, expected_version text)
returns text language plpgsql security definer set search_path=pg_catalog,nova_legal as $$
declare cfg nova_legal.settings%rowtype;
begin
  select * into strict cfg from nova_legal.settings where singleton for share;
  if not cfg.enabled or cfg.version is distinct from expected_version then return 'unavailable'; end if;
  if not exists(select 1 from auth.users where id=account_id) then return 'unauthorized'; end if;
  insert into nova_legal.acceptances(user_id,version) values(account_id,expected_version) on conflict do nothing;
  return 'accepted';
end; $$;
revoke all on function public.nova_legal_status(uuid,text), public.nova_legal_accept(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_legal_status(uuid,text),public.nova_legal_accept(uuid,text) to service_role;
