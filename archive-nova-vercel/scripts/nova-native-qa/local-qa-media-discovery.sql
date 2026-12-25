-- Synthetic cleanup inventory, no Storage metadata changes.
begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();
 w uuid:=gen_random_uuid();v uuid:=gen_random_uuid();u uuid:=gen_random_uuid();x uuid:=gen_random_uuid();
 a1 uuid:=gen_random_uuid();a2 uuid:=gen_random_uuid();a3 uuid:=gen_random_uuid();
 b1 uuid:=gen_random_uuid();b2 uuid:=gen_random_uuid();c1 uuid:=gen_random_uuid();d1 uuid:=gen_random_uuid();
 wa uuid:=gen_random_uuid();wb uuid:=gen_random_uuid();wc uuid:=gen_random_uuid();wd uuid:=gen_random_uuid();
 n int; rows jsonb;
begin
 if has_function_privilege('anon','public.nova_media_cleanup_owners(integer)','EXECUTE') or has_function_privilege('authenticated','public.nova_media_cleanup_owners(integer)','EXECUTE') then raise exception 'owner inventory public';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
  (a,'discover-a@example.invalid','{"username":"disc_a"}'),(b,'discover-b@example.invalid','{"username":"disc_b"}'),
  (c,'discover-c@example.invalid','{"username":"disc_c"}'),(d,'discover-d@example.invalid','{"username":"disc_d"}');
 insert into public.works(id,creator_id,title,rating,status,visibility) values
  (w,a,'A','GENERAL','DRAFT','PRIVATE'),(v,b,'B','GENERAL','DRAFT','PRIVATE'),(u,c,'C','GENERAL','DRAFT','PRIVATE'),(x,d,'D','GENERAL','DRAFT','PRIVATE');
 set local role service_role;
 perform public.nova_stage_profile_media(a,'avatar',a1,false);
 perform public.nova_stage_profile_media(a,'banner',a2,false);
 perform public.nova_stage_profile_media(a,'banner',a3,false);
 perform public.nova_stage_profile_media(b,'avatar',b1,false);
 perform public.nova_stage_profile_media(b,'banner',b2,false);
 perform public.nova_stage_profile_media(c,'avatar',c1,false);
 perform public.nova_stage_profile_media(d,'avatar',d1,false);
 perform public.nova_stage_work_cover(a,w,'front',wa);
 perform public.nova_stage_work_cover(b,v,'front',wb);
 perform public.nova_stage_work_cover(c,u,'front',wc);
 perform public.nova_stage_work_cover(d,x,'front',wd);
 if exists(select 1 from public.nova_media_cleanup_owners(2)) then raise exception 'fresh stages exposed';end if;
 reset role;
 -- Expired stages of deleted owners survive via the private non-FK ledger.
 delete from public.works where id=v;
 delete from auth.users where id=b;
 update nova_profile_media.asset_history set staged_until=clock_timestamp()-interval '3 hours' where asset_id in (a1,a2,a3);
 update nova_profile_media.asset_history set staged_until=clock_timestamp()-interval '2 hours' where asset_id in (b1,b2);
 update nova_profile_media.asset_history set staged_until=clock_timestamp()-interval '1 hour' where asset_id=c1;
 update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '3 hours' where asset_id=wa;
 update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '2 hours' where asset_id=wb;
 update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '1 hour' where asset_id=wc;
 set local role service_role;
 select jsonb_agg(to_jsonb(z)) into rows from public.nova_media_cleanup_owners(999) z;
 if jsonb_array_length(rows)<>4 or not rows @> jsonb_build_array(jsonb_build_object('media_kind','profile','owner_id',a),jsonb_build_object('media_kind','profile','owner_id',b),jsonb_build_object('media_kind','cover','owner_id',a),jsonb_build_object('media_kind','cover','owner_id',b)) then raise exception 'bounded oldest including deleted owner failed: %',rows;end if;
 if exists(select 1 from public.nova_media_cleanup_owners(2) r where r.owner_id=d) then raise exception 'fresh owner candidate';end if;
 if (select count(*) from public.nova_media_cleanup_owners(0))<>2 then raise exception 'lower bound incorrect';end if;
 if (select count(*) from public.nova_media_cleanup_owners(null))<>4 then raise exception 'null max incorrect';end if;
 if (select count(*) from public.nova_claim_retired_profile_media(a))<>2 then raise exception 'profile claim budget';end if;
 if exists(select 1 from public.nova_media_cleanup_owners(2) r where r.media_kind='profile' and r.owner_id=a) then raise exception 'full active budget discovered';end if;
 if not exists(select 1 from public.nova_media_cleanup_owners(2) r where r.media_kind='profile' and r.owner_id=c) then raise exception 'next owner starved';end if;
 if (select count(*) from public.nova_claim_retired_work_cover(a))<>1 then raise exception 'cover claim failed';end if;
 if exists(select 1 from public.nova_media_cleanup_owners(2) r where r.media_kind='cover' and r.owner_id=a) then raise exception 'active cover rediscovered';end if;
 if not exists(select 1 from public.nova_media_cleanup_owners(2) r where r.media_kind='cover' and r.owner_id=c) then raise exception 'next cover owner starved';end if;
 if (select count(*) from public.nova_claim_retired_profile_media(b))<>2 then raise exception 'deleted profile unavailable';end if;
 if (select count(*) from public.nova_claim_retired_work_cover(b))<>1 then raise exception 'deleted cover owner unavailable';end if;
 reset role;
 -- A failed older lease moves behind never-attempted pending work.
 update nova_work_cover_private.asset_history set lease_until=clock_timestamp()-interval '1 second' where asset_id=wa;
 set local role service_role;
 if not exists(select 1 from public.nova_media_cleanup_owners(1) r where r.media_kind='cover' and r.owner_id=c) then raise exception 'failed lease starved fresh owner';end if;
 reset role;
 raise notice 'Media discovery: 15 privilege, freshness, cap, cascade and fairness checks passed';
end $$;
rollback;
