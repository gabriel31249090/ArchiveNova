begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();visible uuid:=gen_random_uuid();resume uuid:=gen_random_uuid();chapter uuid:=gen_random_uuid();tag uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'oldfeed-a@example.invalid','{"username":"oldfeed_a"}'),(b,'oldfeed-b@example.invalid','{"username":"oldfeed_b"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,published_at) values
 (hidden,b,'Old feed source','GENERAL','ONGOING','PUBLIC',now()),(visible,b,'QA Visible feed','GENERAL','ONGOING','PUBLIC',now()),(resume,b,'QA Resume','GENERAL','ONGOING','PUBLIC',now());
 insert into public.bookmarks(user_id,work_id) values(a,hidden);
 insert into public.library_entries(user_id,work_id,state) values(a,hidden,'FAVORITE');
 update public.works set visibility='PRIVATE' where id=hidden;
 insert into public.tags(id,name,slug,type) values(tag,'New oldfeed hidden tag','oldfeed-hidden-tag','FREEFORM');
 insert into public.work_tags(work_id,tag_id) values(hidden,tag),(visible,tag);
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values(chapter,resume,1,'QA Withdrawn chapter','QA','PUBLISHED',now());
 insert into public.reading_history(user_id,work_id,chapter_id,progress_percent,completed) values(a,resume,chapter,30,false);
 update public.chapters set status='DRAFT' where id=chapter;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.discovery_feed('RECOMMENDED',50,0);
 if not exists(select 1 from jsonb_array_elements(r) x where x->'work'->>'id'=visible::text and x->>'reason_code'='TAG') then raise exception 'legacy private interest inference not reproduced: %',r;end if;
 r:=public.personalized_home(16);
 if not exists(select 1 from jsonb_array_elements(r->'continue_reading') x where x->>'last_chapter_id'=chapter::text) then raise exception 'legacy withdrawn chapter resume not reproduced';end if;
 if r->'viewer'->>'library_count'<>'1' then raise exception 'legacy hidden library count not reproduced';end if;
 reset role;
end $$;
rollback;
