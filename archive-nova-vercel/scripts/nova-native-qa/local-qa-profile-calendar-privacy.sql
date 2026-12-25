begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();reg uuid:=gen_random_uuid();draft uuid:=gen_random_uuid();dead uuid:=gen_random_uuid();foreign_pub uuid:=gen_random_uuid();foreign_private uuid:=gen_random_uuid();r jsonb;n integer;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'cal-a@example.invalid','{"username":"cal_a"}'),(b,'cal-b@example.invalid','{"username":"cal_b"}'),(c,'cal-c@example.invalid','{"username":"cal_c"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,deleted_at) values
 (p,a,'QA public','GENERAL','ONGOING','PUBLIC',null),(h,a,'QA private','GENERAL','ONGOING','PRIVATE',null),
 (u,a,'QA unlisted','GENERAL','ONGOING','UNLISTED',null),(reg,a,'QA registered','GENERAL','ONGOING','REGISTERED',null),
 (draft,a,'QA draft','GENERAL','DRAFT','PUBLIC',null),(dead,a,'QA deleted','GENERAL','ONGOING','PUBLIC',now()),
 (foreign_pub,c,'QA contrib public','GENERAL','ONGOING','PUBLIC',null),(foreign_private,c,'QA contrib private','GENERAL','ONGOING','PRIVATE',null);
 insert into public.chapters(work_id,chapter_number,title,content,status,published_at) values
 (p,1,'Public','QA','PUBLISHED',now()-interval '1 day'),(h,1,'Private','QA','PUBLISHED',now()-interval '1 day'),
 (u,1,'Unlisted','QA','PUBLISHED',now()-interval '1 day'),(reg,1,'Registered','QA','PUBLISHED',now()-interval '1 day'),
 (draft,1,'Draft parent','QA','PUBLISHED',now()-interval '1 day'),(dead,1,'Deleted parent','QA','PUBLISHED',now()-interval '1 day'),
 (p,2,'Draft chapter','QA','DRAFT',now()-interval '1 day'),(p,3,'Future chapter','QA','PUBLISHED',now()+interval '1 day');
 insert into public.community_posts(author_id,body,visibility,created_at,deleted_at) values
 (a,'QA Public','PUBLIC',now()-interval '1 day',null),(a,'QA Followers','FOLLOWERS',now()-interval '1 day',null),(a,'QA Deleted','PUBLIC',now()-interval '1 day',now());
 insert into public.work_contributions(work_id,contributor_id,contribution_type,title,proposed_content,status,merged_at) values
 (foreign_pub,a,'NEW_CHAPTER','QA accepted public','QA public proposal','ACCEPTED',now()-interval '1 day'),
 (foreign_private,a,'NEW_CHAPTER','QA accepted private','QA private proposal','ACCEPTED',now()-interval '1 day'),
 (foreign_pub,a,'NEW_CHAPTER','QA open','QA pending proposal','OPEN',null);
 insert into public.creator_support_profiles(user_id,enabled,message,pix_key) values(a,true,'QA support','fixture-only@example.invalid'),(c,false,'QA disabled','fixture-disabled@example.invalid');
 set local role anon;
 r:=public.profile_contribution_calendar('cal_a');
 if jsonb_array_length(r)<>365 then raise exception 'calendar shape changed';end if;
 select sum((x->>'count')::int) into n from jsonb_array_elements(r) x;
 if n<>5 then raise exception 'anonymous activity % expected 5',n;end if;
 if not exists(select 1 from public.creator_support_profiles where user_id=a) or exists(select 1 from public.creator_support_profiles where user_id=c) then raise exception 'guest support visibility';end if;
 if public.profile_contribution_calendar('no_such_profile')<>'[]'::jsonb then raise exception 'missing identity';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 r:=public.profile_contribution_calendar('cal_a');select sum((x->>'count')::int) into n from jsonb_array_elements(r) x;
 if n<>5 then raise exception 'non-follower activity %',n;end if;
 reset role;
 insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);
 set local role authenticated;
 r:=public.profile_contribution_calendar('cal_a');select sum((x->>'count')::int) into n from jsonb_array_elements(r) x;
 if n<>6 then raise exception 'follower activity %',n;end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 set local role authenticated;
 if public.profile_contribution_calendar('cal_a')<>'[]'::jsonb or exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'blocked data exposed';end if;
 reset role;
 delete from public.user_blocks where blocker_id=a and blocked_id=b;
 insert into public.user_blocks(blocker_id,blocked_id) values(b,a);
 set local role authenticated;
 if public.profile_contribution_calendar('cal_a')<>'[]'::jsonb or exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'reverse block exposed';end if;
 reset role;
 delete from public.user_blocks where blocker_id=b and blocked_id=a;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.profile_contribution_calendar('cal_a');select sum((x->>'count')::int) into n from jsonb_array_elements(r) x;
 if n<>10 then raise exception 'own activity % expected 10',n;end if;
 if not exists(select 1 from public.creator_support_profiles where user_id=a and pix_key='fixture-only@example.invalid') then raise exception 'own support unavailable';end if;
 update public.creator_support_profiles set enabled=false where user_id=a;
 if not exists(select 1 from public.creator_support_profiles where user_id=a and not enabled) then raise exception 'own disabled copy unreadable';end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'disabled support exposed';end if;
 reset role;
 update public.creator_support_profiles set enabled=true where user_id=a;
 update public.profiles set status='SUSPENDED' where id=a;
 set local role anon;
 if public.profile_contribution_calendar('cal_a')<>'[]'::jsonb or exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'suspended exposed';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 if not exists(select 1 from public.creator_support_profiles where user_id=a) then raise exception 'suspended owner cannot remove sensitive data';end if;
 reset role;
end $$;
rollback;
