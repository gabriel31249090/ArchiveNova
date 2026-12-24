begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();w uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-work-before-a@example.invalid','{"username":"qa_work_before_a"}'),(b,'qa-work-before-b@example.invalid','{"username":"qa_work_before_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA work','GENERAL','PUBLIC','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status) values(ch,w,1,'QA','Fictional text','PUBLISHED');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 update public.works set kudos_count=999,moderation_state='CLEAR' where id=w;
 if not found then raise exception 'legacy owner write not reproduced';end if;
 reset role;
 if (select kudos_count from public.works where id=w)<>999 then raise exception 'legacy counter spoof not reproduced';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 perform public.toggle_kudos(w);perform public.toggle_kudos(w);perform public.toggle_kudos(w);
 insert into public.comments(chapter_id,user_id,body) values(ch,b,'QA visible reader comment');
 reset role;
 if (select count(*) from public.notifications where type='KUDOS' and work_id=w and actor_user_id=b)<>2 then raise exception 'legacy notification repeat not reproduced';end if;
 if (select comments_count from public.works where id=w)<>0 then raise exception 'legacy counter gap not reproduced';end if;
end $$;
rollback;
