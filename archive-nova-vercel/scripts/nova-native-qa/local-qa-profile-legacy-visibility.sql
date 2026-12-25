-- Embedded PostgreSQL tests only; no hosted auth/users/storage. All
-- synthetic data rolled back. Browser roles are exercised, not bypassed.
begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();m uuid:=gen_random_uuid();c uuid:=gen_random_uuid();draft uuid:=gen_random_uuid();work uuid:=gen_random_uuid();f uuid:=gen_random_uuid();asset uuid:=gen_random_uuid();
 avatar text:='https://example.invalid/legacy-avatar';banner text:='https://example.invalid/legacy-banner';payload jsonb;checks integer:=0;role_name text;column_name text;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
  (a,'qa-legacy-a@example.invalid','{"username":"qa_legacy_author"}'),
  (b,'qa-legacy-b@example.invalid','{"username":"qa_legacy_reader"}'),
  (m,'qa-legacy-m@example.invalid','{"username":"qa_legacy_admin"}'),
  (c,'qa-legacy-c@example.invalid','{"username":"qa_legacy_other"}');
 update public.profiles set role='ADMIN' where id=m;
 insert into public.works(id,creator_id,title,rating,visibility,status,published_at) values
  (draft,a,'QA private draft selection','GENERAL','PRIVATE','DRAFT',null),
  (work,a,'QA published profile work','GENERAL','PUBLIC','ONGOING',now());
 insert into public.chapters(work_id,chapter_number,title,content,status,published_at) values(work,1,'QA chapter','Synthetic prose','PUBLISHED',now());
 insert into public.fandoms(id,name,slug) values(f,'QA Legacy Fandom','qa-legacy-fandom');
 insert into public.work_fandoms(work_id,fandom_id) values(work,f);
 update public.profiles set display_name='QA Legacy Author',bio='QA public bio',avatar_url=avatar,banner_url=banner,featured_work_id=draft where id=a;
 -- Table-level privilege must not survive; no inherited SELECT on any of
 -- the protected columns for either browser role. Explicit safe columns
 -- remain available for identity, header, SEO and card joins.
 foreach role_name in array array['anon','authenticated'] loop
  if has_table_privilege(role_name,'public.profiles','SELECT') then raise exception 'table privilege survived: %',role_name;end if;checks:=checks+1;
  foreach column_name in array array['avatar_url','banner_url','featured_work_id'] loop
   if has_column_privilege(role_name,'public.profiles',column_name,'SELECT') then raise exception 'sensitive grant survived: % %',role_name,column_name;end if;checks:=checks+1;
  end loop;
  foreach column_name in array array['id','username','display_name','bio','role','status','created_at','updated_at','website_url','location','favorite_fandoms'] loop
   if not has_column_privilege(role_name,'public.profiles',column_name,'SELECT') then raise exception 'public column lost: % %',role_name,column_name;end if;checks:=checks+1;
  end loop;
 end loop;
 if has_function_privilege('anon','public.nova_get_my_profile_settings()','EXECUTE') or not has_function_privilege('authenticated','public.nova_get_my_profile_settings()','EXECUTE') then raise exception 'owner-only grants wrong';end if;checks:=checks+1;
 if has_function_privilege('anon','nova_profile_media.legacy_media_url(uuid,text)','EXECUTE') or has_function_privilege('authenticated','nova_profile_media.legacy_media_url(uuid,text)','EXECUTE') then raise exception 'raw helper exposed';end if;checks:=checks+1;

 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 begin perform * from public.profiles where id=a;raise exception 'anon wildcard read';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform id from public.profiles where avatar_url is not null;raise exception 'anon filter leaked protected column';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_get_my_profile_settings();raise exception 'anon settings accepted';exception when insufficient_privilege then null;end;checks:=checks+1;
 if not exists(select 1 from public.profiles where username='qa_legacy_author' and status='ACTIVE') or not exists(select 1 from public.public_work_cards where id=work and author_username='qa_legacy_author') then raise exception 'anonymous identity/SEO work cards broken';end if;checks:=checks+1;
 payload:=public.get_public_profile('qa_legacy_author');
 if payload->'profile'->>'avatar_url' is distinct from avatar or payload->'profile'->>'banner_url' is distinct from banner
  or payload->'profile'->>'featured_work_id' is not null or payload->'featured_work' is distinct from 'null'::jsonb then raise exception 'legacy/no normalized public fallback or private draft isolation wrong';end if;checks:=checks+1;
 if not exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_legacy_author',10)->'authors') x where x->>'id'=a::text and x->>'avatar_url'=avatar) then raise exception 'public discovery fallback missing';end if;checks:=checks+1;
 if not exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-fandom','FANDOM')->'authors') x where x->>'id'=a::text and x->>'avatar_url'=avatar) then raise exception 'public fandom fallback missing';end if;checks:=checks+1;

 reset role;perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 begin perform avatar_url from public.profiles where id=a;raise exception 'own direct protected column still exposed';exception when insufficient_privilege then null;end;checks:=checks+1;
 payload:=public.nova_get_my_profile_settings();
 if payload->>'id' is distinct from a::text or payload->>'avatar_url' is distinct from avatar or payload->>'banner_url' is distinct from banner or payload->>'featured_work_id' is distinct from draft::text then raise exception 'owner settings lost stored data';end if;checks:=checks+1;
 if not exists(select 1 from public.public_work_cards where id=draft and creator_id=a) then raise exception 'own draft selector broke';end if;checks:=checks+1;
 if public.get_public_profile('qa_legacy_author')->'profile'->>'featured_work_id' is not null then raise exception 'owner public preview leaked draft';end if;checks:=checks+1;
 perform public.update_profile_v2('QA Legacy Author','QA public bio',avatar,banner,null,null,array[]::text[],work);
 payload:=public.get_public_profile('qa_legacy_author');
 if payload->'profile'->>'featured_work_id' is distinct from work::text or payload->'featured_work'->>'id' is distinct from work::text then raise exception 'public featured work broken';end if;checks:=checks+1;
 perform public.update_profile_v2('QA Legacy Author','QA public bio',avatar,banner,null,null,array[]::text[],draft);

 reset role;perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if public.nova_get_my_profile_settings()->>'id' is distinct from b::text or public.nova_get_my_profile_settings()->>'avatar_url' is not null then raise exception 'different owner settings exposed';end if;checks:=checks+1;
 if not exists(select 1 from public.profiles where id=a) or not exists(select 1 from public.public_work_cards where id=work) then raise exception 'unblocked public reads broken';end if;checks:=checks+1;
 reset role;insert into public.user_blocks(blocker_id,blocked_id) values(a,b);set local role authenticated;
 if exists(select 1 from public.profiles where id=a) or exists(select 1 from public.public_work_cards where id=work) then raise exception 'reverse blocked direct identity/card visible';end if;checks:=checks+1;
 if exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_legacy_author',10)->'authors') x where x->>'id'=a::text)
    or exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-fandom','FANDOM')->'authors') x where x->>'id'=a::text) then raise exception 'reverse blocked author card visible';end if;checks:=checks+1;
 begin perform public.get_public_profile('qa_legacy_author');raise exception 'reverse blocked profile visible';exception when insufficient_privilege then if sqlerrm<>'PROFILE_BLOCKED' then raise;end if;end;checks:=checks+1;
 reset role;delete from public.user_blocks where blocker_id=a and blocked_id=b;insert into public.user_blocks(blocker_id,blocked_id) values(b,a);set local role authenticated;
 if exists(select 1 from public.profiles where id=a) or exists(select 1 from public.public_work_cards where id=work) then raise exception 'forward blocked direct identity/card visible';end if;checks:=checks+1;
 if exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_legacy_author',10)->'authors') x where x->>'id'=a::text)
    or exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-fandom','FANDOM')->'authors') x where x->>'id'=a::text) then raise exception 'forward blocked author card visible';end if;checks:=checks+1;
 begin perform public.get_public_profile('qa_legacy_author');raise exception 'forward blocked profile visible';exception when insufficient_privilege then if sqlerrm<>'PROFILE_BLOCKED' then raise;end if;end;checks:=checks+1;
 reset role;delete from public.user_blocks where blocker_id=b and blocked_id=a;

 -- Kind-specific moderation masks legacy media even without normalized
 -- assets or a client preview. Staff operate via their privileged RPCs.
 perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 perform public.nova_moderate_profile_media(a,'avatar',true);
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 payload:=public.get_public_profile('qa_legacy_author');
 if payload->'profile'->>'avatar_url' is not null or payload->'profile'->>'banner_url' is distinct from banner then raise exception 'moderation legacy kind mask wrong';end if;checks:=checks+1;
 if not exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_legacy_author',10)->'authors') x where x->>'id'=a::text and x->>'avatar_url' is null)
    or not exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-fandom','FANDOM')->'authors') x where x->>'id'=a::text and x->>'avatar_url' is null) then raise exception 'moderated legacy author card wrong';end if;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 if public.nova_get_my_profile_settings()->>'avatar_url' is distinct from avatar or public.get_public_profile('qa_legacy_author')->'profile'->>'avatar_url' is not null then raise exception 'owner hidden settings/public preview wrong';end if;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 perform public.nova_moderate_profile_media(a,'avatar',false);
 reset role;
 insert into storage.objects(bucket_id,name) values('nova-profile-media-private',a||'/avatar/'||asset||'/poster.webp');
 set local role service_role;perform public.nova_bind_profile_media(a,'avatar',asset,220,220,1,0);
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if public.get_public_profile('qa_legacy_author')->'profile'->>'avatar_url' is not null
  or not exists(select 1 from public.profile_media_assets where asset_id=asset)
  or not exists(select 1 from public.nova_profile_avatar_manifest(array[a]) q where q.asset_id=asset) then raise exception 'normalized fallback/manifest wrong';end if;checks:=checks+1;
 if not exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_legacy_author',10)->'authors') x where x->>'id'=a::text and x->>'avatar_url' is null)
  or not exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-fandom','FANDOM')->'authors') x where x->>'id'=a::text and x->>'avatar_url' is null) then raise exception 'obsolete normalized legacy link leaked via cards';end if;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 perform public.nova_report_profile_media(a,'avatar',asset,'SPAM','Synthetic profile report');
 reset role;insert into public.user_blocks(blocker_id,blocked_id) values(a,m);
 perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 if exists(select 1 from public.profiles where id=a) then raise exception 'blocked staff public read exception';end if;checks:=checks+1;
 if not exists(select 1 from jsonb_array_elements(public.admin_users('qa_legacy_author',10,0)) x where x->>'id'=a::text)
   or not exists(select 1 from jsonb_array_elements(public.nova_profile_media_review_queue(10)->'reports') x where x->>'asset_id'=asset::text) then raise exception 'staff privileged moderation/admin lost';end if;checks:=checks+1;
 perform public.nova_moderate_profile_media(a,'avatar',true);
 reset role;set local role service_role;perform public.nova_unbind_profile_media(a,'avatar');
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if public.get_public_profile('qa_legacy_author')->'profile'->>'avatar_url' is not null then raise exception 'removed normalized restored locked legacy';end if;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 perform public.nova_moderate_profile_media(a,'avatar',false);
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if public.get_public_profile('qa_legacy_author')->'profile'->>'avatar_url' is distinct from avatar then raise exception 'unlocked legacy restore failed';end if;checks:=checks+1;
 reset role;delete from public.user_blocks where blocker_id=a and blocked_id=m;
 update public.profiles set status='SUSPENDED' where id=a;
 set local role anon;
 if exists(select 1 from public.profiles where id=a) then raise exception 'inactive anonymous identity visible';end if;checks:=checks+1;
 begin perform public.get_public_profile('qa_legacy_author');raise exception 'inactive public profile visible';exception when sqlstate 'P0002' then if sqlerrm<>'PROFILE_NOT_FOUND' then raise;end if;end;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 if not exists(select 1 from public.profiles where id=a and status='SUSPENDED') then raise exception 'existing staff inactive identity access broke';end if;checks:=checks+1;
 reset role;perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 if not exists(select 1 from public.profiles where id=a) or public.nova_get_my_profile_settings()->>'id' is distinct from a::text then raise exception 'own existing settings access broke';end if;checks:=checks+1;
 reset role;
 if checks<>65 then raise exception 'LEGACY_QA_COUNT_MISMATCH: %',checks;end if;
 raise notice 'Legacy profile hardening assertions: %',checks;
end $$;
rollback;
