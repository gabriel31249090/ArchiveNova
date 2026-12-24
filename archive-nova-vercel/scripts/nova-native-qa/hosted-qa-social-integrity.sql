begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); note uuid; i int;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-social-a@example.invalid','{"username":"qa_social_a"}'),
 (b,'qa-social-b@example.invalid','{"username":"qa_social_b"}'),
 (c,'qa-social-c@example.invalid','{"username":"qa_social_c"}');
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 if not public.toggle_user_subscription(a) then raise exception 'follow failed';end if;
 if public.toggle_user_subscription(a) then raise exception 'unfollow failed';end if;
 if not public.toggle_user_subscription(a) then raise exception 'refollow failed';end if;
 begin insert into public.notifications(user_id,type,actor_user_id) values(b,'NEW_FOLLOWER',c);raise exception 'fake notice';exception when insufficient_privilege then null;end;
 begin insert into public.user_blocks(blocker_id,blocked_id) values(b,c);raise exception 'direct block';exception when insufficient_privilege then null;end;
 begin insert into public.user_subscriptions(subscriber_id,author_id) values(b,c);raise exception 'direct follow';exception when insufficient_privilege then null;end;
 reset role;
 if (select count(*) from public.notifications where user_id=a and actor_user_id=b and type='NEW_FOLLOWER')<>1 then raise exception 'duplicate notice';end if;
 select id into note from public.notifications where user_id=a and actor_user_id=b and type='NEW_FOLLOWER';
 set local role authenticated;
 perform public.mark_notification_read(note);
 reset role;
 if (select read_at from public.notifications where id=note) is not null then raise exception 'other mark read';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 perform public.mark_notification_read(note);
 if not public.toggle_user_subscription(b) then raise exception 'reciprocal follow failed';end if;
 if not public.toggle_user_block(b) then raise exception 'block failed';end if;
 begin update public.notifications set actor_user_id=c where id=note;raise exception 'notice update';exception when insufficient_privilege then null;end;
 begin delete from public.notifications where id=note;raise exception 'notice delete';exception when insufficient_privilege then null;end;
 begin perform public.toggle_user_subscription(b);raise exception 'blocked own direction';exception when insufficient_privilege then null;end;
 reset role;
 if (select read_at from public.notifications where id=note) is null then raise exception 'mark read failed';end if;
 if exists(select 1 from public.user_subscriptions where (subscriber_id=a and author_id=b) or (subscriber_id=b and author_id=a)) then raise exception 'block did not clear follows';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 begin perform public.toggle_user_subscription(a);raise exception 'blocked reverse direction';exception when insufficient_privilege then null;end;
 begin insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);raise exception 'blocked direct follow';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.notifications where id=note) then raise exception 'other notice visible';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 if public.toggle_user_block(b) then raise exception 'unblock failed';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 if not public.toggle_user_subscription(a) then raise exception 'follow after unblock failed';end if;
 if not public.toggle_user_subscription(c) then raise exception 'follow c failed';end if;
 for i in 1..26 loop
   if public.toggle_user_subscription(c) then raise exception 'remove c failed';end if;
   if not public.toggle_user_subscription(c) then raise exception 'restore c failed';end if;
 end loop;
 if public.toggle_user_subscription(c) then raise exception 'remove c beyond quota failed';end if;
 begin perform public.toggle_user_subscription(c);raise exception 'follow quota bypass';exception when raise_exception then if SQLERRM<>'RATE_LIMITED' then raise;end if;end;
 reset role;
 update public.profiles set status='SUSPENDED' where id=b;
 set local role authenticated;
 begin perform public.toggle_user_subscription(c);raise exception 'suspended follower';exception when insufficient_privilege then null;end;
 reset role;
 if (select count(*) from public.notifications where user_id=c and actor_user_id=b and type='NEW_FOLLOWER')<>1 then raise exception 'spam notices';end if;
 if (select count(*) from public.rate_limit_events where actor_id=b and bucket='USER_FOLLOW')<>30 then raise exception 'quota count';end if;
end $$;
rollback;
