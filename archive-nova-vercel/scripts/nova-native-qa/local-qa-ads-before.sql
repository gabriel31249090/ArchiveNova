begin;
do $$
declare a uuid:=gen_random_uuid(); card jsonb;
begin
 insert into public.ad_campaigns(id,advertiser_name,title,target_url,status,starts_at)
 values(a,'QA fictional','QA future','https://example.invalid','ACTIVE',clock_timestamp()+interval '1 day');
 set local role anon;
 perform public.track_ad_event(a,'IMPRESSION');
 perform public.track_ad_event(a,'IMPRESSION');
 perform public.track_ad_event(a,'CLICK');
 reset role;
 if not exists(select 1 from public.ad_campaigns where id=a and impressions=2 and clicks=1) then raise exception 'legacy unrestricted future metric not reproduced';end if;
 update public.ad_campaigns set starts_at=null where id=a;
 set local role anon;
 card:=public.get_active_ad('FEED');
 if card->>'id'<>a::text or not (card ? 'created_by') then raise exception 'legacy full row not reproduced';end if;
 reset role;
end $$;
rollback;
