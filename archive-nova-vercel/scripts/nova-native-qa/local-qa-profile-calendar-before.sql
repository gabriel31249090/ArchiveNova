begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();p uuid:=gen_random_uuid();h uuid:=gen_random_uuid();r jsonb;n integer;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'oldcal-a@example.invalid','{"username":"old_cal_a"}'),(b,'oldcal-b@example.invalid','{"username":"old_cal_b"}');
 insert into public.works(id,creator_id,title,rating,status,visibility) values(p,a,'QA public','GENERAL','ONGOING','PUBLIC'),(h,a,'QA private','GENERAL','ONGOING','PRIVATE');
 insert into public.chapters(work_id,chapter_number,title,content,status,published_at) values(p,1,'Public','QA','PUBLISHED',now()),(h,1,'Private','QA','PUBLISHED',now());
 insert into public.community_posts(author_id,body,visibility) values(a,'QA Public','PUBLIC'),(a,'QA Followers','FOLLOWERS');
 insert into public.creator_support_profiles(user_id,enabled,message) values(a,true,'QA support');
 set local role anon;
 r:=public.profile_contribution_calendar('old_cal_a');select sum((x->>'count')::int) into n from jsonb_array_elements(r) x;
 if n<>4 then raise exception 'legacy hidden calendar counts not reproduced %',n;end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if public.profile_contribution_calendar('old_cal_a')='[]'::jsonb then raise exception 'legacy blocked calendar exposure not reproduced';end if;
 if not exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'legacy blocked support exposure not reproduced';end if;
 reset role;
 update public.profiles set status='SUSPENDED' where id=a;
 set local role anon;
 if not exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'legacy suspended support exposure not reproduced';end if;
 reset role;
end $$;
rollback;
