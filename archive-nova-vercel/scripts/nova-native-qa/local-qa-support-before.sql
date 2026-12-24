begin;
do $$
declare a uuid:=gen_random_uuid(); tid bigint;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-support-before@example.invalid','{"username":"qa_support_before"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 tid:=public.create_support_ticket('BUG','Mesmo assunto','First distinct fictional report');
 begin
   perform public.create_support_ticket('BUG','Mesmo assunto','Second distinct report');
   raise exception 'expected legacy false duplicate rejection';
 exception when raise_exception then if SQLERRM<>'DUPLICATE_SPAM' then raise;end if;end;
 reset role;
end $$;
rollback;
