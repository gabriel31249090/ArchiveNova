-- Reproduce only in empty local test schema, no real content.
begin;
do $$
declare a uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); se uuid:=gen_random_uuid(); co uuid:=gen_random_uuid(); sh uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_LOCAL_FIXTURE_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-old-list@example.invalid','{"username":"qa_old_list"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA private placeholder','GENERAL','PRIVATE','ONGOING');
 insert into public.series(id,owner_id,title,visibility) values(se,a,'QA series','PUBLIC');
 insert into public.collections(id,owner_id,name,slug,visibility) values(co,a,'QA collection','qa-collection','PUBLIC');
 insert into public.shelves(id,owner_id,name,slug,visibility) values(sh,a,'QA shelf','qa-shelf','PUBLIC');
 insert into public.series_works(series_id,work_id,position) values(se,w,1);
 insert into public.collection_works(collection_id,work_id,added_by) values(co,w,a);
 insert into public.shelf_items(shelf_id,work_id,position,note) values(sh,w,1,'QA private association note');
 set local role anon;
 if not exists(select 1 from public.series_works where series_id=se and work_id=w) then raise exception 'legacy series exposure not reproduced';end if;
 if not exists(select 1 from public.collection_works where collection_id=co and work_id=w) then raise exception 'legacy collection exposure not reproduced';end if;
 if not exists(select 1 from public.shelf_items where shelf_id=sh and work_id=w and note='QA private association note') then raise exception 'legacy note exposure not reproduced';end if;
 reset role;
end $$;
rollback;
