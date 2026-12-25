-- Reproduce the old metadata/count exposure with fictional data only.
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
 if r->'series'->0->>'work_count'<>'2' or r->'collections'->0->>'work_count'<>'3' then raise exception 'legacy count leak no longer reproduced';end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if not exists(select 1 from public.series where id=se) or not exists(select 1 from public.collections where id=co) or not exists(select 1 from public.shelves where id=sh) then raise exception 'legacy parent exposure no longer reproduced';end if;
 if public.get_series(se) is null or public.get_collection(co) is null or public.get_shelf(sh) is null then raise exception 'legacy definer exposure no longer reproduced';end if;
 if not exists(select 1 from public.collection_works where collection_id=co and work_id=third) or not exists(select 1 from public.shelf_items where shelf_id=sh and work_id=third) then raise exception 'legacy association exposure no longer reproduced';end if;
 reset role;
end $$;
rollback;
