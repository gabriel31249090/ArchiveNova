begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
 w uuid:=gen_random_uuid(); wpriv uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); chpriv uuid:=gen_random_uuid(); chdraft uuid:=gen_random_uuid();
 vis uuid:=gen_random_uuid(); hid uuid:=gen_random_uuid(); priv uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid();
 rid uuid; other uuid; i int;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-report-a@example.invalid','{"username":"qa_report_a"}'),
 (b,'qa-report-b@example.invalid','{"username":"qa_report_b"}'),
 (m,'qa-report-m@example.invalid','{"username":"qa_report_m"}');
 update public.profiles set role='MODERATOR' where id=m;
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (w,a,'QA visible','GENERAL','PUBLIC','ONGOING'),(wpriv,a,'QA private','GENERAL','PRIVATE','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,w,1,'QA','Fictional','PUBLISHED',now()),(chpriv,wpriv,1,'QA','Fictional','PUBLISHED',now()),(chdraft,w,2,'QA','Fictional','DRAFT',null);
 insert into public.comments(id,chapter_id,user_id,body,status) values
 (vis,ch,a,'QA visible','VISIBLE'),(hid,ch,a,'QA hidden','HIDDEN'),
 (priv,chpriv,a,'QA private','VISIBLE'),(draft,chdraft,a,'QA draft','VISIBLE');
 -- Simulate the trusted background scanner's exact insert, not its detection algorithm.
 insert into public.reports(reporter_id,work_id,reason,details,status) values(null,w,'NOVASHIELD','QA internal','OPEN');
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 begin insert into public.reports(reporter_id,work_id,reason,status) values(b,w,'NOVASHIELD','RESOLVED');raise exception 'direct write';exception when insufficient_privilege then null;end;
 begin perform public.submit_report(w,null,'NOVASHIELD',null);raise exception 'internal reason spoof';exception when invalid_parameter_value then null;end;
 begin perform public.submit_report(wpriv,null,'SPAM',null);raise exception 'private target';exception when no_data_found then null;end;
 begin perform public.submit_report(null,priv,'SPAM',null);raise exception 'private comment';exception when no_data_found then null;end;
 begin perform public.submit_report(null,hid,'SPAM',null);raise exception 'hidden comment';exception when no_data_found then null;end;
 begin perform public.submit_report(null,draft,'SPAM',null);raise exception 'draft comment';exception when no_data_found then null;end;
 begin perform public.submit_report(w,vis,'SPAM',null);raise exception 'ambiguous target';exception when invalid_parameter_value then null;end;
 begin perform public.submit_report(w,null,'SPAM',repeat('x',5001));raise exception 'oversize';exception when invalid_parameter_value then null;end;
 rid:=public.submit_report(w,null,'spam','QA');
 if rid is distinct from public.submit_report(w,null,' SPAM ',' QA ') then raise exception 'retry not idempotent';end if;
 other:=public.submit_report(null,vis,'SPAM','QA');
 if other is null or other=rid then raise exception 'second target blocked';end if;
 if (select count(*) from public.reports where reporter_id=b)<>2 then raise exception 'wrong report count';end if;
 if exists(select 1 from public.reports where reason='NOVASHIELD') then raise exception 'internal report exposed';end if;
 begin perform public.resolve_report(rid,'RESOLVED');raise exception 'ordinary member resolved report';exception when insufficient_privilege then null;end;
 for i in 1..4 loop perform public.submit_report(w,null,'OTHER','QA synthetic reason '||i);end loop;
 begin perform public.submit_report(w,null,'HATE','QA limit');raise exception 'limit bypass';exception when raise_exception then if SQLERRM<>'RATE_LIMITED' then raise;end if;end;
 if public.submit_report(w,null,'SPAM','QA')<>rid then raise exception 'retry lost at limit';end if;
 reset role;
 if (select count(*) from public.rate_limit_events where actor_id=b and bucket='REPORT')<>6 then raise exception 'retry consumed quota';end if;
 perform set_config('request.jwt.claim.sub',m::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',m)::text,true);
 set local role authenticated;
 if jsonb_array_length(public.moderation_queue(80)->'items')<>7 then raise exception 'staff queue incomplete';end if;
 begin update public.reports set reason='HATE' where id=rid;raise exception 'staff direct modification';exception when insufficient_privilege then null;end;
 begin perform public.resolve_report(gen_random_uuid(),'RESOLVED');raise exception 'audit nonexistent report';exception when no_data_found then null;end;
 perform public.resolve_report(rid,'REVIEWING');perform public.resolve_report(rid,'RESOLVED');perform public.resolve_report(rid,'RESOLVED');
 if (select status from public.reports where id=rid)<>'RESOLVED' or (select resolved_at from public.reports where id=rid) is null then raise exception 'resolution failed';end if;
 begin perform public.resolve_report(rid,'REVIEWING');raise exception 'reopening closed report';exception when invalid_parameter_value then null;end;
 reset role;
 if (select count(*) from public.audit_log where entity_id=rid and entity_type='REPORT')<>2 then raise exception 'duplicate audit';end if;
 update public.profiles set status='SUSPENDED' where id=b;
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 begin perform public.submit_report(w,null,'OTHER','QA suspended');raise exception 'suspended reported';exception when insufficient_privilege then null;end;
 reset role;
 if has_function_privilege('anon','public.submit_report(uuid,uuid,text,text)','EXECUTE') then raise exception 'anonymous RPC';end if;
end $$;
rollback;
