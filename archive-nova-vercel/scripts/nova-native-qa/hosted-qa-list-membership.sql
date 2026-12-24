-- Empty QA database only; all content synthetic and rolled back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); pub uuid:=gen_random_uuid(); reg uuid:=gen_random_uuid(); se uuid:=gen_random_uuid(); co uuid:=gen_random_uuid(); sh uuid:=gen_random_uuid(); bse uuid:=gen_random_uuid(); bco uuid:=gen_random_uuid(); bsh uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-list-a@example.invalid','{"username":"qa_list_a"}'),(b,'qa-list-b@example.invalid','{"username":"qa_list_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (w,a,'QA private placeholder','GENERAL','PRIVATE','ONGOING'),
 (pub,a,'QA public placeholder','GENERAL','PUBLIC','ONGOING'),
 (reg,a,'QA registered placeholder','GENERAL','REGISTERED','ONGOING');
 insert into public.series(id,owner_id,title,visibility) values(se,a,'QA series','PUBLIC'),(bse,b,'QA series B','PUBLIC');
 insert into public.collections(id,owner_id,name,slug,visibility) values(co,a,'QA collection','qa-collection','PUBLIC'),(bco,b,'QA collection B','qa-collection-b','PUBLIC');
 insert into public.shelves(id,owner_id,name,slug,visibility) values(sh,a,'QA shelf','qa-shelf','PUBLIC'),(bsh,b,'QA shelf B','qa-shelf-b','PUBLIC');
 insert into public.series_works(series_id,work_id,position) values(se,w,1),(se,pub,2),(se,reg,3);
 insert into public.collection_works(collection_id,work_id,added_by) values(co,w,a),(co,pub,a),(co,reg,a);
 insert into public.shelf_items(shelf_id,work_id,position,note) values(sh,w,1,'QA private note'),(sh,pub,2,'QA public note'),(sh,reg,3,'QA registered note');
 set local role anon;
 if (select count(*) from public.series_works where series_id=se)<>1 then raise exception 'anonymous series membership exposure';end if;
 if (select count(*) from public.collection_works where collection_id=co)<>1 then raise exception 'anonymous collection membership exposure';end if;
 if (select count(*) from public.shelf_items where shelf_id=sh)<>1 then raise exception 'anonymous shelf membership exposure';end if;
 if not exists(select 1 from public.shelf_items where shelf_id=sh and work_id=pub and note='QA public note') then raise exception 'public membership removed';end if;
 if jsonb_array_length(public.get_series(se)->'works')<>1 or jsonb_array_length(public.get_collection(co)->'works')<>1 or jsonb_array_length(public.get_shelf(sh)->'works')<>1 then raise exception 'public RPC projection broken';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 if (select count(*) from public.series_works where series_id=se)<>2 then raise exception 'signed-in series visibility';end if;
 if (select count(*) from public.collection_works where collection_id=co)<>2 then raise exception 'signed-in collection visibility';end if;
 if (select count(*) from public.shelf_items where shelf_id=sh)<>2 then raise exception 'signed-in shelf visibility';end if;
 begin insert into public.series_works(series_id,work_id,position) values(bse,pub,1);raise exception 'other author series membership allowed';exception when insufficient_privilege then null;end;
 begin insert into public.collection_works(collection_id,work_id,added_by) values(bco,w,b);raise exception 'private collection insert allowed';exception when insufficient_privilege then null;end;
 begin insert into public.shelf_items(shelf_id,work_id,position) values(bsh,w,1);raise exception 'private shelf insert allowed';exception when insufficient_privilege then null;end;
 begin insert into public.collection_works(collection_id,work_id,added_by) values(bco,pub,a);raise exception 'forged collection attribution allowed';exception when insufficient_privilege then null;end;
 perform public.set_collection_work(bco,pub,true);perform public.set_shelf_work(bsh,pub,true);
 if not exists(select 1 from public.collection_works where collection_id=bco and work_id=pub and added_by=b) or not exists(select 1 from public.shelf_items where shelf_id=bsh and work_id=pub) then raise exception 'existing add RPC failed';end if;
 begin update public.collection_works set work_id=w where collection_id=bco and work_id=pub;raise exception 'private update allowed';exception when insufficient_privilege then null;end;
 begin update public.shelf_items set work_id=w where shelf_id=bsh and work_id=pub;raise exception 'private shelf update allowed';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 set local role authenticated;
 if (select count(*) from public.series_works where series_id=se)<>3 or (select count(*) from public.collection_works where collection_id=co)<>3 or (select count(*) from public.shelf_items where shelf_id=sh)<>3 then raise exception 'owner associations lost';end if;
 perform public.set_series_work(se,w,true);
 if not exists(select 1 from public.series_works where series_id=se and work_id=w) then raise exception 'owner series RPC broken';end if;
 reset role;
 -- A work formerly visible can become private; owner of the saved list retains its association for removal.
 update public.works set visibility='PRIVATE' where id=pub;
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 if not exists(select 1 from public.collection_works where collection_id=bco and work_id=pub) or not exists(select 1 from public.shelf_items where shelf_id=bsh and work_id=pub) then raise exception 'list owner cannot inspect historical membership';end if;
 perform public.set_collection_work(bco,pub,false);perform public.set_shelf_work(bsh,pub,false);
 if exists(select 1 from public.collection_works where collection_id=bco and work_id=pub) or exists(select 1 from public.shelf_items where shelf_id=bsh and work_id=pub) then raise exception 'cannot remove now-private work';end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);
 set local role anon;
 if exists(select 1 from public.series_works where series_id=se) or exists(select 1 from public.collection_works where collection_id=co) or exists(select 1 from public.shelf_items where shelf_id=sh) then raise exception 'newly private association still exposed';end if;
 reset role;
end $$;
rollback;
