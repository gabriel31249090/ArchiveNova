-- Embedded PostgreSQL only: demonstrate the previous direct/legacy leak
-- before the new grants and masking migration. All rows roll back.
begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();m uuid:=gen_random_uuid();draft uuid:=gen_random_uuid();work uuid:=gen_random_uuid();f uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-before-legacy-a@example.invalid','{"username":"qa_before_legacy_a"}'),
 (b,'qa-before-legacy-b@example.invalid','{"username":"qa_before_legacy_b"}'),
 (m,'qa-before-legacy-m@example.invalid','{"username":"qa_before_legacy_m"}');
 update public.profiles set role='MODERATOR' where id=m;
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (draft,a,'QA private selection','GENERAL','PRIVATE','DRAFT'),(work,a,'QA published work','GENERAL','PUBLIC','ONGOING');
 insert into public.fandoms(id,name,slug) values(f,'QA Legacy Before','qa-legacy-before');
 insert into public.work_fandoms(work_id,fandom_id) values(work,f);
 update public.profiles set avatar_url='https://example.invalid/private-old-avatar',banner_url='https://example.invalid/private-old-banner',featured_work_id=draft where id=a;
 perform set_config('request.jwt.claim.sub',m::text,true);set local role authenticated;
 perform public.nova_moderate_profile_media(a,'avatar',true);
 reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
 if (public.get_public_profile('qa_before_legacy_a')->'profile'->>'avatar_url') is distinct from 'https://example.invalid/private-old-avatar' then raise exception 'prior public locked media leak not reproduced';end if;
 if not exists(select 1 from public.profiles where id=a and featured_work_id=draft and avatar_url is not null) then raise exception 'prior direct sensitive columns not reproduced';end if;
 reset role;insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if not exists(select 1 from public.profiles where id=a and avatar_url is not null and featured_work_id=draft) then raise exception 'prior blocked direct read not reproduced';end if;
 if not exists(select 1 from jsonb_array_elements(public.search_suggestions('qa_before_legacy_a',10)->'authors') x where x->>'id'=a::text and x->>'avatar_url' is not null) then raise exception 'prior blocked discovery author leak not reproduced';end if;
 if not exists(select 1 from jsonb_array_elements(public.get_taxonomy_page('qa-legacy-before','FANDOM')->'authors') x where x->>'id'=a::text and x->>'avatar_url' is not null) then raise exception 'prior blocked fandom media leak not reproduced';end if;
 reset role;
end $$;
rollback;
