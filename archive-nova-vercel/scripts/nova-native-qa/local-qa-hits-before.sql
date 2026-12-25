begin;
do $$
declare a uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-hit-before@example.invalid','{"username":"qa_hit_before"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (w,a,'QA one','GENERAL','PUBLIC','ONGOING'),(w2,a,'QA two','GENERAL','PRIVATE','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,w,1,'QA','Fictional','PUBLISHED',now()),(draft,w,2,'QA','Fictional','DRAFT',null);
 -- Reproduce old route's service write shape, not a request to a real website.
 insert into public.chapter_hits(chapter_id,work_id,visitor_hash) values(ch,w2,repeat('a',64)),(draft,w,repeat('b',64));
 insert into public.work_hits(work_id,visitor_hash) values(w2,repeat('a',64));
 if (select count(*) from public.chapter_hits where chapter_id=ch and work_id=w2)<>1 then raise exception 'legacy relation reproduction failed';end if;
 if not exists(select 1 from public.chapter_hits where chapter_id=draft) then raise exception 'legacy draft count reproduction failed';end if;
 if (select hits_count from public.works where id=w2)<>1 then raise exception 'legacy private hit counter reproduction failed';end if;
end $$;
rollback;
