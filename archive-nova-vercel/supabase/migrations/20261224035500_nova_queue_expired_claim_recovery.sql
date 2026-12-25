-- Recover abandoned signups without oversubscribing the queue.
-- Only enable the queue after hosted Auth end-to-end tests.
alter table nova_queue.tickets add column recovered_at timestamptz;
create index nova_queue_stalled_claim_idx on nova_queue.tickets(claimed_at) where finished_at is null and claimed_at is not null;
create index nova_queue_recent_success_idx on nova_queue.tickets(finished_at) where signup_used_at is not null and recovered_at is null;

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
  completed_count bigint;
  observed_since timestamptz;
  estimate_seconds integer;
begin
  if ticket_id is null then raise exception 'Invalid ticket'; end if;
  select * into strict cfg from nova_queue.settings where singleton for update;
  if not cfg.enabled then return jsonb_build_object('state','disabled'); end if;
  ts := clock_timestamp();
  -- Finished identities remain tombstoned longer than visitor cookie validity.
  delete from nova_queue.tickets where finished_at < ts - interval '25 hours';
  -- Vercel signup execution is capped at 60 seconds. A 10-minute grace period
  -- keeps slow requests counted; abandon only claims no longer locked by Auth.
  -- Late Auth inserts cannot consume an abandoned or over-age reservation.
  update nova_queue.tickets set finished_at=ts,recovered_at=ts where id in (
    select x.id from nova_queue.tickets x where x.finished_at is null
      and x.claimed_at <= ts - interval '10 minutes'
    order by x.claimed_at limit 300 for update skip locked
  );
  -- Expire unclaimed reservations only. Never delete an in-flight signup.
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
  -- Estimate from recent observed successes, never assume host capacity equals throughput.
  select count(*),min(finished_at) into completed_count,observed_since
    from nova_queue.tickets
    where finished_at>=ts-interval '5 minutes' and signup_used_at is not null and recovered_at is null;
  if completed_count>=10 and extract(epoch from ts-observed_since)>=30 then
    estimate_seconds:=greatest(5,least(3600,ceil(pos*extract(epoch from ts-observed_since)/completed_count)::integer));
    return jsonb_build_object('state','waiting','position',pos,'eta_seconds',estimate_seconds);
  end if;
  return jsonb_build_object('state','waiting','position',pos);
end;
$$;


create or replace function nova_queue.guard_new_auth_user()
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
      and finished_at is null and signup_used_at is null
      and claimed_at > clock_timestamp() - interval '10 minutes';
  if not found then
    raise exception using errcode='42501', message='Cadastro disponível pelo formulário do Archive Nova.';
  end if;
  return new;
end;
$$;

revoke all on function nova_queue.guard_new_auth_user() from public, anon, authenticated, service_role;
revoke all on function public.nova_queue_poll(uuid) from public, anon, authenticated;
grant execute on function public.nova_queue_poll(uuid) to service_role;
