begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();p uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'pseud-old-a@example.invalid','{"username":"pseud_old_a"}'),(b,'pseud-old-b@example.invalid','{"username":"pseud_old_b"}');
 insert into public.pseuds(id,user_id,name,is_default) values(p,a,'Fictional unused pen name',false);
 set local role anon;
 if not exists(select 1 from public.pseuds where id=p) then raise exception 'baseline uncredited pseudonym reproduction failed';end if;
 reset role;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if not exists(select 1 from public.pseuds where id=p) then raise exception 'baseline blocked identity reproduction failed';end if;
 reset role;
end $$;
rollback;
