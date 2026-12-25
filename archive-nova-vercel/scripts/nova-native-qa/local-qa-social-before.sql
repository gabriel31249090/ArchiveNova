begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-legacy-social-a@example.invalid','{"username":"qa_legacy_social_a"}'),
 (b,'qa-legacy-social-b@example.invalid','{"username":"qa_legacy_social_b"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 perform public.toggle_user_block(b);
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);
 insert into public.notifications(user_id,type,actor_user_id) values(b,'NEW_FOLLOWER',a);
 reset role;
 if not exists(select 1 from public.user_subscriptions where subscriber_id=b and author_id=a) then raise exception 'legacy bypass not reproduced';end if;
 if not exists(select 1 from public.notifications where user_id=b and actor_user_id=a) then raise exception 'legacy spoof not reproduced';end if;
end $$;
rollback;
