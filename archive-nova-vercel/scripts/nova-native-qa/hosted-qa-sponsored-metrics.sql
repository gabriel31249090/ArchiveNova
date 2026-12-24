begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid(); normal uuid:=gen_random_uuid();
 card jsonb; i int; visitor text:=repeat('a',64);net text:=repeat('b',64);other text:=repeat('c',64);
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(staff,'qa-ad-admin@example.invalid','{"username":"qa_ad_admin"}'),(normal,'qa-ad-user@example.invalid','{"username":"qa_ad_user"}');
 update public.profiles set role='ADMIN' where id=staff;
 insert into public.ad_campaigns(id,advertiser_name,title,target_url,status,placement,starts_at,ends_at,created_by) values
 (a,'Fictional QA','QA live','https://example.invalid','ACTIVE','FEED',null,null,staff),
 (b,'Fictional QA','QA paused','https://example.invalid','PAUSED','FEED',null,null,staff),
 (f,'Fictional QA','QA future','https://example.invalid','ACTIVE','FEED',now()+interval '1 day',null,staff),
 (e,'Fictional QA','QA ended','https://example.invalid','ACTIVE','FEED',null,now()-interval '1 day',staff);
 set local role anon;
 card:=public.get_active_ad('FEED');
 if card->>'id'<>a::text or card ? 'created_by' or card ? 'clicks' or card ? 'impressions' then raise exception 'public ad metadata invalid';end if;
 begin perform public.track_ad_event(a,'CLICK');raise exception 'legacy RPC reachable';exception when insufficient_privilege then null;end;
 begin perform public.nova_record_ad_metric(a,'CLICK',net,visitor);raise exception 'service RPC anon reachable';exception when insufficient_privilege then null;end;
 begin perform count(*) from public.ad_campaigns;raise exception 'raw anon campaign read';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',normal::text,true);set local role authenticated;
 if exists(select 1 from public.ad_campaigns where id=a) then raise exception 'nonadmin raw ad read';end if;
 begin perform public.nova_record_ad_metric(a,'CLICK',net,visitor);raise exception 'service RPC authenticated reachable';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',staff::text,true);set local role authenticated;
 if (select count(*) from public.ad_campaigns where id in (a,b,f,e))<>4 then raise exception 'admin campaign access regressed';end if;
 update public.ad_campaigns set title='QA updated' where id=a;
 reset role;
 set local role service_role;
 if not public.nova_record_ad_metric(a,'IMPRESSION',net,visitor) then raise exception 'valid impression rejected';end if;
 if public.nova_record_ad_metric(a,'IMPRESSION',net,visitor) then raise exception 'duplicate impression';end if;
 if not public.nova_record_ad_metric(a,'CLICK',net,visitor) then raise exception 'valid click rejected';end if;
 if public.nova_record_ad_metric(a,'CLICK',net,visitor) then raise exception 'duplicate click';end if;
 if public.nova_record_ad_metric(b,'CLICK',net,visitor) or public.nova_record_ad_metric(f,'CLICK',net,visitor) or public.nova_record_ad_metric(e,'CLICK',net,visitor) then raise exception 'invalid campaign counted';end if;
 if public.nova_record_ad_metric(a,'CLICK',net,'invalid') or public.nova_record_ad_metric(a,'INVALID',net,visitor) then raise exception 'invalid input counted';end if;
 for i in 1..30 loop
   if not public.nova_record_ad_metric(a,'IMPRESSION',other,lpad(to_hex(i),64,'0')) then raise exception 'early rate limit';end if;
 end loop;
 if public.nova_record_ad_metric(a,'IMPRESSION',other,repeat('d',64)) then raise exception 'network rate bypass';end if;
 reset role;
 if (select impressions from public.ad_campaigns where id=a)<>31 or (select clicks from public.ad_campaigns where id=a)<>1 then raise exception 'count accuracy failed';end if;
 if exists(select 1 from public.ad_campaigns where id in(b,f,e) and (clicks<>0 or impressions<>0)) then raise exception 'inactive campaign count changed';end if;
end $$;
rollback;
