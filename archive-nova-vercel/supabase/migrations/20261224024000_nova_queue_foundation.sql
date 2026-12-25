-- Staged foundation only. No existing routes or authentication are changed.
create schema if not exists nova_queue;
revoke all on schema nova_queue from public, anon, authenticated;
create table nova_queue.tickets (
  id uuid primary key,
  sequence_id bigint generated always as identity unique,
  created_at timestamptz not null default clock_timestamp(),
  waiting_until timestamptz not null,
  admitted_until timestamptz
);
create index nova_queue_waiting_idx on nova_queue.tickets(sequence_id) where admitted_until is null;
create index nova_queue_admitted_idx on nova_queue.tickets(admitted_until) where admitted_until is not null;
alter table nova_queue.tickets enable row level security;
revoke all on nova_queue.tickets from public, anon, authenticated;
create table nova_queue.settings (
  singleton boolean primary key default true check (singleton),
  capacity integer not null check (capacity between 1 and 10000),
  enabled boolean not null default false
);
alter table nova_queue.settings enable row level security;
revoke all on nova_queue.settings from public, anon, authenticated;
insert into nova_queue.settings(singleton,capacity,enabled) values(true,300,false);

-- Only trusted backend can call. Caller must authenticate ticket ownership
-- and enforce request limits before invoking this RPC.
create function public.nova_queue_poll(ticket_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare
  cfg nova_queue.settings%rowtype;
  t nova_queue.tickets%rowtype;
  ts timestamptz;
  available integer;
  pos bigint;
begin
  if ticket_id is null then raise exception 'Invalid ticket'; end if;
  select * into strict cfg from nova_queue.settings where singleton for update;
  if not cfg.enabled then return jsonb_build_object('state','disabled'); end if;
  ts := clock_timestamp();
  delete from nova_queue.tickets where
    (admitted_until is null and waiting_until <= ts)
    or admitted_until <= ts;
  insert into nova_queue.tickets(id,waiting_until) values(ticket_id,ts+interval '2 minutes')
    on conflict(id) do nothing;
  update nova_queue.tickets set waiting_until=ts+interval '2 minutes'
    where id=ticket_id and admitted_until is null;
  select greatest(0,cfg.capacity-count(*)::integer) into available
    from nova_queue.tickets where admitted_until>ts;
  if available>0 then
    update nova_queue.tickets set admitted_until=ts+interval '5 minutes'
      where id in (select id from nova_queue.tickets where admitted_until is null
        order by sequence_id limit available);
  end if;
  select * into strict t from nova_queue.tickets where id=ticket_id;
  if t.admitted_until is not null then
    return jsonb_build_object('state','admitted','expires_at',t.admitted_until);
  end if;
  select count(*) into pos from nova_queue.tickets
    where admitted_until is null and sequence_id<=t.sequence_id;
  return jsonb_build_object('state','waiting','position',pos);
end;
$$;
revoke all on function public.nova_queue_poll(uuid) from public, anon, authenticated;
grant execute on function public.nova_queue_poll(uuid) to service_role;
