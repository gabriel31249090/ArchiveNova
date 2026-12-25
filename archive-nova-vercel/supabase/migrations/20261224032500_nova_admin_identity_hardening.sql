-- Remove the second legacy e-mail-based privilege path (profile bootstrap).
-- Preserve the existing legitimate admin role; do not promote any new account.
create schema if not exists nova_security;
revoke all on schema nova_security from public, anon, authenticated, service_role;
create table nova_security.protected_admins (
  profile_id uuid primary key references public.profiles(id) on delete restrict
);
alter table nova_security.protected_admins enable row level security;
revoke all on nova_security.protected_admins from public, anon, authenticated, service_role;

-- Fresh QA may have no admin. On an existing deployment with more than one
-- active admin, stop rather than guessing which UUID is the protected owner.
-- The sole existing admin must be verified against the owner's account before deploying.
do $$
declare count_admins integer;
begin
  select count(*) into count_admins from public.profiles where role='ADMIN' and status='ACTIVE';
  if count_admins>1 then
    raise exception 'OWNER_ADMIN_SELECTION_REQUIRED';
  end if;
  insert into nova_security.protected_admins(profile_id)
    select id from public.profiles where role='ADMIN' and status='ACTIVE';
end;
$$;

create or replace function public.protect_archive_admin_profile()
returns trigger language plpgsql security definer
set search_path = pg_catalog, nova_security
as $$
begin
  -- No INSERT branch grants a role. Owner protection is by verified existing UUID only.
  if TG_OP='UPDATE' then
    if exists(select 1 from nova_security.protected_admins a where a.profile_id=old.id)
      and (new.id is distinct from old.id or new.role is distinct from 'ADMIN' or new.status is distinct from 'ACTIVE') then
      raise exception 'OWNER_ADMIN_PROTECTED' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.protect_archive_admin_profile() from public, anon, authenticated, service_role;
-- Existing BEFORE INSERT/UPDATE trigger still points to the same function.

create or replace function public.admin_set_user_role(
  target_user uuid,
  next_role text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  normalized text := upper(btrim(coalesce(next_role, 'USER')));
  previous_role text;
  protected_owner boolean;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if normalized not in ('USER','MODERATOR','ADMIN') then
    raise exception 'INVALID_ROLE';
  end if;
  if target_user = auth.uid() and normalized <> 'ADMIN' then
    raise exception 'CANNOT_DEMOTE_SELF' using errcode = '42501';
  end if;

  select p.role,
         exists(
           select 1 from nova_security.protected_admins a where a.profile_id = p.id
         )
  into previous_role, protected_owner
  from public.profiles p
  where p.id = target_user;

  if previous_role is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if protected_owner and normalized <> 'ADMIN' then
    raise exception 'OWNER_ADMIN_PROTECTED' using errcode = '42501';
  end if;

  update public.profiles
  set role = normalized,
      updated_at = now()
  where id = target_user;

  insert into public.audit_log(actor_user_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    'USER_ROLE_CHANGED',
    'USER',
    target_user,
    jsonb_build_object('from', previous_role, 'to', normalized)
  );
end;
$$;

create or replace function public.admin_set_user_status(
  target_user uuid,
  next_status text,
  reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  normalized text := upper(btrim(coalesce(next_status, 'ACTIVE')));
  previous_status text;
  protected_owner boolean;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if normalized not in ('ACTIVE','SUSPENDED','DELETED') then
    raise exception 'INVALID_STATUS';
  end if;
  if target_user = auth.uid() and normalized <> 'ACTIVE' then
    raise exception 'CANNOT_SUSPEND_SELF' using errcode = '42501';
  end if;

  select p.status,
         exists(
           select 1 from nova_security.protected_admins a where a.profile_id = p.id
         )
  into previous_status, protected_owner
  from public.profiles p
  where p.id = target_user;

  if previous_status is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if protected_owner and normalized <> 'ACTIVE' then
    raise exception 'OWNER_ADMIN_PROTECTED' using errcode = '42501';
  end if;

  update public.profiles
  set status = normalized,
      updated_at = now()
  where id = target_user;

  insert into public.audit_log(actor_user_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    'USER_STATUS_CHANGED',
    'USER',
    target_user,
    jsonb_build_object(
      'from', previous_status,
      'to', normalized,
      'reason', nullif(left(btrim(coalesce(reason, '')), 1000), '')
    )
  );
end;
$$;

