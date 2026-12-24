begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();w uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();feed jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-legacy-notice-a@example.invalid','{"username":"qa_legacy_notice_a"}'),(b,'qa-legacy-notice-b@example.invalid','{"username":"qa_legacy_notice_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA private title','GENERAL','PRIVATE','ONGOING');
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 insert into public.work_subscriptions(user_id,work_id) values(b,w);
 reset role;
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values(ch,w,1,'QA private chapter','Fixture','PUBLISHED',now());
 set local role authenticated;
 feed:=public.notifications_feed();
 if not exists(select 1 from jsonb_array_elements(feed->'items') x where x->>'work_title'='QA private title' and x->'payload'->>'chapter_title'='QA private chapter') then raise exception 'legacy notice issue not reproduced';end if;
 reset role;
end $$;
rollback;
