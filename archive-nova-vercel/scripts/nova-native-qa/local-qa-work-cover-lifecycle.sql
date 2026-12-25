-- Fictional local metadata; no remote Storage operations.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 s uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); orphan uuid:=gen_random_uuid();
 q uuid:=gen_random_uuid(); qwork uuid:=gen_random_uuid(); c record; base text; unknown_key text; i int;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
  (a,'cover-life-a@example.invalid','{"username":"cover_life_a"}'),
  (b,'cover-life-b@example.invalid','{"username":"cover_life_b"}'),
  (q,'cover-life-q@example.invalid','{"username":"cover_life_q"}');
 insert into public.works(id,creator_id,title,rating,status,visibility) values
  (w,a,'Fictional draft','GENERAL','DRAFT','PRIVATE'),(v,b,'Other draft','GENERAL','DRAFT','PRIVATE'),
  (qwork,q,'Quota draft','GENERAL','DRAFT','PRIVATE');
 if has_schema_privilege('authenticated','nova_work_cover_private','USAGE') or has_schema_privilege('anon','nova_work_cover_private','USAGE') then raise exception 'ledger visible';end if;
 if has_function_privilege('anon','public.nova_stage_work_cover(uuid,uuid,text,uuid)','EXECUTE') or
    has_function_privilege('authenticated','public.nova_claim_retired_work_cover(uuid)','EXECUTE') or
    has_function_privilege('authenticated','public.nova_ack_retired_work_cover(uuid,uuid,uuid)','EXECUTE') then raise exception 'browser cleanup allowed';end if;
 set local role service_role;
 if not public.nova_stage_work_cover(a,w,'front',s) then raise exception 'fresh stage denied';end if;
 begin perform public.nova_stage_work_cover(a,w,'front',s);raise exception 'duplicate accepted';exception when insufficient_privilege then null;end;
 begin perform public.nova_stage_work_cover(a,v,'front',u);raise exception 'foreign stage accepted';exception when insufficient_privilege then null;end;
 begin perform public.nova_stage_work_cover(a,w,'../',u);raise exception 'invalid face accepted';exception when invalid_parameter_value then null;end;
 if exists(select 1 from public.nova_claim_retired_work_cover(a)) then raise exception 'fresh stage claimed';end if;
 reset role;
 base:=a||'/'||w||'/'||s;unknown_key:=a||'/'||w||'/'||orphan||'/display.webp';
 insert into storage.objects(bucket_id,name) values('nova-work-covers-private',base||'/display.webp'),('nova-work-covers-private',base||'/thumb.webp'),('nova-work-covers-private',unknown_key);
 set local role service_role;
 begin perform public.nova_bind_work_cover(a,w,'back',s,400,600,'#112233');raise exception 'wrong face bound';exception when insufficient_privilege then null;end;
 perform public.nova_bind_work_cover(a,w,'front',s,400,600,'#112233');
 begin perform public.nova_stage_work_cover(a,w,'front',orphan);raise exception 'unknown namespace collision';exception when insufficient_privilege then null;end;
 if not public.nova_stage_work_cover(a,w,'front',t) then raise exception 'second stage denied';end if;
 reset role;
 if not exists(select 1 from nova_work_cover_private.asset_history where asset_id=s and staged_until is null and retired_at is null) then raise exception 'stage not consumed';end if;
 base:=a||'/'||w||'/'||t;
 insert into storage.objects(bucket_id,name) values('nova-work-covers-private',base||'/display.webp');
 set local role service_role;
 begin perform public.nova_bind_work_cover(a,w,'front',t,400,600,'#112233');raise exception 'partial bind accepted';exception when invalid_parameter_value then null;end;
 if exists(select 1 from public.nova_claim_retired_work_cover(a)) then raise exception 'fresh partial claimed';end if;
 reset role;
 update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '1 second' where asset_id=t;
 set local role service_role;
 select * into c from public.nova_claim_retired_work_cover(a);
 if not found or c.asset_id<>t or c.work_id<>w or c.display_path<>base||'/display.webp' or c.thumb_path<>base||'/thumb.webp' then raise exception 'wrong expired lease';end if;
 if public.nova_ack_retired_work_cover(a,t,c.lease_id) then raise exception 'present objects acknowledged';end if;
 if public.nova_ack_retired_work_cover(b,t,c.lease_id) then raise exception 'foreign ack';end if;
 if public.nova_ack_retired_work_cover(a,t,gen_random_uuid()) then raise exception 'wrong token ack';end if;
 reset role;
 -- Rename synthetic fixture objects to represent storage API removal.
 update storage.objects set name='fixture-removed/'||gen_random_uuid() where name=base||'/display.webp';
 set local role service_role;
 if not public.nova_ack_retired_work_cover(a,t,c.lease_id) then raise exception 'absence ack denied';end if;
 begin perform public.nova_stage_work_cover(a,w,'front',t);raise exception 'completed ID reused';exception when insufficient_privilege then null;end;
 reset role;
 insert into storage.objects(bucket_id,name) values('nova-work-covers-private',base||'/display.webp'),('nova-work-covers-private',base||'/thumb.webp');
 set local role service_role;
 begin perform public.nova_bind_work_cover(a,w,'front',t,400,600,'#112233');raise exception 'late bind accepted';exception when insufficient_privilege then null;end;
 perform public.nova_stage_work_cover(a,w,'front',u);
 reset role;
 if not exists(select 1 from public.work_cover_assets where asset_id=s) or not exists(select 1 from storage.objects where name=unknown_key) then raise exception 'live/unknown lost';end if;
 base:=a||'/'||w||'/'||u;
 insert into storage.objects(bucket_id,name) values('nova-work-covers-private',base||'/display.webp'),('nova-work-covers-private',base||'/thumb.webp');
 set local role service_role;
 perform public.nova_bind_work_cover(a,w,'front',u,400,600,'#112233');
 select * into c from public.nova_claim_retired_work_cover(a);
 if not found or c.asset_id<>s then raise exception 'replaced asset not tracked';end if;
 begin perform public.nova_bind_work_cover(a,w,'front',s,400,600,'#112233');raise exception 'retired bind accepted';exception when insufficient_privilege then null;end;
 reset role;
 delete from public.works where id=w;
 set local role service_role;
 select * into c from public.nova_claim_retired_work_cover(a);
 if not found or c.asset_id<>u then raise exception 'cascade lost ledger';end if;
 if exists(select 1 from public.nova_claim_retired_work_cover(a)) then raise exception 'claim budget exceeded';end if;
 reset role;
 -- Reserve 120 exact keys at once, even before Storage sees them.
 set local role service_role;
 for i in 1..60 loop perform public.nova_stage_work_cover(q,qwork,'spine',gen_random_uuid());end loop;
 begin perform public.nova_stage_work_cover(q,qwork,'spine',gen_random_uuid());raise exception 'quota bypass';exception when raise_exception then if sqlerrm<>'WORK_COVER_STORAGE_LIMIT' then raise;end if;end;
 reset role;
 update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '1 second' where owner_id=q;
 set local role service_role;
 if (select count(*) from public.nova_claim_retired_work_cover(q))<>2 then raise exception 'expired claim budget';end if;
 if not public.nova_stage_work_cover(q,qwork,'spine',gen_random_uuid()) then raise exception 'quota not recovered';end if;
 reset role;
 if not exists(select 1 from nova_work_cover_private.asset_history where asset_id=t and completed_at is not null and owner_id is null and work_id is null and display_path is null and thumb_path is null) then raise exception 'completed identifying data retained';end if;
 raise notice 'Work cover lifecycle fixture passed';
end $$;
rollback;
