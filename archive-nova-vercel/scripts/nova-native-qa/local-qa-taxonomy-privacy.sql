begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();e uuid:=gen_random_uuid();
 pub uuid:=gen_random_uuid();blocked uuid:=gen_random_uuid();priv uuid:=gen_random_uuid();adult uuid:=gen_random_uuid();suspended uuid:=gen_random_uuid();
 f uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();common uuid:=gen_random_uuid();private_tag uuid:=gen_random_uuid();hidden_tag uuid:=gen_random_uuid();visible_tag uuid:=gen_random_uuid();r jsonb;before_works bigint;before_words bigint;
begin
 update nova_security.public_age_guard set enabled=true where singleton;
 r:=public.platform_stats();before_works:=(r->>'works')::bigint;before_words:=(r->>'words')::bigint;
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'tax-a@example.invalid','{"username":"tax_qa_a"}'),(b,'tax-b@example.invalid','{"username":"tax_qa_b"}'),(c,'tax-c@example.invalid','{"username":"tax_qa_c"}'),(d,'tax-d@example.invalid','{"username":"tax_qa_d"}'),(e,'tax-e@example.invalid','{"username":"tax_qa_e"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,word_count) values
 (pub,a,'QA Public','GENERAL','ONGOING','PUBLIC',100),(blocked,b,'QA Blocked','GENERAL','ONGOING','PUBLIC',200),
 (priv,a,'QA Private','GENERAL','DRAFT','PRIVATE',500),(adult,c,'QA Restricted','EXPLICIT','ONGOING','PUBLIC',300),(suspended,e,'QA Suspended','GENERAL','ONGOING','PUBLIC',400);
 update public.profiles set status='SUSPENDED' where id=e;
 insert into public.fandoms(id,name,slug) values(f,'QA common','tax-common'),(hidden,'QA hidden fandom','tax-hidden');
 insert into public.tags(id,name,slug,type) values(common,'QA common tag','tax-common-tag','FREEFORM'),(private_tag,'QA private tag','tax-private','FREEFORM'),(hidden_tag,'QA hidden tag','tax-hidden-tag','FREEFORM'),(visible_tag,'QA visible tag','tax-visible-tag','FREEFORM');
 insert into public.work_fandoms(work_id,fandom_id) values(pub,f),(blocked,f),(priv,f),(adult,f),(suspended,f),(adult,hidden),(suspended,hidden);
 insert into public.work_tags(work_id,tag_id) values(pub,common),(pub,visible_tag),(blocked,common),(priv,common),(priv,private_tag),(adult,common),(adult,hidden_tag),(suspended,common),(suspended,hidden_tag);
 insert into public.user_blocks(blocker_id,blocked_id) values(d,b);
 if has_table_privilege('anon','nova_security.discoverable_work_ids','SELECT') or has_table_privilege('authenticated','nova_security.public_catalog_work_ids','SELECT') then raise exception 'private view grant';end if;
 set local role anon;
 r:=public.get_taxonomy_page('tax-common','FANDOM');
 if jsonb_array_length(r->'works')<>2 or r->'stats'->>'works'<>'2' or r->'stats'->>'words'<>'300' or r->'stats'->>'authors'<>'2' then raise exception 'anonymous taxonomy visibility wrong %',r->'stats';end if;
 if exists(select 1 from jsonb_array_elements(r->'related') x where x->>'slug' in ('tax-private','tax-hidden-tag')) then raise exception 'anonymous hidden relation';end if;
 if not exists(select 1 from jsonb_array_elements(r->'related') x where x->>'slug'='tax-visible-tag') then raise exception 'visible relation missing';end if;
 r:=public.get_taxonomy_page('tax-hidden','FANDOM');if jsonb_array_length(r->'works')<>0 or r->'stats'->>'works'<>'0' then raise exception 'empty taxonomy shape changed';end if;
 r:=public.platform_stats();if (r->>'works')::bigint<>before_works+2 or (r->>'words')::bigint<>before_words+300 then raise exception 'global public stats invalid';end if;
 if exists(select 1 from public.public_taxonomy_sitemap() where slug in ('tax-hidden','tax-private','tax-hidden-tag')) then raise exception 'hidden sitemap entry';end if;
 if not exists(select 1 from public.public_taxonomy_sitemap() where slug='tax-common') then raise exception 'public sitemap missing';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',d::text,true);set local role authenticated;
 r:=public.get_taxonomy_page('tax-common','FANDOM');
 if jsonb_array_length(r->'works')<>1 or r->'works'->0->>'id'<>pub::text or r->'stats'->>'works'<>'1' or r->'stats'->>'words'<>'100' or r->'stats'->>'authors'<>'1' then raise exception 'blocked author included';end if;
 if not exists(select 1 from jsonb_array_elements(r->'authors') x where x->>'id'=a::text) or jsonb_array_length(r->'authors')<>1 then raise exception 'taxonomy author list invalid';end if;
 r:=public.get_taxonomy_page('tax-common-tag','TAG');
 if jsonb_array_length(r->'works')<>1 or r->'stats'->>'works'<>'1' or r->'stats'->>'words'<>'100' then raise exception 'tag scope invalid';end if;
 if jsonb_array_length(r->'related')<>1 or r->'related'->0->>'slug'<>'tax-visible-tag' or jsonb_array_length(r->'fandoms')<>1 then raise exception 'tag associations leaked';end if;
 r:=public.search_suggestions('QA hidden',6);
 if jsonb_array_length(r->'tags')<>0 or jsonb_array_length(r->'fandoms')<>0 then raise exception 'hidden suggestion leaked';end if;
 r:=public.search_suggestions('QA common',6);
 if r->'tags'->0->>'work_count'<>'1' or r->'fandoms'->0->>'work_count'<>'1' then raise exception 'suggestion count not filtered';end if;
 if not exists(select 1 from public.active_fandoms(30) where slug='tax-common' and work_count=1 and total_words=100) or exists(select 1 from public.active_fandoms(30) where slug='tax-hidden') then raise exception 'sidebar fandom scope invalid';end if;
 r:=public.platform_stats();if (r->>'works')::bigint<>before_works+2 then raise exception 'global metrics should remain public and not individualized';end if;
 reset role;
 -- Disabling staged guard restores adult PUBLIC discovery, never private,
 -- inactive or blocked data. The transaction rolls the guard back afterwards.
 update nova_security.public_age_guard set enabled=false where singleton;
 set local role authenticated;
 r:=public.get_taxonomy_page('tax-common','FANDOM');if jsonb_array_length(r->'works')<>2 or r->'stats'->>'works'<>'2' then raise exception 'disabled guard behavior changed';end if;
 reset role;
end $$;
rollback;
