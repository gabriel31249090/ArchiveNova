-- Only run against disposable QA. Every synthetic mutation rolls back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); first_time timestamptz;
begin
  if has_function_privilege('anon','public.nova_legal_accept(uuid,text)','execute') or has_function_privilege('authenticated','public.nova_legal_accept(uuid,text)','execute') then raise exception 'client can forge acceptance'; end if;
  if has_function_privilege('anon','public.nova_legal_status(uuid,text)','execute') or has_function_privilege('authenticated','public.nova_legal_status(uuid,text)','execute') then raise exception 'client can query other user'; end if;
  if not has_function_privilege('service_role','public.nova_legal_accept(uuid,text)','execute') then raise exception 'server permission missing'; end if;
  if has_schema_privilege('authenticated','nova_legal','usage') or has_schema_privilege('anon','nova_legal','usage') then raise exception 'private schema exposed'; end if;
  if public.nova_legal_accept(a,'qa-v1') <> 'unavailable' then raise exception 'disabled gate ignored'; end if;
  insert into auth.users(id,email,raw_app_meta_data) values(a,'legal-a@example.invalid','{"nova_legal":{"terms_version":"qa-v1","accepted_at":"2026-01-01T00:00:00Z"}}'),(b,'legal-b@example.invalid','{}');
  update nova_legal.settings set enabled=true,version='qa-v1' where singleton;
  if public.nova_legal_status(a,'qa-v1') <> 'accepted' then raise exception 'signup consent lost'; end if;
  if public.nova_legal_status(b,'qa-v1') <> 'required' then raise exception 'consent assumed'; end if;
  if public.nova_legal_accept(b,'wrong-version') <> 'unavailable' then raise exception 'stale version accepted'; end if;
  if public.nova_legal_accept(gen_random_uuid(),'qa-v1') <> 'unauthorized' then raise exception 'unknown account accepted'; end if;
  if public.nova_legal_accept(b,'qa-v1') <> 'accepted' then raise exception 'valid acceptance failed'; end if;
  select accepted_at into first_time from nova_legal.acceptances where user_id=b and version='qa-v1';
  perform public.nova_legal_accept(b,'qa-v1');
  if (select accepted_at from nova_legal.acceptances where user_id=b and version='qa-v1') is distinct from first_time then raise exception 'timestamp overwritten'; end if;
  if public.nova_legal_status(b,'qa-v1') <> 'accepted' then raise exception 'status incorrect'; end if;
  update nova_legal.settings set version='qa-v2' where singleton;
  if public.nova_legal_status(b,'qa-v2') <> 'required' or public.nova_legal_status(a,'qa-v2') <> 'required' then raise exception 'new version not requested'; end if;
  if public.nova_legal_accept(b,'qa-v1') <> 'unavailable' then raise exception 'old version accepted'; end if;
  perform public.nova_legal_accept(b,'qa-v2');
  if (select count(*) from nova_legal.acceptances where user_id=b)<>2 then raise exception 'history lost'; end if;
  delete from auth.users where id=b;
  if exists(select 1 from nova_legal.acceptances where user_id=b) then raise exception 'erased account consent retained'; end if;
end $$;
rollback;
