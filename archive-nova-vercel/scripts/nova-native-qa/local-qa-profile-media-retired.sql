-- Embedded PostgreSQL QA only: storage.objects is a synthetic metadata
-- fixture, not Supabase Storage. Renaming mock keys simulates the result of
-- API deletion without any real object or remote Storage write.
begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();s uuid:=gen_random_uuid();t uuid:=gen_random_uuid();b_asset uuid:=gen_random_uuid();unknown_asset uuid:=gen_random_uuid();
 p text;an text;p2 text;bp text;unknown_key text;first_lease uuid;retry_lease uuid;claim record;checks integer:=0;
begin
 if exists(select 1 from auth.users) or exists(select 1 from nova_profile_media.asset_history) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
  (a,'qa-retired-a@example.invalid','{"username":"qa_retired_a"}'),
  (b,'qa-retired-b@example.invalid','{"username":"qa_retired_b"}');
 p:=a||'/avatar/'||s||'/poster.webp';an:=a||'/avatar/'||s||'/animation.webp';
 p2:=a||'/avatar/'||t||'/poster.webp';bp:=b||'/banner/'||b_asset||'/poster.webp';
 unknown_key:=a||'/banner/'||unknown_asset||'/poster.webp';
 insert into storage.objects(bucket_id,name) values
  ('nova-profile-media-private',p),('nova-profile-media-private',an),
  ('nova-profile-media-private',p2),('nova-profile-media-private',bp),
  ('nova-profile-media-private',unknown_key);
 set local role service_role;
 perform public.nova_bind_profile_media(a,'avatar',s,200,200,4,1000);
 perform public.nova_bind_profile_media(a,'avatar',s,200,200,4,1000);
 perform public.nova_bind_profile_media(b,'banner',b_asset,200,200,1,0);
 if exists(select 1 from public.nova_claim_retired_profile_media(a)) then raise exception 'active/unknown claimed';end if;checks:=checks+1;
 begin perform public.nova_bind_profile_media(a,'avatar',s,201,200,4,1000);raise exception 'same asset mutated';exception when insufficient_privilege then if sqlerrm<>'PROFILE_MEDIA_ASSET_REUSE' then raise;end if;end;checks:=checks+1;
 begin perform public.nova_bind_profile_media(a,'avatar',t,200,200,1,0);raise exception 'fixture_rollback';
 exception when raise_exception then if sqlerrm<>'fixture_rollback' then raise;end if;end;
 reset role;
 if not exists(select 1 from public.profile_media_assets where asset_id=s) or exists(select 1 from nova_profile_media.asset_history where asset_id=t)
  or not exists(select 1 from nova_profile_media.asset_history where asset_id=s and retired_at is null) then raise exception 'failed transaction left tombstone';end if;checks:=checks+1;
 set local role service_role;perform public.nova_bind_profile_media(a,'avatar',t,200,200,1,0);
 reset role;
 if not exists(select 1 from nova_profile_media.asset_history where asset_id=s and retired_at is not null and completed_at is null)
  or not exists(select 1 from nova_profile_media.asset_history where asset_id=t and retired_at is null) then raise exception 'replacement ledger wrong';end if;checks:=checks+1;
 if exists(select 1 from nova_profile_media.asset_history where asset_id=unknown_asset) then raise exception 'unknown enrolled';end if;checks:=checks+1;
 set local role service_role;
 select * into claim from public.nova_claim_retired_profile_media(a);
 if not found or claim.asset_id<>s or claim.kind<>'avatar' or claim.poster_path<>p or claim.animation_path<>an then raise exception 'claim keys wrong';end if;checks:=checks+1;
 first_lease:=claim.lease_id;
 if exists(select 1 from public.nova_claim_retired_profile_media(a)) then raise exception 'duplicate lease';end if;checks:=checks+1;
 if exists(select 1 from public.nova_claim_retired_profile_media(b)) then raise exception 'active foreign asset claimed';end if;checks:=checks+1;
 if public.nova_ack_retired_profile_media(a,s,first_lease) then raise exception 'ack while both keys exist';end if;checks:=checks+1;
 if public.nova_ack_retired_profile_media(b,s,first_lease) or public.nova_ack_retired_profile_media(a,s,gen_random_uuid()) then raise exception 'forged ack accepted';end if;checks:=checks+1;
 begin perform count(*) from nova_profile_media.asset_history;raise exception 'service table access granted';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;set local role anon;
 begin perform public.nova_claim_retired_profile_media(a);raise exception 'anon claim allowed';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_ack_retired_profile_media(a,s,first_lease);raise exception 'anon ack allowed';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;set local role authenticated;
 begin perform public.nova_claim_retired_profile_media(a);raise exception 'browser claim allowed';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_ack_retired_profile_media(a,s,first_lease);raise exception 'browser ack allowed';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform count(*) from nova_profile_media.asset_history;raise exception 'browser history leak';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;
 -- Synthetic fixture only: simulate Storage removing just the poster.
 update storage.objects set name='fixture-removed/'||gen_random_uuid() where bucket_id='nova-profile-media-private' and name=p;
 set local role service_role;
 if public.nova_ack_retired_profile_media(a,s,first_lease) then raise exception 'ack with remaining animation';end if;checks:=checks+1;
 reset role;
 update nova_profile_media.asset_history set lease_until=clock_timestamp()-interval '1 second' where asset_id=s;
 set local role service_role;
 if public.nova_ack_retired_profile_media(a,s,first_lease) then raise exception 'expired lease acknowledged';end if;checks:=checks+1;
 select lease_id into retry_lease from public.nova_claim_retired_profile_media(a);
 if retry_lease is null or retry_lease=first_lease then raise exception 'retry lease not rotated';end if;checks:=checks+1;
 reset role;
 update storage.objects set name='fixture-removed/'||gen_random_uuid() where bucket_id='nova-profile-media-private' and name=an;
 set local role service_role;
 if public.nova_ack_retired_profile_media(a,s,first_lease) then raise exception 'stale lease acknowledged';end if;checks:=checks+1;
 if not public.nova_ack_retired_profile_media(a,s,retry_lease) then raise exception 'correct ack refused';end if;checks:=checks+1;
 if public.nova_ack_retired_profile_media(a,s,retry_lease) or exists(select 1 from public.nova_claim_retired_profile_media(a)) then raise exception 'completed tombstone reclaimed';end if;checks:=checks+1;
 reset role;
 if not exists(select 1 from nova_profile_media.asset_history where asset_id=s and completed_at is not null and attempts=2
  and owner_id is null and kind is null and poster_path is null and animation_path is null and lease_id is null) then raise exception 'tombstone not scrubbed';end if;checks:=checks+1;
 -- Even if keys later appear again, the old UUID cannot be rebound.
 insert into storage.objects(bucket_id,name) values('nova-profile-media-private',p),('nova-profile-media-private',an);
 set local role service_role;
 begin perform public.nova_bind_profile_media(a,'avatar',s,200,200,4,1000);raise exception 'completed asset rebound';exception when insufficient_privilege then if sqlerrm<>'PROFILE_MEDIA_ASSET_REUSE' then raise;end if;end;checks:=checks+1;
 reset role;
 if not exists(select 1 from public.profile_media_assets where asset_id=t)
   or not exists(select 1 from nova_profile_media.asset_history where asset_id=t and retired_at is null) then raise exception 'failed rebind damaged current asset';end if;checks:=checks+1;
 if not exists(select 1 from storage.objects where name=p2) or not exists(select 1 from storage.objects where name=bp)
   or not exists(select 1 from storage.objects where name=unknown_key) then raise exception 'live/unknown key missing';end if;checks:=checks+1;
 set local role service_role;perform public.nova_unbind_profile_media(a,'avatar');
 select * into claim from public.nova_claim_retired_profile_media(a);
 if not found or claim.asset_id<>t or claim.poster_path<>p2 or claim.animation_path is not null then raise exception 'unbind tombstone wrong';end if;checks:=checks+1;
 reset role;
 -- Account cascade retires the last bound asset. The history has no profile
 -- FK, so a service worker can retry by owner after the profile has gone.
 delete from auth.users where id=b;
 if exists(select 1 from public.profile_media_assets where owner_id=b) or not exists(select 1 from nova_profile_media.asset_history where asset_id=b_asset and owner_id=b and retired_at is not null) then raise exception 'account cascade lost tombstone';end if;checks:=checks+1;
 set local role service_role;
 select * into claim from public.nova_claim_retired_profile_media(b);
 if not found or claim.asset_id<>b_asset or claim.poster_path<>bp or claim.animation_path is not null then raise exception 'cascade claim wrong';end if;checks:=checks+1;
 reset role;
 if has_table_privilege('service_role','nova_profile_media.asset_history','SELECT') or has_function_privilege('anon','public.nova_claim_retired_profile_media(uuid)','EXECUTE') or has_function_privilege('authenticated','public.nova_ack_retired_profile_media(uuid,uuid,uuid)','EXECUTE') then raise exception 'excess cleanup privileges';end if;checks:=checks+1;
 raise notice 'Retired media transactional checks: %',checks;
end $$;
rollback;
