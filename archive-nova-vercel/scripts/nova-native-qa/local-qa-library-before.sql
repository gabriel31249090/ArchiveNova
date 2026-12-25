begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();w uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();ch2 uuid:=gen_random_uuid();payload jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-old-library-a@example.invalid','{"username":"qa_old_library_a"}'),(b,'qa-old-library-b@example.invalid','{"username":"qa_old_library_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA library before','GENERAL','PUBLIC','COMPLETE');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values(ch,w,1,'One','Fixture','PUBLISHED',now()),(ch2,w,2,'Two','Fixture','PUBLISHED',now());
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 perform public.set_library_state(w,'TO_READ');
 perform public.save_reading_progress(w,ch,99,100);
 reset role;
 if (select state from public.library_entries where user_id=b and work_id=w)<>'COMPLETED' then raise exception 'legacy first chapter bug not reproduced';end if;
 update public.chapters set status='DRAFT' where id=ch;
 set local role authenticated;
 payload:=public.my_library();
 if not exists(select 1 from jsonb_array_elements(payload->'entries') e where e->>'last_chapter_id'=ch::text) then raise exception 'legacy stale chapter pointer not reproduced';end if;
 if public.get_reading_progress(w)->>'chapter_id'<>ch::text then raise exception 'legacy stale reading progress not reproduced';end if;
 reset role;
 update public.works set title='QA hidden title',visibility='PRIVATE' where id=w;
 set local role authenticated;
 if public.get_reading_progress(w)='{}'::jsonb then raise exception 'legacy private progress exposure not reproduced';end if;
 if exists(select 1 from jsonb_array_elements(public.my_library()->'entries') e where e->>'title'='QA hidden title') then raise exception 'existing title visibility protection failed';end if;
 reset role;
end $$;
rollback;
