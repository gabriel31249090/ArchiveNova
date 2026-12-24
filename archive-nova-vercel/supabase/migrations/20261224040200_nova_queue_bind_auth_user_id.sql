-- GoTrue creates the auth.users row before it writes custom app_metadata.
-- Bind admission to a server-generated UUID passed to the supported admin
-- createUser({id: ...}) API; anonymous GoTrue signup cannot supply this ID.
-- Rollout only with both server/client signup and database queue disabled;
-- deploy the new v3 caller before enabling.
alter table nova_queue.tickets add column auth_user_id uuid;
create unique index nova_queue_auth_user_id_idx on nova_queue.tickets(auth_user_id) where auth_user_id is not null;

create function public.nova_queue_claim_signup_v3(ticket_id uuid, execution_id uuid, auth_user_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare cfg nova_queue.settings%rowtype;
begin
  if ticket_id is null or execution_id is null or auth_user_id is null
     or auth_user_id = ticket_id or auth_user_id = execution_id
     or auth_user_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  then return false; end if;
  select * into strict cfg from nova_queue.settings where singleton for update;
  if not cfg.enabled then return false; end if;
  update nova_queue.tickets t
    set claimed_at=clock_timestamp(),claim_id=execution_id,auth_user_id=nova_queue_claim_signup_v3.auth_user_id
    where t.id=ticket_id and t.admitted_until>clock_timestamp() and t.claimed_at is null
      and t.finished_at is null and t.auth_user_id is null;
  return found;
exception when unique_violation then
  return false;
end;
$$;
revoke all on function public.nova_queue_claim_signup_v3(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.nova_queue_claim_signup_v3(uuid,uuid,uuid) to service_role;
-- Earlier claim signatures cannot safely authorize a GoTrue insert.
revoke execute on function public.nova_queue_claim_signup_v2(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function nova_queue.guard_new_auth_user()
returns trigger language plpgsql security definer
set search_path = pg_catalog,nova_queue
as $$
declare gate_enabled boolean;
begin
  select enabled into strict gate_enabled from nova_queue.settings where singleton;
  -- Legacy admission markers must not be persisted; the new route sends no marker.
  new.raw_app_meta_data:=coalesce(new.raw_app_meta_data,'{}'::jsonb)-'nova_queue_claim';
  if not gate_enabled then return new; end if;
  -- The secret random UUID is never delivered to the visitor. GoTrue's public
  -- signup assigns its own UUID, whereas only trusted admin API accepts custom id.
  -- The update consumes the exact server reservation in the Auth INSERT transaction.
  update nova_queue.tickets t set signup_used_at=clock_timestamp()
    where t.auth_user_id=new.id and t.claim_id is not null and t.claimed_at is not null
      and t.finished_at is null and t.signup_used_at is null
      and t.claimed_at>clock_timestamp()-interval '10 minutes';
  if not found then
    raise exception using errcode='42501',message='Cadastro disponível pelo formulário do Archive Nova.';
  end if;
  return new;
end;
$$;
revoke all on function nova_queue.guard_new_auth_user() from public,anon,authenticated,service_role;
