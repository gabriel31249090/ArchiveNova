-- Conservative optional adaptive capacity. The manual ceiling remains authoritative. Disabled by default.
alter table nova_queue.settings
 add column adaptive_enabled boolean not null default false,
 add column adaptive_capacity integer check(adaptive_capacity between 1 and 300),
 add column adaptive_last_tick timestamptz,
 add column adaptive_last_change timestamptz,
 add column adaptive_pressure_samples integer not null default 0 check(adaptive_pressure_samples between 0 and 10),
 add column adaptive_healthy_samples integer not null default 0 check(adaptive_healthy_samples between 0 and 10),
 add column adaptive_reason text not null default 'disabled';

-- Run by a trusted scheduled task only after QA validation. No autostart or cron install in this migration.
-- Sample metrics are deliberately aggregated: no credential, e-mail, IP or visitor ID.
create function public.nova_queue_adaptive_tick()
returns jsonb language plpgsql security definer set search_path=pg_catalog,nova_queue as $$
declare cfg nova_queue.settings%rowtype; ts timestamptz:=clock_timestamp(); current_cap integer; next_cap integer;
 success_count bigint; backlog bigint; slow_count bigint; recent_recovery bigint; p95_seconds double precision; pressure integer; healthy integer; reason text;
begin
 select * into strict cfg from nova_queue.settings where singleton for update;
 if not cfg.enabled or not cfg.adaptive_enabled then return jsonb_build_object('state','disabled'); end if;
 if cfg.admissions_paused then return jsonb_build_object('state','paused'); end if;
 if cfg.adaptive_last_tick is not null and cfg.adaptive_last_tick>ts-interval '60 seconds' then return jsonb_build_object('state','too_soon');end if;
 current_cap:=greatest(1,least(cfg.capacity,300,coalesce(cfg.adaptive_capacity,cfg.capacity)));
 select count(*),percentile_cont(0.95) within group(order by extract(epoch from finished_at-claimed_at))
 into success_count,p95_seconds from nova_queue.tickets where finished_at>=ts-interval '5 minutes' and claimed_at is not null and signup_used_at is not null and recovered_at is null;
 select count(*) into slow_count from nova_queue.tickets where finished_at is null and claimed_at<ts-interval '90 seconds';
 select count(*) into recent_recovery from nova_queue.tickets where recovered_at>=ts-interval '5 minutes';
 select count(*) into backlog from nova_queue.tickets where finished_at is null and claimed_at is null and admitted_until is null and waiting_until>ts;
 pressure:=0;healthy:=0;next_cap:=current_cap;reason:='insufficient_or_mixed_samples';
 -- Thresholds are conservative hypotheses to tune after real provider tests, not measured service capacity.
 if slow_count>0 or recent_recovery>0 or (success_count>=10 and p95_seconds>=8) then
  pressure:=least(cfg.adaptive_pressure_samples+1,10);reason:='pressure_observed';
  if pressure>=2 and (cfg.adaptive_last_change is null or cfg.adaptive_last_change<=ts-interval '3 minutes') then
    next_cap:=greatest(1,floor(current_cap*0.75)::integer);reason:='decreased_after_pressure';pressure:=0;
  end if;
 elsif success_count>=10 and p95_seconds<=2 and backlog>0 then
  healthy:=least(cfg.adaptive_healthy_samples+1,10);reason:='healthy_sample';
  if healthy>=3 and (cfg.adaptive_last_change is null or cfg.adaptive_last_change<=ts-interval '3 minutes') then
    next_cap:=least(cfg.capacity,300,current_cap+greatest(1,ceil(current_cap*0.1)::integer));reason:='increased_after_healthy_samples';healthy:=0;
  end if;
 end if;
 update nova_queue.settings set adaptive_capacity=next_cap,adaptive_last_tick=ts,
   adaptive_last_change=case when next_cap<>current_cap then ts else adaptive_last_change end,
   adaptive_pressure_samples=pressure,adaptive_healthy_samples=healthy,adaptive_reason=reason where singleton;
 return jsonb_build_object('state',reason,'previousCapacity',current_cap,'effectiveCapacity',next_cap,'samples',success_count,'slowClaims',slow_count,'recoveries',recent_recovery,'waiting',backlog,'p95Seconds',p95_seconds);
end;$$;
revoke all on function public.nova_queue_adaptive_tick() from public,anon,authenticated,service_role;
grant execute on function public.nova_queue_adaptive_tick() to service_role;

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
  select greatest(0,(case when cfg.adaptive_enabled then least(cfg.capacity,coalesce(cfg.adaptive_capacity,cfg.capacity)) else cfg.capacity end)-count(*)::integer) into available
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
create or replace function public.nova_queue_admin_metrics()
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
  return jsonb_build_object('gateEnabled',cfg.enabled,'admissionsPaused',cfg.admissions_paused,'capacity',cfg.capacity,'adaptiveEnabled',cfg.adaptive_enabled,'effectiveCapacity',case when cfg.adaptive_enabled then least(cfg.capacity,coalesce(cfg.adaptive_capacity,cfg.capacity)) else cfg.capacity end,'adaptiveReason',cfg.adaptive_reason,
    'waiting',wait_count,'admitted',admission_count,'processing',claim_count,'completedFiveMinutes',recent_count,'staleClaims',stale_count,
    'available',case when not cfg.enabled or cfg.admissions_paused then 0 else greatest(0,(case when cfg.adaptive_enabled then least(cfg.capacity,coalesce(cfg.adaptive_capacity,cfg.capacity)) else cfg.capacity end)-admission_count-claim_count) end,'sampledAt',t);
end; $$;
