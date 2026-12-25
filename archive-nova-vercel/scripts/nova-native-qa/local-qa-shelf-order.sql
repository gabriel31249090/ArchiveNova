begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();q uuid:=gen_random_uuid();
 w1 uuid:=gen_random_uuid();w2 uuid:=gen_random_uuid();draft uuid:=gen_random_uuid();foreign_work uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'shelf-a@example.invalid','{"username":"shelf_a"}'),(b,'shelf-b@example.invalid','{"username":"shelf_b"}'),(q,'shelf-q@example.invalid','{"username":"shelf_q"}');
 insert into public.works(id,creator_id,title,rating,status,visibility) values
  (w1,a,'First','GENERAL','ONGOING','PUBLIC'),(w2,a,'Second','GENERAL','COMPLETE','PUBLIC'),
  (draft,a,'Draft','GENERAL','DRAFT','PRIVATE'),(foreign_work,b,'Foreign','GENERAL','ONGOING','PUBLIC'),
  (hidden,b,'Hidden','GENERAL','DRAFT','PRIVATE');
 insert into public.library_entries(user_id,work_id,state) values(a,w1,'FAVORITE'),(a,foreign_work,'TO_READ'),(b,w2,'TO_READ');
 if has_function_privilege('anon','public.nova_save_shelf_order(uuid,text,uuid[],integer)','EXECUTE') or has_schema_privilege('authenticated','nova_security','USAGE') or has_table_privilege('authenticated','nova_security.shelf_orders','SELECT') or has_table_privilege('anon','nova_security.shelf_orders','SELECT') then raise exception 'direct write or private ledger exposed';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.nova_get_shelf_order(a,'profile');if r->>'revision'<>'0' or r->'ids'<>'[]'::jsonb then raise exception 'initial state incorrect';end if;
 r:=public.nova_save_shelf_order(a,'profile',array[w2,w1],0);
 if r->>'state'<>'saved' or r->>'revision'<>'1' or r->'ids'<>to_jsonb(array[w2,w1]) then raise exception 'first save incorrect';end if;
 r:=public.nova_save_shelf_order(a,'profile',array[w1,w2],0);if r->>'state'<>'conflict' then raise exception 'stale version accepted';end if;
 r:=public.nova_get_shelf_order(a,'profile');if r->'ids'<>to_jsonb(array[w2,w1]) then raise exception 'conflict overwrote';end if;
 begin perform public.nova_save_shelf_order(b,'profile',array[foreign_work],0);raise exception 'foreign owner edit';exception when insufficient_privilege then null;end;
 begin perform public.nova_save_shelf_order(a,'profile',array[draft],1);raise exception 'draft included';exception when insufficient_privilege then null;end;
 begin perform public.nova_save_shelf_order(a,'profile',array[foreign_work],1);raise exception 'foreign work curated';exception when insufficient_privilege then null;end;
 begin perform public.nova_save_shelf_order(a,'profile',array[w1,w1],1);raise exception 'duplicate allowed';exception when invalid_parameter_value then null;end;
 begin perform public.nova_save_shelf_order(a,'profile',array[w1,null],1);raise exception 'null id allowed';exception when invalid_parameter_value then null;end;
 begin perform public.nova_save_shelf_order(a,'profile',array_fill(w1,array[1001]),1);raise exception 'excess ids allowed';exception when invalid_parameter_value then null;end;
 r:=public.nova_save_shelf_order(a,'library',array[foreign_work,w1],0);if r->'ids'<>to_jsonb(array[foreign_work,w1]) then raise exception 'library save incorrect';end if;
 begin perform public.nova_save_shelf_order(a,'library',array[w2],1);raise exception 'unlisted library item allowed';exception when insufficient_privilege then null;end;
 begin perform public.nova_get_shelf_order(b,'library');raise exception 'foreign library exposed';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.nova_get_shelf_order(a,'profile');if r->'ids'<>to_jsonb(array[w2,w1]) or r->'revision'<>'null'::jsonb then raise exception 'public order denied or metadata leaked';end if;
 begin perform public.nova_get_shelf_order(a,'library');raise exception 'anonymous library exposed';exception when insufficient_privilege then null;end;
 reset role;
 update public.works set visibility='PRIVATE' where id=w2;
 set local role anon;
 r:=public.nova_get_shelf_order(a,'profile');if r->'ids'<>to_jsonb(array[w1]) then raise exception 'withdrawn work leaked';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 r:=public.nova_get_shelf_order(a,'profile');if r->'ids'<>to_jsonb(array[w1]) then raise exception 'foreign profile visibility incorrect';end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 set local role authenticated;
 begin perform public.nova_get_shelf_order(a,'profile');raise exception 'blocked profile exposed';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.nova_get_shelf_order(a,'library');if r->'ids'<>to_jsonb(array[w1]) then raise exception 'blocked work retained in order';end if;
 reset role;
 delete from public.library_entries where user_id=a and work_id=w1;
 set local role authenticated;
 r:=public.nova_get_shelf_order(a,'library');if r->'ids'<>'[]'::jsonb then raise exception 'removed library item retained';end if;
 r:=public.nova_save_shelf_order(a,'library',array[]::uuid[],1);if r->>'revision'<>'2' then raise exception 'clear order denied';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',q::text,true);set local role authenticated;
 for i in 0..19 loop
  r:=public.nova_save_shelf_order(q,'library',array[]::uuid[],i);
  if r->>'revision'<>(i+1)::text then raise exception 'quota setup failed';end if;
 end loop;
 begin perform public.nova_save_shelf_order(q,'library',array[]::uuid[],20);raise exception 'rate limit bypass';exception when raise_exception then if sqlerrm<>'RATE_LIMITED' then raise;end if;end;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 delete from auth.users where id=q;
 if exists(select 1 from nova_security.shelf_orders where owner_id=q) then raise exception 'account cascade did not delete shelf order';end if;
 raise notice 'Shelf order: privacy, ownership, publication, block, duplicate, bounds and conflict passed';
end $$;
rollback;
