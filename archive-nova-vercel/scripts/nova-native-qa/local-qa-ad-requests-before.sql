begin;
do $$
declare a uuid:=gen_random_uuid(); req uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-ad-old@example.invalid','{"username":"qa_ad_old"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 insert into public.ad_requests(id,requester_id,advertiser_name,contact_email,title,target_url,status,message)
 values(req,a,'QA project','qa@example.invalid','QA request','javascript:qa','APPROVED',repeat('x',3001));
 reset role;
 if not exists(select 1 from public.ad_requests where id=req and status='APPROVED' and length(message)=3001) then raise exception 'legacy untrusted state not reproduced';end if;
end $$;
rollback;
