begin;
do $$
declare owner uuid:=gen_random_uuid();viewer uuid:=gen_random_uuid();another uuid:=gen_random_uuid();staff uuid:=gen_random_uuid();asset uuid:=gen_random_uuid();replacement uuid:=gen_random_uuid();banner uuid:=gen_random_uuid();r uuid;newreport uuid;locktime timestamptz;payload jsonb;extra uuid;i int;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (owner,'qa-report-owner@example.invalid','{"username":"qa_report_owner"}'),
 (viewer,'qa-report-viewer@example.invalid','{"username":"qa_report_viewer"}'),
 (another,'qa-report-another@example.invalid','{"username":"qa_report_another"}'),
 (staff,'qa-report-staff@example.invalid','{"username":"qa_report_staff"}');
 update public.profiles set role='MODERATOR' where id=staff;
 insert into storage.objects(bucket_id,name) values
 ('nova-profile-media-private',owner||'/avatar/'||asset||'/poster.webp'),
 ('nova-profile-media-private',owner||'/avatar/'||replacement||'/poster.webp'),
 ('nova-profile-media-private',owner||'/banner/'||banner||'/poster.webp');
 set local role service_role;
 perform public.nova_bind_profile_media(owner,'avatar',asset,220,220,1,0);
 perform public.nova_bind_profile_media(owner,'banner',banner,220,220,1,0);
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'anonymous report accepted';exception when insufficient_privilege then null;end;
 begin perform public.nova_profile_media_review_queue(40);raise exception 'anonymous queue exposed';exception when insufficient_privilege then null;end;
 reset role;perform set_config('request.jwt.claim.sub',owner::text,true);set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'self report allowed';exception when invalid_parameter_value then null;end;
 reset role;perform set_config('request.jwt.claim.sub',viewer::text,true);set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'video',asset,'SPAM','');raise exception 'bad kind accepted';exception when invalid_parameter_value then null;end;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'BOGUS','');raise exception 'bad reason accepted';exception when invalid_parameter_value then null;end;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM',repeat('x',501));raise exception 'oversized details accepted';exception when invalid_parameter_value then null;end;
 begin perform public.nova_report_profile_media(owner,'banner',asset,'SPAM','wrong kind');raise exception 'wrong version accepted';exception when insufficient_privilege then null;end;
 begin perform public.nova_report_profile_media(another,'avatar',asset,'SPAM','foreign asset');raise exception 'wrong owner accepted';exception when insufficient_privilege then null;end;
 begin perform public.nova_profile_media_review_queue(40);raise exception 'user accessed queue';exception when insufficient_privilege then null;end;
 begin perform public.nova_review_profile_media_report(gen_random_uuid(),'HIDE');raise exception 'user reviewed report';exception when insufficient_privilege then null;end;
 begin perform public.nova_restore_profile_media_lock(owner,'avatar',now());raise exception 'user restored lock';exception when insufficient_privilege then null;end;
 begin perform count(*) from nova_profile_media.reports;raise exception 'private report table exposed';exception when insufficient_privilege then null;end;
 reset role;insert into public.user_blocks(blocker_id,blocked_id) values(owner,viewer);set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'blocked report accepted';exception when insufficient_privilege then null;end;
 reset role;delete from public.user_blocks where blocker_id=owner and blocked_id=viewer;
 insert into public.user_blocks(blocker_id,blocked_id) values(viewer,owner);set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'reverse blocked report accepted';exception when insufficient_privilege then null;end;
 reset role;delete from public.user_blocks where blocker_id=viewer and blocked_id=owner;
 update public.profiles set status='SUSPENDED' where id=viewer;set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'inactive reporter accepted';exception when insufficient_privilege then null;end;
 reset role;perform set_config('request.jwt.claim.sub','',true);update public.profiles set status='ACTIVE' where id=viewer;perform set_config('request.jwt.claim.sub',viewer::text,true);set local role authenticated;
 if public.nova_report_profile_media(owner,'avatar',asset,'SPAM','synthetic safe report')<>'reported' then raise exception 'first report rejected';end if;
 if public.nova_report_profile_media(owner,'avatar',asset,'OTHER','dupe')<>'already_reported' then raise exception 'duplicate not deduplicated';end if;
 reset role;select id into r from nova_profile_media.reports where reporter_id=viewer and asset_id=asset;
 if (select count(*) from nova_profile_media.reports where asset_id=asset)<>1 then raise exception 'duplicate stored';end if;
 if (select count(*) from public.rate_limit_events where actor_id=viewer and bucket='PROFILE_MEDIA_REPORT')<>1 then raise exception 'duplicate charged rate';end if;
 perform set_config('request.jwt.claim.sub',staff::text,true);set local role authenticated;
 payload:=public.nova_profile_media_review_queue(40);
 if jsonb_array_length(payload->'reports')<>1 or payload->'reports'->0->>'id'<>r::text or payload->'reports'->0?'reporter_id' or (payload->'reports'->0->>'is_current')::boolean is not true then raise exception 'queue scope incorrect';end if;
 if public.nova_review_profile_media_report(r,'REVIEWING')<>'REVIEWING' then raise exception 'review claim not set';end if;
 reset role;set local role service_role;perform public.nova_bind_profile_media(owner,'avatar',replacement,220,220,1,0);
 reset role;set local role authenticated;
 payload:=public.nova_profile_media_review_queue(40);
 if (payload->'reports'->0->>'is_current')::boolean is not false then raise exception 'obsolete report marked current';end if;
 begin perform public.nova_review_profile_media_report(r,'HIDE');raise exception 'stale report hid replacement';exception when raise_exception then if SQLERRM<>'REPORT_STALE_ASSET' then raise;end if;end;
 if public.nova_review_profile_media_report(r,'DISMISSED')<>'DISMISSED' then raise exception 'dismiss rejected';end if;
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if not exists(select 1 from public.profile_media_assets where owner_id=owner and asset_id=replacement) then raise exception 'current media hidden by obsolete report';end if;
 reset role;perform set_config('request.jwt.claim.sub',viewer::text,true);set local role authenticated;
 begin perform public.nova_report_profile_media(owner,'avatar',asset,'SPAM','');raise exception 'stale report accepted after replacement';exception when insufficient_privilege then null;end;
 if public.nova_report_profile_media(owner,'avatar',replacement,'HATE','synthetic replacement report')<>'reported' then raise exception 'new version report rejected';end if;
 reset role;perform set_config('request.jwt.claim.sub',another::text,true);set local role authenticated;
 if public.nova_report_profile_media(owner,'avatar',replacement,'HATE','another safe report')<>'reported' then raise exception 'second reporter rejected';end if;
 reset role;select id into newreport from nova_profile_media.reports where reporter_id=viewer and asset_id=replacement;
 perform set_config('request.jwt.claim.sub',staff::text,true);set local role authenticated;
 if jsonb_array_length(public.nova_profile_media_review_queue(1)->'reports')<>1 then raise exception 'queue limit ignored';end if;
 if public.nova_review_profile_media_report(newreport,'HIDE')<>'HIDE' then raise exception 'staff hide failed';end if;
 payload:=public.nova_profile_media_review_queue(40);
 if jsonb_array_length(payload->'reports')<>0 or jsonb_array_length(payload->'locks')<>1 then raise exception 'hide did not close all matching reports';end if;
 locktime:=(payload->'locks'->0->>'updated_at')::timestamptz;
 begin perform public.nova_restore_profile_media_lock(owner,'avatar',locktime-interval '1 second');raise exception 'stale restore allowed';exception when raise_exception then if SQLERRM<>'MEDIA_LOCK_CHANGED' then raise;end if;end;
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if exists(select 1 from public.profile_media_assets where owner_id=owner and kind='avatar') or not exists(select 1 from public.profile_media_assets where owner_id=owner and kind='banner') then raise exception 'per-kind lock scope wrong';end if;
 reset role;set local role service_role;
 begin perform public.nova_bind_profile_media(owner,'avatar',asset,220,220,1,0);raise exception 'moderation reupload allowed';exception when insufficient_privilege then null;end;
 reset role;perform set_config('request.jwt.claim.sub',staff::text,true);set local role authenticated;
 perform public.nova_restore_profile_media_lock(owner,'avatar',locktime);
 if jsonb_array_length(public.nova_profile_media_review_queue(40)->'locks')<>0 then raise exception 'lock not restored';end if;
 reset role;set local role anon;
 if not exists(select 1 from public.profile_media_assets where owner_id=owner and asset_id=replacement) then raise exception 'restored media unavailable';end if;
 reset role;perform set_config('request.jwt.claim.sub',staff::text,true);update public.profiles set status='SUSPENDED' where id=staff;set local role authenticated;
 begin perform public.nova_profile_media_review_queue(40);raise exception 'suspended staff queue allowed';exception when insufficient_privilege then null;end;
 reset role;
 -- Rate enforcement against different current asset versions, duplicate
 -- submissions were already verified not to consume extra quota.
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 for i in 1..4 loop
  extra:=gen_random_uuid();
  insert into storage.objects(bucket_id,name) values('nova-profile-media-private',owner||'/avatar/'||extra||'/poster.webp');
  set local role service_role;perform public.nova_bind_profile_media(owner,'avatar',extra,220,220,1,0);
  reset role;set local role authenticated;
  if i<=3 then
   if public.nova_report_profile_media(owner,'avatar',extra,'SPAM','rate fixture')<>'reported' then raise exception 'allowed report blocked';end if;
  else
   begin perform public.nova_report_profile_media(owner,'avatar',extra,'SPAM','rate fixture');raise exception 'sixth report accepted';exception when raise_exception then if SQLERRM<>'RATE_LIMITED' then raise;end if;end;
  end if;
  reset role;
 end loop;
 if (select count(*) from public.rate_limit_events where actor_id=viewer and bucket='PROFILE_MEDIA_REPORT')<>5 then raise exception 'rate count wrong';end if;
 if (select count(*) from public.audit_log where actor_user_id=staff and action in('PROFILE_MEDIA_REPORT_REVIEWING','PROFILE_MEDIA_REPORT_DISMISSED','PROFILE_MEDIA_REPORT_HIDE','PROFILE_MEDIA_HIDE','PROFILE_MEDIA_RESTORE'))<>5 then raise exception 'decisions missing from audit';end if;
 if exists(select 1 from public.audit_log where actor_user_id=staff and metadata::text like '%synthetic replacement report%') then raise exception 'private report details leaked to audit';end if;
 if has_function_privilege('anon','public.nova_report_profile_media(uuid,text,uuid,text,text)','EXECUTE') or has_table_privilege('authenticated','nova_profile_media.reports','SELECT') or has_function_privilege('anon','public.nova_review_profile_media_report(uuid,text)','EXECUTE') then raise exception 'excess media report grants';end if;
end $$;
rollback;
