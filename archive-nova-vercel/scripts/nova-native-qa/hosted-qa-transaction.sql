-- QA ONLY: run in newly provisioned empty Archive Nova test project.
-- Do not run in production. No passwords, real addresses, emails, external calls or persisted accounts.
-- Nested subtransaction rolls back all synthetic rows and config changes after assertions.
do $qa$
declare
  owner_id uuid:=gen_random_uuid();
  admitted_id uuid:=gen_random_uuid();
  ticket uuid:=gen_random_uuid();
  execution_id uuid:=gen_random_uuid();
  ticket_two uuid:=gen_random_uuid();
  ticket_three uuid:=gen_random_uuid();
  marker jsonb;
  result jsonb;
  assertions integer:=0;
begin
  if exists(select 1 from auth.users)
     or exists(select 1 from nova_queue.tickets)
     or (select enabled from nova_queue.settings where singleton) then
    raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED';
  end if;
  begin
    insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
      values(owner_id,'nova-qa-disabled@example.invalid','{}','{"username":"nova_qa_disabled"}');
    if (select role from public.profiles where id=owner_id) is distinct from 'USER' then
      raise exception 'QA_DISABLED_GATE_PROFILE_FAILED';
    end if;
    assertions:=assertions+1;

    update nova_queue.settings set enabled=true,capacity=2 where singleton;
    begin
      insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
        values(gen_random_uuid(),'nova-qa-direct@example.invalid','{}','{}');
      raise exception 'QA_DIRECT_SIGNUP_UNEXPECTEDLY_ACCEPTED';
    exception when insufficient_privilege then
      if position('Cadastro disponível' in sqlerrm)=0 then raise; end if;
    end;
    assertions:=assertions+1;

    result:=public.nova_queue_poll(ticket);
    if result->>'state' is distinct from 'admitted' then raise exception 'QA_TICKET_NOT_ADMITTED'; end if;
    assertions:=assertions+1;
    if not public.nova_queue_claim_signup_v3(ticket,execution_id,admitted_id) then raise exception 'QA_CLAIM_FAILED'; end if;
    assertions:=assertions+1;
    if public.nova_queue_claim_signup_v3(ticket,gen_random_uuid(),gen_random_uuid()) then raise exception 'QA_DOUBLE_CLAIM'; end if;
    assertions:=assertions+1;
    if public.nova_queue_poll(ticket_two)->>'state' is distinct from 'admitted' then raise exception 'QA_SECOND_SLOT'; end if;
    assertions:=assertions+1;
    if public.nova_queue_poll(ticket_three)->>'state' is distinct from 'waiting' then raise exception 'QA_FREE_SLOT_OVERFLOW'; end if;
    assertions:=assertions+1;

    marker:=jsonb_build_object('ticket_id',ticket,'execution_id',execution_id);
    begin
      insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
        values(gen_random_uuid(),'nova-qa-forged@example.invalid','{}',jsonb_build_object('nova_queue_claim',marker));
      raise exception 'QA_USER_METADATA_BYPASS';
    exception when insufficient_privilege then
      if position('Cadastro disponível' in sqlerrm)=0 then raise; end if;
    end;
    assertions:=assertions+1;

    insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
      values(admitted_id,'nova-qa-admitted@example.invalid',
        jsonb_build_object('nova_legal',jsonb_build_object('terms_version','qa-only','accepted_at','2026-12-24T00:00:00Z')),
        '{"username":"nova_qa_admitted","role":"ADMIN"}');
    if (select role from public.profiles where id=admitted_id) is distinct from 'USER' then raise exception 'QA_ROLE_ESCALATION'; end if;
    assertions:=assertions+1;
    if (select raw_app_meta_data ? 'nova_queue_claim' from auth.users where id=admitted_id) is distinct from false then raise exception 'QA_MARKER_PERSISTED'; end if;
    assertions:=assertions+1;
    if (select raw_app_meta_data->'nova_legal'->>'terms_version' from auth.users where id=admitted_id) is distinct from 'qa-only' then raise exception 'QA_TERMS_RECORD_MISSING'; end if;
    assertions:=assertions+1;

    begin
      insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
        values(gen_random_uuid(),'nova-qa-reuse@example.invalid',jsonb_build_object('nova_queue_claim',marker),'{}');
      raise exception 'QA_CLAIM_REUSE';
    exception when insufficient_privilege then
      if position('Cadastro disponível' in sqlerrm)=0 then raise; end if;
    end;
    assertions:=assertions+1;
    if public.nova_queue_finish_signup_v2(ticket,gen_random_uuid()) then raise exception 'QA_WRONG_EXECUTION_RELEASE'; end if;
    assertions:=assertions+1;
    if not public.nova_queue_finish_signup_v2(ticket,execution_id) then raise exception 'QA_FINISH_FAILED'; end if;
    assertions:=assertions+1;
    if (select signup_used_at from nova_queue.tickets where id=ticket) is null then raise exception 'QA_CONSUMPTION_MISSING'; end if;
    assertions:=assertions+1;

    -- Advance synthetic ticket's poll timestamp without sleeping. No real data exists.
    update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 sec' where id=ticket_three;
    if public.nova_queue_poll(ticket_three)->>'state' is distinct from 'admitted' then raise exception 'QA_NEXT_SLOT_NOT_RELEASED'; end if;
    assertions:=assertions+1;
    raise exception using errcode='P0004',message='NOVA_QA_SUCCESS_ROLLBACK';
  exception when sqlstate 'P0004' then
    if sqlerrm <> 'NOVA_QA_SUCCESS_ROLLBACK' then raise; end if;
  end;
  if assertions<>16 then raise exception 'QA_ASSERTION_COUNT_MISMATCH: %',assertions; end if;
  if exists(select 1 from auth.users)
    or exists(select 1 from nova_queue.tickets)
    or (select enabled from nova_queue.settings where singleton) then
    raise exception 'QA_ROLLBACK_FAILED';
  end if;
  raise notice 'QA transactional checks passed: 16; synthetic state rolled back.';
end $qa$;
