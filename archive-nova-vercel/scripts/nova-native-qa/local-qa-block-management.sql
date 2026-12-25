begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();r jsonb;i uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'blk-a@example.invalid','{"username":"blk_a"}'),(b,'blk-b@example.invalid','{"username":"blk_b"}'),
 (c,'blk-c@example.invalid','{"username":"blk_c"}'),(d,'blk-d@example.invalid','{"username":"blk_d"}');
 insert into public.user_blocks(blocker_id,blocked_id) values(c,a);
 insert into public.user_subscriptions(subscriber_id,author_id) values(a,b),(b,a);
 if has_function_privilege('anon','public.nova_my_blocked_profiles(uuid,integer)','EXECUTE') or has_function_privilege('anon','public.nova_set_user_block(uuid,uuid,boolean)','EXECUTE') or has_function_privilege('service_role','public.nova_set_user_block(uuid,uuid,boolean)','EXECUTE') then raise exception 'excess grant';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.nova_my_blocked_profiles(a,0);if r->'items'<>'[]'::jsonb then raise exception 'reverse block leaked';end if;
 begin perform public.nova_my_blocked_profiles(c,0);raise exception 'foreign list';exception when insufficient_privilege then null;end;
 begin perform public.nova_set_user_block(c,b,true);raise exception 'foreign mutation';exception when insufficient_privilege then null;end;
 begin perform public.nova_set_user_block(a,a,true);raise exception 'self block';exception when invalid_parameter_value then null;end;
 begin perform public.nova_my_blocked_profiles(a,-1);raise exception 'invalid offset';exception when invalid_parameter_value then null;end;
 if not public.nova_set_user_block(a,b,true) or not public.nova_set_user_block(a,b,true) then raise exception 'idempotent block failed';end if;
 r:=public.nova_my_blocked_profiles(a,0);
 if jsonb_array_length(r->'items')<>1 or r->'items'->0->>'username'<>'blk_b' then raise exception 'own block missing';end if;
 if exists(select 1 from public.user_subscriptions where (subscriber_id=a and author_id=b) or (subscriber_id=b and author_id=a)) then raise exception 'follow not removed';end if;
 reset role;
 update public.profiles set status='SUSPENDED' where id=b;
 set local role authenticated;
 r:=public.nova_my_blocked_profiles(a,0);
 if r->'items'->0->'username'<>'null'::jsonb or r->'items'->0->'display_name'<>'null'::jsonb or r->'items'->0->>'id'<>b::text then raise exception 'inactive target details exposed';end if;
 if public.nova_set_user_block(a,b,false) or public.nova_set_user_block(a,b,false) then raise exception 'idempotent unblock failed';end if;
 r:=public.nova_my_blocked_profiles(a,0);if r->'items'<>'[]'::jsonb then raise exception 'unblock not removed';end if;
 reset role;
 if not exists(select 1 from public.user_blocks where blocker_id=c and blocked_id=a) then raise exception 'reverse block removed';end if;
 -- Bounded own list pagination without data from other accounts.
 for j in 1..51 loop
  i:=gen_random_uuid();insert into auth.users(id,email,raw_user_meta_data) values(i,'blk-page-'||j||'@example.invalid',jsonb_build_object('username','blk_page_'||j));
  insert into public.user_blocks(blocker_id,blocked_id) values(a,i);
 end loop;
 set local role authenticated;
 r:=public.nova_my_blocked_profiles(a,0);if jsonb_array_length(r->'items')<>50 or r->>'has_more'<>'true' then raise exception 'first page invalid';end if;
 r:=public.nova_my_blocked_profiles(a,50);if jsonb_array_length(r->'items')<>1 or r->>'has_more'<>'false' then raise exception 'second page invalid';end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);set local role authenticated;
 begin perform public.nova_my_blocked_profiles(a,0);raise exception 'missing actor list';exception when insufficient_privilege then null;end;
 reset role;
end $$;
rollback;
