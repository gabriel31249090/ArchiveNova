-- Signup-only queue. Keep disabled until the signup endpoint is integrated.
alter table nova_queue.tickets add column claimed_at timestamptz;

create function public.nova_queue_claim_signup(ticket_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare cfg nova_queue.settings%rowtype;
begin
  select * into strict cfg from nova_queue.settings where singleton for update;
  if not cfg.enabled then return false; end if;
  update nova_queue.tickets
    set claimed_at=clock_timestamp()
    where id=ticket_id and admitted_until>clock_timestamp()
      and claimed_at is null;
  return found;
end;
$$;

create function public.nova_queue_finish_signup(ticket_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
begin
  perform 1 from nova_queue.settings where singleton for update;
  delete from nova_queue.tickets where id=ticket_id and claimed_at is not null;
  return found;
end;
$$;

revoke all on function public.nova_queue_claim_signup(uuid) from public, anon, authenticated;
revoke all on function public.nova_queue_finish_signup(uuid) from public, anon, authenticated;
grant execute on function public.nova_queue_claim_signup(uuid) to service_role;
grant execute on function public.nova_queue_finish_signup(uuid) to service_role;

comment on function public.nova_queue_claim_signup(uuid) is
  'Atomically claims a single signup slot. Trusted server must verify ticket ownership and enforce bounded signup timeout.';
comment on function public.nova_queue_finish_signup(uuid) is
  'Release signup slot after the actual signup operation has settled. Never release while an upstream signup is still running.';
