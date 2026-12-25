begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
 w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); priv uuid:=gen_random_uuid(); reg uuid:=gen_random_uuid(); mature uuid:=gen_random_uuid();
 ch uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
 net text:=repeat('a',64); k text:=repeat('b',64); i int;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 perform set_config('request.jwt.claim.sub','',true);
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-hit-a@example.invalid','{"username":"qa_hit_a"}'),
 (b,'qa-hit-b@example.invalid','{"username":"qa_hit_b"}'),
 (m,'qa-hit-m@example.invalid','{"username":"qa_hit_m"}');
 update public.profiles set role='MODERATOR' where id=m;
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (w,a,'QA public','GENERAL','PUBLIC','ONGOING'),(w2,a,'QA public 2','GENERAL','PUBLIC','ONGOING'),
 (priv,a,'QA private','GENERAL','PRIVATE','ONGOING'),(reg,a,'QA registered','GENERAL','REGISTERED','ONGOING'),
 (mature,a,'QA mature','MATURE','PUBLIC','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,w,1,'QA','Fictional','PUBLISHED',now()),(draft,w,2,'QA','Fictional','DRAFT',null);
 if has_function_privilege('anon','public.nova_record_read_hit(uuid,uuid,uuid,text,text,text)','EXECUTE') then raise exception 'anon RPC exposed';end if;
 if has_function_privilege('authenticated','public.nova_record_read_hit(uuid,uuid,uuid,text,text,text)','EXECUTE') then raise exception 'auth RPC exposed';end if;
 if has_table_privilege('authenticated','public.work_hits','INSERT') then raise exception 'direct work hits';end if;
 if has_table_privilege('service_role','nova_security.hit_rate_windows','SELECT') then raise exception 'private limiter exposed';end if;
 set local role service_role;
 if not public.nova_record_read_hit(w,null,null,net,k,null) then raise exception 'public work hit failed';end if;
 if public.nova_record_read_hit(w,null,null,net,k,null) then raise exception 'duplicate work counted';end if;
 if not public.nova_record_read_hit(w,ch,null,net,k,'Archive Nova') then raise exception 'public chapter hit failed';end if;
 if public.nova_record_read_hit(w,ch,null,net,k,'Archive Nova') then raise exception 'duplicate chapter counted';end if;
 if not public.nova_record_read_hit(w,ch,null,net,repeat('d',64),'Archive Nova') then raise exception 'chapter-only read failed';end if;
 if public.nova_record_read_hit(w2,ch,null,net,k,null) then raise exception 'cross work accepted';end if;
 if public.nova_record_read_hit(w,draft,a,net,k,null) then raise exception 'draft chapter counted';end if;
 if public.nova_record_read_hit(priv,null,null,net,k,null) then raise exception 'anonymous private counted';end if;
 if public.nova_record_read_hit(priv,null,b,net,k,null) then raise exception 'other private counted';end if;
 if not public.nova_record_read_hit(priv,null,a,net,k,null) then raise exception 'owner private hit lost';end if;
 if public.nova_record_read_hit(reg,null,null,net,k,null) then raise exception 'registered anonymous counted';end if;
 if not public.nova_record_read_hit(reg,null,b,net,k,null) then raise exception 'registered member hit lost';end if;
 if public.nova_record_read_hit(x,null,null,net,k,null) then raise exception 'missing target counted';end if;
 if public.nova_record_read_hit(w,null,null,'invalid',k,null) then raise exception 'bad hash accepted';end if;
 reset role;
 if (select count(*) from public.work_hits where work_id=w)<>2 or (select hits_count from public.works where id=w)<>2 then raise exception 'work counter';end if;
 if (select count(*) from public.chapter_hits where chapter_id=ch)<>2 then raise exception 'chapter duplicate';end if;
 begin insert into public.chapter_hits(chapter_id,work_id,visitor_hash) values(ch,w2,repeat('c',64));raise exception 'privileged wrong work';exception when foreign_key_violation then null;end;
 update nova_security.public_age_guard set enabled=true;
 set local role service_role;
 if public.nova_record_read_hit(mature,null,null,net,k,null) then raise exception 'age guard bypass';end if;
 if public.nova_record_read_hit(mature,null,m,net,k,null) then raise exception 'staff age guard bypass';end if;
 if not public.nova_record_read_hit(mature,null,a,net,k,null) then raise exception 'owner age guard path lost';end if;
 reset role;
 update nova_security.public_age_guard set enabled=false;
 update public.profiles set status='SUSPENDED' where id=b;
 set local role service_role;
 if public.nova_record_read_hit(reg,null,b,net,repeat('d',64),null) then raise exception 'suspended registered reader';end if;
 reset role;
 -- Seed just below limit; test one accepted then one rejected, not bulk traffic.
 insert into nova_security.hit_rate_windows(network_key,minute_at,hits)
   values(repeat('e',64),date_trunc('minute',clock_timestamp()),239);
 set local role service_role;
 if not public.nova_record_read_hit(w,null,null,repeat('e',64),repeat('e',64),null) then raise exception 'last allowed hit';end if;
 if public.nova_record_read_hit(w,null,null,repeat('e',64),repeat('f',64),null) then raise exception 'limit bypass';end if;
 reset role;
 if (select hits_count from public.works where id=w)<>3 then raise exception 'rate limited hit counted';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 if jsonb_array_length(public.creator_analytics(w)->'chapters')<>1 then raise exception 'creator analytics broken';end if;
 reset role;
end $$;
rollback;
