-- Empty QA database only. All fictional users, polls, votes and rate events roll back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 p1 uuid; p2 uuid; p3 uuid; o1 uuid; o2 uuid; o3 uuid; other uuid; private_option uuid; n bigint;
begin
 if exists(select 1 from auth.users) then raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED'; end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-poll-a@example.invalid','{"username":"qa_poll_a"}'),
 (b,'qa-poll-b@example.invalid','{"username":"qa_poll_b"}'),
 (c,'qa-poll-c@example.invalid','{"username":"qa_poll_c"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 set local role authenticated;
 p1:=public.create_community_post('First fictional poll',array[]::text[],'PUBLIC','First?',array['one','two']);
 p2:=public.create_community_post('Second fictional poll',array[]::text[],'PUBLIC','Second?',array['three','four']);
 p3:=public.create_community_post('Followers fictional poll',array[]::text[],'FOLLOWERS','Private?',array['five','six']);
 select id into o1 from public.post_poll_options where post_id=p1 and position=1;
 select id into o2 from public.post_poll_options where post_id=p1 and position=2;
 select id into o3 from public.post_poll_options where post_id=p2 and position=1;
 select id into private_option from public.post_poll_options where post_id=p3 and position=1;
 if o1 is null or o2 is null or private_option is null or o3 is null then raise exception 'poll creation RPC failed'; end if;
 begin update public.post_poll_options set vote_count=100 where id=o1;raise exception 'direct counter edited';exception when insufficient_privilege then null;end;
 begin update public.post_poll_options set post_id=p2 where id=o1;raise exception 'direct option moved';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 begin insert into public.post_poll_votes(post_id,option_id,user_id) values(p1,o3,b);raise exception 'direct cross poll vote';exception when insufficient_privilege then null;end;
 begin insert into public.post_poll_votes(post_id,option_id,user_id) values(p1,o1,b);raise exception 'direct valid poll vote bypassed RPC';exception when insufficient_privilege then null;end;
 begin perform public.vote_post_poll(p1,o3);raise exception 'RPC wrong option';exception when no_data_found then null;end;
 begin perform public.vote_post_poll(p3,private_option);raise exception 'private poll vote';exception when no_data_found then null;end;
 perform public.vote_post_poll(p1,o1);
 if (select vote_count from public.post_poll_options where id=o1)<>1 then raise exception 'first vote counter'; end if;
 perform public.vote_post_poll(p1,o1);
 if (select vote_count from public.post_poll_options where id=o1)<>1 then raise exception 'retry duplicated vote'; end if;
 perform public.vote_post_poll(p1,o2);
 if (select vote_count from public.post_poll_options where id=o1)<>0 or (select vote_count from public.post_poll_options where id=o2)<>1 then raise exception 'switch counter'; end if;
 if (select count(*) from public.post_poll_votes where user_id=b and post_id=p1)<>1 then raise exception 'duplicate vote row'; end if;
 begin delete from public.post_poll_votes where post_id=p1 and user_id=b;raise exception 'direct delete bypassed RPC';exception when insufficient_privilege then null;end;
 reset role;
 if (select count(*) from public.rate_limit_events where actor_id=b and bucket='POST_POLL_VOTE')<>2 then raise exception 'retry charged or change not counted'; end if;
 -- FK also constrains privileged import paths.
 begin insert into public.post_poll_votes(post_id,option_id,user_id) values(p2,o1,c);raise exception 'privileged cross poll mismatch';exception when foreign_key_violation then null;end;
 insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);
 set local role authenticated;
 perform public.vote_post_poll(p3,private_option);
 if (select vote_count from public.post_poll_options where id=private_option)<>1 then raise exception 'following vote failed';end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 set local role authenticated;
 begin perform public.vote_post_poll(p1,o1);raise exception 'blocked user voted';exception when no_data_found then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c)::text,true);
 insert into public.rate_limit_events(actor_id,bucket) select c,'POST_POLL_VOTE' from generate_series(1,60);
 set local role authenticated;
 begin perform public.vote_post_poll(p2,o3);raise exception 'rate cap bypassed';exception when raise_exception then if SQLERRM<>'RATE_LIMITED' then raise;end if;end;
 reset role;
 if (select vote_count from public.post_poll_options where id=o3)<>0 then raise exception 'denied vote affected counter'; end if;
 -- Repeated users remain denied without public execute privilege.
 if has_function_privilege('anon','public.vote_post_poll(uuid,uuid)','EXECUTE') then raise exception 'anonymous RPC exposed';end if;
 if not has_function_privilege('authenticated','public.vote_post_poll(uuid,uuid)','EXECUTE') then raise exception 'authenticated RPC missing';end if;
 if exists(select 1 from public.post_poll_votes v join public.post_poll_options o on o.id=v.option_id where v.post_id<>o.post_id) then raise exception 'mismatched row present';end if;
 if exists(select 1 from public.post_poll_options o where o.vote_count<>(select count(*) from public.post_poll_votes v where v.option_id=o.id)) then raise exception 'counter mismatch';end if;
end $$;
rollback;
