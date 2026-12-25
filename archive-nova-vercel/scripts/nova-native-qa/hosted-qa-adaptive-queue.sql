-- QA-only aggregate fixture; automatic control remains off after rollback.
begin;
do $$
declare stalled uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); result jsonb; cap_before int;
begin
 if exists(select 1 from nova_queue.tickets) or (select enabled or adaptive_enabled from nova_queue.settings where singleton) then raise exception 'QA_ONLY_DISABLED_EMPTY_QUEUE_REQUIRED';end if;
 if has_function_privilege('anon','public.nova_queue_adaptive_tick()','execute') or has_function_privilege('authenticated','public.nova_queue_adaptive_tick()','execute') or not has_function_privilege('service_role','public.nova_queue_adaptive_tick()','execute') then raise exception 'adaptive grants invalid';end if;
 if public.nova_queue_adaptive_tick()->>'state'<>'disabled' then raise exception 'adaptive default not disabled';end if;
 update nova_queue.settings set enabled=true,adaptive_enabled=true,capacity=10 where singleton;
 result:=public.nova_queue_adaptive_tick();if result->>'effectiveCapacity'<>'10' then raise exception 'no samples changed cap';end if;
 if public.nova_queue_adaptive_tick()->>'state'<>'too_soon' then raise exception 'throttle bypass';end if;
 insert into nova_queue.tickets(id,waiting_until,admitted_until,claimed_at,claim_id) values(stalled,clock_timestamp()+interval '2 minutes',clock_timestamp()+interval '5 minutes',clock_timestamp()-interval '100 seconds',gen_random_uuid());
 update nova_queue.settings set adaptive_last_tick=clock_timestamp()-interval '61 seconds' where singleton;
 result:=public.nova_queue_adaptive_tick();if result->>'state'<>'pressure_observed' or result->>'effectiveCapacity'<>'10' then raise exception 'single pressure sample changed; expected hysteresis';end if;
 update nova_queue.settings set adaptive_last_tick=clock_timestamp()-interval '61 seconds' where singleton;
 result:=public.nova_queue_adaptive_tick();if result->>'state'<>'decreased_after_pressure' or result->>'effectiveCapacity'<>'7' then raise exception 'pressure did not reduce cap';end if;
 if not exists(select 1 from nova_queue.tickets where id=stalled and finished_at is null) then raise exception 'adaptive tick evicted live claim';end if;
 -- Hold the effective cap without granting beyond it, even below the manual ceiling.
 update nova_queue.settings set adaptive_capacity=1 where singleton;
 if public.nova_queue_poll(a)->>'state'<>'waiting' then raise exception 'effective cap ignored';end if;
 update nova_queue.settings set admissions_paused=true where singleton;
 if public.nova_queue_adaptive_tick()->>'state'<>'paused' then raise exception 'manual emergency pause overridden';end if;
 update nova_queue.settings set admissions_paused=false,adaptive_capacity=5,adaptive_last_tick=clock_timestamp()-interval '61 seconds',adaptive_last_change=clock_timestamp()-interval '4 minutes',adaptive_pressure_samples=0,adaptive_healthy_samples=0 where singleton;
 -- No real data: synthetic successful claims, 1s latency, active backlog.
 update nova_queue.tickets set finished_at=clock_timestamp()-interval '1 minute' where id=stalled;
 insert into nova_queue.tickets(id,waiting_until,admitted_until,claimed_at,finished_at,signup_used_at,claim_id)
 select gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '1 minute',clock_timestamp()-interval '90 seconds',clock_timestamp()-interval '89 seconds',clock_timestamp()-interval '89 seconds',gen_random_uuid() from generate_series(1,12);
 result:=public.nova_queue_adaptive_tick();if result->>'effectiveCapacity'<>'5' or result->>'state'<>'healthy_sample' then raise exception 'one healthy sample increased capacity';end if;
 update nova_queue.settings set adaptive_last_tick=clock_timestamp()-interval '61 seconds' where singleton;
 result:=public.nova_queue_adaptive_tick();if result->>'effectiveCapacity'<>'5' then raise exception 'two healthy samples increased capacity';end if;
 update nova_queue.settings set adaptive_last_tick=clock_timestamp()-interval '61 seconds' where singleton;
 result:=public.nova_queue_adaptive_tick();if result->>'effectiveCapacity'<>'6' or result->>'state'<>'increased_after_healthy_samples' then raise exception 'recovery hysteresis failed';end if;
 update nova_queue.settings set capacity=3,adaptive_last_tick=clock_timestamp()-interval '61 seconds' where singleton;
 result:=public.nova_queue_adaptive_tick();if (result->>'effectiveCapacity')::int>3 then raise exception 'manual ceiling exceeded';end if;
 update nova_queue.settings set adaptive_enabled=false where singleton;
 if public.nova_queue_adaptive_tick()->>'state'<>'disabled' then raise exception 'cannot disable adaptive';end if;
end $$;
rollback;
