-- Validate the repaired list visibility and authorized existing behavior.
begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();
 se uuid:=gen_random_uuid();co uuid:=gen_random_uuid();sh uuid:=gen_random_uuid();pub uuid:=gen_random_uuid();priv uuid:=gen_random_uuid();third uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'old-list-own-a@example.invalid','{"username":"old_list_owner_a"}'),(b,'old-list-own-b@example.invalid','{"username":"old_list_owner_b"}'),(c,'old-list-own-c@example.invalid','{"username":"old_list_owner_c"}');
 insert into public.works(id,creator_id,title,rating,status,visibility) values
 (pub,a,'Public','GENERAL','ONGOING','PUBLIC'),(priv,a,'Private','GENERAL','DRAFT','PRIVATE'),(third,c,'Third party public','GENERAL','ONGOING','PUBLIC');
 insert into public.series(id,owner_id,title,visibility) values(se,a,'Series A','PUBLIC');
 insert into public.collections(id,owner_id,name,slug,visibility) values(co,a,'Collection A','old-owner-list','PUBLIC');
 insert into public.shelves(id,owner_id,name,slug,visibility) values(sh,a,'Shelf A','old-owner-shelf','PUBLIC');
 insert into public.series_works(series_id,work_id,position) values(se,pub,1),(se,priv,2);
 insert into public.collection_works(collection_id,work_id,added_by) values(co,pub,a),(co,priv,a),(co,third,a);
 insert into public.shelf_items(shelf_id,work_id,position) values(sh,pub,1),(sh,third,2);
 set local role anon;
 r:=public.get_public_profile('old_list_owner_a');
 if r->'series'->0->>'work_count'<>'1' or r->'collections'->0->>'work_count'<>'2' then raise exception 'anonymous hidden count leaked';end if;
 if public.get_series(se) is null or public.get_collection(co) is null or public.get_shelf(sh) is null then raise exception 'public anonymous access broken';end if;
 if jsonb_array_length(public.get_series(se)->'works')<>1 or jsonb_array_length(public.get_collection(co)->'works')<>2 then raise exception 'public card filtering broken';end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if exists(select 1 from public.series where id=se) or exists(select 1 from public.collections where id=co) or exists(select 1 from public.shelves where id=sh) then raise exception 'blocked parent exposed';end if;
 if public.get_series(se) is not null or public.get_collection(co) is not null or public.get_shelf(sh) is not null then raise exception 'blocked definer exposed';end if;
 if exists(select 1 from public.collection_works where collection_id=co and work_id=third) or exists(select 1 from public.shelf_items where shelf_id=sh and work_id=third) then raise exception 'blocked association exposed';end if;
 reset role;
 delete from public.user_blocks where blocker_id=a and blocked_id=b;
 insert into public.user_blocks(blocker_id,blocked_id) values(b,a);
 set local role authenticated;
 if public.get_series(se) is not null or public.get_collection(co) is not null or public.get_shelf(sh) is not null then raise exception 'reverse block exposed';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 if public.get_series(se) is null or public.get_collection(co) is null or public.get_shelf(sh) is null then raise exception 'own list denied';end if;
 if (select count(*) from public.series_works where series_id=se)<>2 then raise exception 'own membership denied';end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 update public.profiles set status='SUSPENDED' where id=a;
 set local role anon;
 if exists(select 1 from public.series where id=se) or exists(select 1 from public.collections where id=co) or exists(select 1 from public.shelves where id=sh) then raise exception 'inactive parent exposed';end if;
 if public.get_series(se) is not null or public.get_collection(co) is not null or public.get_shelf(sh) is not null then raise exception 'inactive owner definer exposed';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 if public.get_series(se) is null then raise exception 'own read lost while inactive';end if;
 reset role;
end $$;
rollback;
