-- QA safe: synthetic admins and tickets only. Never enable the real queue.
begin;
do $$
declare adm uuid:=gen_random_uuid(); modr uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); res jsonb; before_exp timestamptz;
begin
 if exists(select 1 from auth.users) or exists(select 1 from nova_queue.tickets) or (select enabled from nova_queue.settings where singleton) then raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED';end if;
 if has_function_privilege('anon','public.nova_queue_admin_controls(integer,boolean)','execute') or has_function_privilege('anon','public.nova_queue_admin_metrics()','execute') then raise exception 'anon can manage queue';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(adm,'qa-queue-admin@example.invalid','{"username":"qa_queue_admin"}'),(modr,'qa-queue-mod@example.invalid','{"username":"qa_queue_mod"}');
 update public.profiles set role='ADMIN' where id=adm;
 update public.profiles set role='MODERATOR' where id=modr;
 perform set_config('request.jwt.claim.sub',modr::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',modr)::text,true);
 begin perform public.nova_queue_admin_metrics();raise exception 'moderator can read metrics';exception when insufficient_privilege then null;end;
 begin perform public.nova_queue_admin_controls(1,true);raise exception 'moderator can manage queue';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',adm::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
 res:=public.nova_queue_admin_controls(1,true);
 if res->>'gateEnabled'<>'false' or res->>'capacity'<>'1' or res->>'admissionsPaused'<>'true' then raise exception 'controls changed gate or did not persist';end if;
 if not exists(select 1 from public.audit_log where actor_user_id=adm and action='NOVA_QUEUE_CONTROLS_CHANGED') then raise exception 'audit missing';end if;
 begin perform public.nova_queue_admin_controls(301,false);raise exception 'over-capacity accepted';exception when invalid_parameter_value then null;end;
 if public.nova_queue_poll(a)->>'state'<>'disabled' then raise exception 'gate bypass';end if;
 update nova_queue.settings set enabled=true where singleton;
 res:=public.nova_queue_poll(a);if res->>'state'<>'waiting' or res->>'paused'<>'true' then raise exception 'emergency pause admitted visitor';end if;
 res:=public.nova_queue_admin_metrics();if res->>'waiting'<>'1' or res->>'available'<>'0' then raise exception 'paused metrics wrong';end if;
 perform public.nova_queue_admin_controls(1,false);
 update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where id=a;
 if public.nova_queue_poll(a)->>'state'<>'admitted' then raise exception 'unpause did not resume FIFO';end if;
 select admitted_until into before_exp from nova_queue.tickets where id=a;
 if public.nova_queue_poll(b)->>'state'<>'waiting' then raise exception 'capacity exceeded';end if;
 if public.nova_queue_claim_signup_v3(a,gen_random_uuid(),gen_random_uuid()) is not true then raise exception 'claim failed';end if;
 perform public.nova_queue_admin_controls(1,true);
 if public.nova_queue_poll(c)->>'paused'<>'true' then raise exception 'pause lost while processing';end if;
 if (select admitted_until from nova_queue.tickets where id=a) is distinct from before_exp then raise exception 'pause changed valid admission';end if;
 res:=public.nova_queue_admin_metrics();if res->>'processing'<>'1' or res->>'waiting'<>'2' or res->>'available'<>'0' then raise exception 'aggregate metrics wrong';end if;
 if (select enabled from nova_queue.settings where singleton) is not true then raise exception 'admin controls disabled Auth gate';end if;
 -- Lowering capacity drains safely rather than evicting valid reservations.
 perform public.nova_queue_admin_controls(2,false);
 update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where id in(b,c);
 if public.nova_queue_poll(b)->>'state'<>'admitted' then raise exception 'second slot not released';end if;
 perform public.nova_queue_admin_controls(1,false);
 if public.nova_queue_poll(c)->>'state'<>'waiting' then raise exception 'lower capacity admitted too many';end if;
 if (select admitted_until from nova_queue.tickets where id=b) is null then raise exception 'existing admission evicted';end if;
 res:=public.nova_queue_admin_metrics();if res->>'admitted'<>'1' or res->>'processing'<>'1' or res->>'available'<>'0' then raise exception 'reduced capacity metrics wrong';end if;
end $$;
rollback;
