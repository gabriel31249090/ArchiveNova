begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); ch2 uuid:=gen_random_uuid(); parent uuid:=gen_random_uuid(); reply uuid; p uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-before-a@example.invalid','{"username":"qa_before_a"}'),(b,'qa-before-b@example.invalid','{"username":"qa_before_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA fixture','GENERAL','PUBLIC','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,w,1,'QA','Fictional','PUBLISHED',now()),(ch2,w,2,'QA','Fictional','PUBLISHED',now());
 insert into public.comments(id,chapter_id,user_id,body) values(parent,ch2,a,'QA parent');
 insert into public.community_posts(id,author_id,body,visibility) values(p,a,'QA post','PUBLIC');
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 insert into public.comments(chapter_id,user_id,parent_id,body) values(ch,b,parent,'QA legacy cross-thread') returning id into reply;
 if reply is null then raise exception 'legacy cross-thread did not reproduce';end if;
 update public.comments set chapter_id=ch2 where id=reply;
 if not found then raise exception 'legacy move did not reproduce';end if;
 insert into public.post_comments(post_id,user_id,body,status) values(p,b,'QA inconsistent status','HIDDEN');
 reset role;
 if not exists(select 1 from public.post_comments where user_id=b and status='HIDDEN') then raise exception 'legacy status spoof did not reproduce';end if;
end $$;
rollback;
