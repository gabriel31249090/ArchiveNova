-- Local empty disposable fixture only.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); pub uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); hiddench uuid:=gen_random_uuid(); v jsonb;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_LOCAL_FIXTURE_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-old-contrib-a@example.invalid','{"username":"qa_old_contrib_a"}'),(b,'qa-old-contrib-b@example.invalid','{"username":"qa_old_contrib_b"}');
 insert into public.works(id,creator_id,title,rating,visibility,status,allow_contributions) values(w,a,'QA private title','GENERAL','PRIVATE','ONGOING',true),(pub,a,'QA published title','GENERAL','PUBLIC','ONGOING',true);
 insert into public.chapters(id,work_id,chapter_number,title,content,status) values(ch,w,1,'QA private chapter','QA','DRAFT'),(hiddench,pub,1,'QA unpublished chapter','QA','DRAFT');
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 v:=public.get_collaboration_hub(w);
 if v->'work'->>'title'<>'QA private title' or jsonb_array_length(v->'chapters')<>1 then raise exception 'legacy private metadata issue not reproduced';end if;
 v:=public.get_collaboration_hub(pub);
 if jsonb_array_length(v->'chapters')<>1 then raise exception 'legacy unpublished metadata issue not reproduced';end if;
 perform public.submit_work_contribution(w,'NEW_CHAPTER','QA private proposal','QA content','QA title',null,null);
 reset role;
end $$;
rollback;
