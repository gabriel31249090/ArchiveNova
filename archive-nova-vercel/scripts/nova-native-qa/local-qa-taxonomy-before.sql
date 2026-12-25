begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();
 pub uuid:=gen_random_uuid();blocked uuid:=gen_random_uuid();priv uuid:=gen_random_uuid();adult uuid:=gen_random_uuid();
 f uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();common uuid:=gen_random_uuid();private_tag uuid:=gen_random_uuid();hidden_tag uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'oldtax-a@example.invalid','{"username":"oldtax_a"}'),(b,'oldtax-b@example.invalid','{"username":"oldtax_b"}'),
 (c,'oldtax-c@example.invalid','{"username":"oldtax_c"}'),(d,'oldtax-d@example.invalid','{"username":"oldtax_d"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,word_count) values
 (pub,a,'QA Public','GENERAL','ONGOING','PUBLIC',100),(blocked,b,'QA Blocked','GENERAL','ONGOING','PUBLIC',200),
 (priv,a,'QA Private','GENERAL','DRAFT','PRIVATE',500),(adult,c,'QA Restricted','EXPLICIT','ONGOING','PUBLIC',300);
 insert into public.fandoms(id,name,slug) values(f,'QA common','oldtax-common'),(hidden,'QA hidden fandom','oldtax-hidden');
 insert into public.tags(id,name,slug,type) values(common,'QA common tag','oldtax-common-tag','FREEFORM'),(private_tag,'QA private tag','oldtax-private','FREEFORM'),(hidden_tag,'QA hidden tag','oldtax-hidden-tag','FREEFORM');
 insert into public.work_fandoms(work_id,fandom_id) values(pub,f),(blocked,f),(priv,f),(adult,f),(adult,hidden);
 insert into public.work_tags(work_id,tag_id) values(pub,common),(blocked,common),(priv,common),(priv,private_tag),(adult,common),(adult,hidden_tag);
 insert into public.user_blocks(blocker_id,blocked_id) values(d,b);
 update nova_security.public_age_guard set enabled=true where singleton;
 perform set_config('request.jwt.claim.sub',d::text,true);set local role authenticated;
 r:=public.get_taxonomy_page('oldtax-common','FANDOM');
 if jsonb_array_length(r->'works')<>1 then raise exception 'legacy cards unexpectedly changed: %',r->'works';end if;
 if r->'stats'->>'works'<>'3' then raise exception 'legacy counts not reproduced';end if;
 if not exists(select 1 from jsonb_array_elements(r->'related') x where x->>'slug'='oldtax-private') then raise exception 'legacy private related tag not reproduced';end if;
 r:=public.search_suggestions('QA hidden',6);
 if jsonb_array_length(r->'tags')<>1 or jsonb_array_length(r->'fandoms')<>1 then raise exception 'legacy hidden suggestions not reproduced';end if;
 if not exists(select 1 from public.active_fandoms(30) where slug='oldtax-hidden') then raise exception 'legacy hidden active fandom not reproduced';end if;
 reset role;
end $$;
rollback;
