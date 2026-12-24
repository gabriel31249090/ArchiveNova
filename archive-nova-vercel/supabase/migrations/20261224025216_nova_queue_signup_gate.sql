-- Staged defense in depth for signup-only admission.
-- Queue remains disabled by default. Test on a fresh Supabase instance before rollout.
alter table nova_queue.tickets add column signup_used_at timestamptz;

create function nova_queue.guard_new_auth_user()
returns trigger language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare
  gate_enabled boolean;
  marker jsonb;
  ticket uuid;
  execution uuid;
begin
  select enabled into strict gate_enabled from nova_queue.settings where singleton;
  marker := new.raw_app_meta_data->'nova_queue_claim';
  -- A client can edit user_metadata, never trust it for admission.
  -- Strip the transient server marker before storing metadata or issuing JWTs.
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) - 'nova_queue_claim';

  if not gate_enabled then return new; end if;
  if marker is null or jsonb_typeof(marker) <> 'object'
    or coalesce(marker->>'ticket_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(marker->>'execution_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode='42501', message='Cadastro disponível pelo formulário do Archive Nova.';
  end if;
  ticket := (marker->>'ticket_id')::uuid;
  execution := (marker->>'execution_id')::uuid;

  -- In the same transaction as Auth user creation, consume this execution once.
  -- If Auth insert or the existing profile trigger fails, consumption rolls back.
  update nova_queue.tickets set signup_used_at=clock_timestamp()
    where id=ticket and claim_id=execution and claimed_at is not null
      and finished_at is null and signup_used_at is null;
  if not found then
    raise exception using errcode='42501', message='Cadastro disponível pelo formulário do Archive Nova.';
  end if;
  return new;
end;
$$;
revoke all on function nova_queue.guard_new_auth_user() from public, anon, authenticated, service_role;
create trigger nova_queue_guard_new_auth_user before insert on auth.users
  for each row execute function nova_queue.guard_new_auth_user();
