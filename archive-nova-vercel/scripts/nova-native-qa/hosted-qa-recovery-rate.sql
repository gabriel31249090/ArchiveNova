-- QA ONLY. Synthetic checks in a rolled-back nested transaction, never production.
do $qa$
declare
 actor uuid:=gen_random_uuid();
 old_ticket uuid:=gen_random_uuid();
 old_execution uuid:=gen_random_uuid();
 old_auth_id uuid:=gen_random_uuid();
 waiting_ticket uuid:=gen_random_uuid();
 spare_ticket uuid:=gen_random_uuid();
 marker jsonb;
 status jsonb;
 checks integer:=0;
begin
 if exists(select 1 from auth.users) or exists(select 1 from nova_queue.tickets)
    or (select enabled from nova_queue.settings where singleton) then
   raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED';
 end if;
 begin
   insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
     values(actor,'nova-qa-rate@example.invalid','{"username":"nova_qa_rate"}','{}');
   perform public.consume_rate_limit(actor,'QA_BUCKET',1,60,null);
   begin
     perform public.consume_rate_limit(actor,'QA_BUCKET',1,60,null);
     raise exception 'QA_RATE_LIMIT_FAILED';
   exception when sqlstate 'P0001' then
     if sqlerrm<>'RATE_LIMITED' then raise; end if;
   end;
   checks:=checks+1;

   update nova_queue.settings set enabled=true,capacity=1 where singleton;
   if public.nova_queue_poll(old_ticket)->>'state'<>'admitted'
      or not public.nova_queue_claim_signup_v3(old_ticket,old_execution,old_auth_id) then raise exception 'QA_CLAIM_FAILED'; end if;
   checks:=checks+1;
   update nova_queue.tickets set claimed_at=clock_timestamp()-interval '9 minutes' where id=old_ticket;
   status:=public.nova_queue_poll(waiting_ticket);
   if status->>'state'<>'waiting' or status ? 'eta_seconds' then raise exception 'QA_FALSE_ETA_OR_PREMATURE_RECOVERY'; end if;
   checks:=checks+1;
   update nova_queue.tickets set claimed_at=clock_timestamp()-interval '11 minutes' where id=old_ticket;
   marker:=jsonb_build_object('ticket_id',old_ticket,'execution_id',old_execution);
   begin
     insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
       values(old_auth_id,'nova-qa-late@example.invalid',jsonb_build_object('nova_queue_claim',marker),'{}');
     raise exception 'QA_STALE_CLAIM_ACCEPTED';
   exception when insufficient_privilege then
     if position('Cadastro disponível' in sqlerrm)=0 then raise; end if;
   end;
   checks:=checks+1;
   update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where id=waiting_ticket;
   if public.nova_queue_poll(waiting_ticket)->>'state'<>'admitted' then raise exception 'QA_STALLED_SLOT_NOT_RECOVERED'; end if;
   checks:=checks+1;
   if public.nova_queue_poll(old_ticket)->>'state'<>'finished' then raise exception 'QA_ABANDONED_TICKET_NOT_FINISHED'; end if;
   checks:=checks+1;
   if public.nova_queue_finish_signup_v2(old_ticket,old_execution) then raise exception 'QA_DOUBLE_RELEASE'; end if;
   checks:=checks+1;
   insert into nova_queue.tickets(id,waiting_until,claimed_at,finished_at,signup_used_at)
     select gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '3 minutes',clock_timestamp()-g*interval '8 seconds',clock_timestamp()-g*interval '8 seconds' from generate_series(1,12) g;
   status:=public.nova_queue_poll(spare_ticket);
   if status->>'state'<>'waiting' or (status->>'eta_seconds') is null or (status->>'eta_seconds')::integer<5 then raise exception 'QA_NO_OBSERVED_ETA'; end if;
   checks:=checks+1;
   raise exception using errcode='P0004',message='NOVA_QA_RATE_RECOVERY_ROLLBACK';
 exception when sqlstate 'P0004' then
   if sqlerrm<>'NOVA_QA_RATE_RECOVERY_ROLLBACK' then raise; end if;
 end;
 if checks<>8 then raise exception 'QA_ASSERTION_COUNT_MISMATCH: %',checks; end if;
 if exists(select 1 from auth.users) or exists(select 1 from nova_queue.tickets)
    or exists(select 1 from public.rate_limit_events) or (select enabled from nova_queue.settings where singleton) then
   raise exception 'QA_ROLLBACK_FAILED';
 end if;
 raise notice '8 QA transaction assertions passed; synthetic rows restored.';
end $qa$;
