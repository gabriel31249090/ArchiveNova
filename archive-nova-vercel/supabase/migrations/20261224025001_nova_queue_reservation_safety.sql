-- Keep the queue disabled until the protected signup route and Auth configuration are validated.
-- Claimed reservations are not reclaimed by polling; a slow upstream signup cannot be oversubscribed.
alter table nova_queue.tickets add column last_polled_at timestamptz;
alter table nova_queue.tickets add column claim_id uuid;
alter table nova_queue.tickets add column finished_at timestamptz;
create unique index nova_queue_claim_id_idx on nova_queue.tickets(claim_id) where claim_id is not null;
create index nova_queue_finished_idx on nova_queue.tickets(finished_at) where finished_at is not null;

-- Rate limit new identities per minute per hashed network; never persist a raw address.
create table nova_queue.rate_windows (
  network_key text not null check (network_key ~ '^[0-9a-f]{64}$'),
  minute_at timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (network_key, minute_at)
);
alter table nova_queue.rate_windows enable row level security;
revoke all on nova_queue.rate_windows from public, anon, authenticated;
create index nova_queue_rate_expiry_idx on nova_queue.rate_windows(minute_at);

create function public.nova_queue_allow_identity(network_key text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare
  window_start timestamptz := date_trunc('minute', clock_timestamp());
  accepted integer;
begin
  if network_key is null or network_key !~ '^[0-9a-f]{64}$' then return false; end if;
  delete from nova_queue.rate_windows w where w.minute_at < window_start - interval '10 minutes';
  insert into nova_queue.rate_windows as w(network_key,minute_at,hits)
    values (network_key,window_start,1)
    on conflict on constraint rate_windows_pkey do update
      set hits=w.hits+1 where w.hits<180
    returning hits into accepted;
  return accepted is not null;
end;
$$;
revoke all on function public.nova_queue_allow_identity(text) from public, anon, authenticated;
grant execute on function public.nova_queue_allow_identity(text) to service_role;

create or replace function public.nova_queue_poll(ticket_id uuid)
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
  -- Finished identities remain tombstoned longer than visitor cookie validity.
  delete from nova_queue.tickets where finished_at < ts - interval '25 hours';
  -- Expire only unclaimed reservations. Never delete an in-flight signup.
  delete from nova_queue.tickets where finished_at is null and claimed_at is null
    and ((admitted_until is null and waiting_until <= ts) or admitted_until <= ts);
  select * into t from nova_queue.tickets where id=ticket_id;
  if found then
    if t.finished_at is not null then return jsonb_build_object('state','finished'); end if;
    if t.claimed_at is not null then return jsonb_build_object('state','processing'); end if;
    if t.last_polled_at > ts - interval '8 seconds' then
      return jsonb_build_object('state','rate_limited','retry_after',8);
    end if;
  else
    -- Never accumulate an unbounded number of in-memory/client-generated tickets.
    if (select count(*) from nova_queue.tickets where finished_at is null) >= 5000 then
      return jsonb_build_object('state','rate_limited','retry_after',30);
    end if;
    insert into nova_queue.tickets(id,waiting_until,last_polled_at)
      values(ticket_id,ts+interval '2 minutes',ts);
  end if;
  update nova_queue.tickets set last_polled_at=ts, waiting_until=ts+interval '2 minutes'
    where id=ticket_id;
  select * into strict t from nova_queue.tickets where id=ticket_id;
  if t.admitted_until is not null then
    return jsonb_build_object('state','admitted','expires_at',t.admitted_until);
  end if;
  select greatest(0,cfg.capacity-count(*)::integer) into available
    from nova_queue.tickets where finished_at is null
      and (claimed_at is not null or admitted_until>ts);
  select count(*) into pos from nova_queue.tickets
    where finished_at is null and claimed_at is null
      and admitted_until is null and sequence_id<=t.sequence_id;
  -- Only reserve for the visitor actually polling, in FIFO order within the available slots.
  if available>0 and pos<=available then
    update nova_queue.tickets set admitted_until=ts+interval '5 minutes' where id=ticket_id;
    return jsonb_build_object('state','admitted','expires_at',ts+interval '5 minutes');
  end if;
  return jsonb_build_object('state','waiting','position',pos);
end;
$$;

-- New signatures bind a particular execution to its release.
create function public.nova_queue_claim_signup_v2(ticket_id uuid, execution_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
declare cfg nova_queue.settings%rowtype;
begin
  if ticket_id is null or execution_id is null then return false; end if;
  select * into strict cfg from nova_queue.settings where singleton for update;
  if not cfg.enabled then return false; end if;
  update nova_queue.tickets set claimed_at=clock_timestamp(),claim_id=execution_id
    where id=ticket_id and admitted_until>clock_timestamp() and claimed_at is null
      and finished_at is null;
  return found;
end;
$$;
create function public.nova_queue_finish_signup_v2(ticket_id uuid, execution_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, nova_queue
as $$
begin
  perform 1 from nova_queue.settings where singleton for update;
  update nova_queue.tickets set finished_at=clock_timestamp()
    where id=ticket_id and claim_id=execution_id and claimed_at is not null and finished_at is null;
  return found;
end;
$$;
revoke all on function public.nova_queue_claim_signup_v2(uuid,uuid) from public, anon, authenticated;
revoke all on function public.nova_queue_finish_signup_v2(uuid,uuid) from public, anon, authenticated;
grant execute on function public.nova_queue_claim_signup_v2(uuid,uuid) to service_role;
grant execute on function public.nova_queue_finish_signup_v2(uuid,uuid) to service_role;
-- Old calls are unsafe for in-flight reservations; prevent any server client using them.
revoke execute on function public.nova_queue_claim_signup(uuid) from service_role;
revoke execute on function public.nova_queue_finish_signup(uuid) from service_role;
