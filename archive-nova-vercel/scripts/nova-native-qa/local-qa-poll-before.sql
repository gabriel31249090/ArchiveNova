-- Reproduce only in an empty, disposable local PostgreSQL schema before the fix.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p1 uuid; p2 uuid; o1 uuid; o2 uuid;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_LOCAL_FIXTURE_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-old-poll-a@example.invalid','{"username":"qa_old_poll_a"}'),(b,'qa-old-poll-b@example.invalid','{"username":"qa_old_poll_b"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 set local role authenticated;
 p1:=public.create_community_post('Old first fixture',array[]::text[],'PUBLIC','First?',array['one','two']);
 p2:=public.create_community_post('Old second fixture',array[]::text[],'PUBLIC','Second?',array['three','four']);
 select id into o1 from public.post_poll_options where post_id=p1 and position=1;
 select id into o2 from public.post_poll_options where post_id=p2 and position=1;
 update public.post_poll_options set vote_count=4 where id=o1;
 if (select vote_count from public.post_poll_options where id=o1)<>4 then raise exception 'legacy counter issue not reproduced';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 insert into public.post_poll_votes(post_id,option_id,user_id) values(p1,o2,b);
 if not exists(select 1 from public.post_poll_votes where post_id=p1 and option_id=o2 and user_id=b) then raise exception 'legacy mismatch issue not reproduced';end if;
 reset role;
end $$;
rollback;
