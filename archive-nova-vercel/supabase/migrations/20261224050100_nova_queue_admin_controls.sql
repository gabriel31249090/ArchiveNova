-- Queue admin can see aggregate state and lower/recover the manual capacity. It cannot enable the Auth gate.
alter table nova_queue.settings add column admissions_paused boolean not null default false;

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
  if not cfg.admissions_paused and available>0 and pos<=available then
    update nova_queue.tickets set admitted_until=ts+interval '5 minutes' where id=ticket_id;
    return jsonb_build_object('state','admitted','expires_at',ts+interval '5 minutes');
  end if;
  -- Estimate from recent observed successes, never assume host capacity equals throughput.
  select count(*),min(finished_at) into completed_count,observed_since
    from nova_queue.tickets
    where finished_at>=ts-interval '5 minutes' and signup_used_at is not null and recovered_at is null;
  if cfg.admissions_paused then return jsonb_build_object('state','waiting','position',pos,'paused',true); end if;
  if completed_count>=10 and extract(epoch from ts-observed_since)>=30 then
    estimate_seconds:=greatest(5,least(3600,ceil(pos*extract(epoch from ts-observed_since)/completed_count)::integer));
    return jsonb_build_object('state','waiting','position',pos,'eta_seconds',estimate_seconds);
  end if;
  return jsonb_build_object('state','waiting','position',pos);
end;
$$;
create function public.nova_queue_admin_metrics()
returns jsonb language plpgsql security definer set search_path=pg_catalog,nova_queue as $$
declare cfg nova_queue.settings%rowtype; t timestamptz:=statement_timestamp(); wait_count bigint; admission_count bigint; claim_count bigint; recent_count bigint; stale_count bigint;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  select * into strict cfg from nova_queue.settings where singleton;
  select count(*) filter(where finished_at is null and claimed_at is null and admitted_until is null and waiting_until>t),
         count(*) filter(where finished_at is null and claimed_at is null and admitted_until>t),
         count(*) filter(where finished_at is null and claimed_at is not null),
         count(*) filter(where finished_at>=t-interval '5 minutes' and signup_used_at is not null and recovered_at is null),
         count(*) filter(where finished_at is null and claimed_at<=t-interval '10 minutes')
  into wait_count,admission_count,claim_count,recent_count,stale_count from nova_queue.tickets;
  return jsonb_build_object('gateEnabled',cfg.enabled,'admissionsPaused',cfg.admissions_paused,'capacity',cfg.capacity,
    'waiting',wait_count,'admitted',admission_count,'processing',claim_count,'completedFiveMinutes',recent_count,'staleClaims',stale_count,
    'available',case when not cfg.enabled or cfg.admissions_paused then 0 else greatest(0,cfg.capacity-admission_count-claim_count) end,'sampledAt',t);
end; $$;
create function public.nova_queue_admin_controls(next_capacity integer,next_pause boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,nova_queue as $$
declare cfg nova_queue.settings%rowtype;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  if next_capacity is null or next_capacity not between 1 and 300 or next_pause is null then raise exception 'INVALID_QUEUE_SETTING' using errcode='22023'; end if;
  select * into strict cfg from nova_queue.settings where singleton for update;
  if cfg.capacity is distinct from next_capacity or cfg.admissions_paused is distinct from next_pause then
    update nova_queue.settings set capacity=next_capacity,admissions_paused=next_pause where singleton;
    insert into public.audit_log(actor_user_id,action,entity_type,metadata) values(auth.uid(),'NOVA_QUEUE_CONTROLS_CHANGED','NOVA_QUEUE',jsonb_build_object('old_capacity',cfg.capacity,'new_capacity',next_capacity,'old_pause',cfg.admissions_paused,'new_pause',next_pause));
  end if;
  return public.nova_queue_admin_metrics();
end; $$;
revoke all on function public.nova_queue_admin_metrics(),public.nova_queue_admin_controls(integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.nova_queue_admin_metrics(),public.nova_queue_admin_controls(integer,boolean) to authenticated;
