begin;
do $$
declare author uuid:=gen_random_uuid();reader uuid:=gen_random_uuid();other uuid:=gen_random_uuid();
 current_work uuid:=gen_random_uuid();excluded uuid[]:=array[]::uuid[];candidate uuid;found uuid[];n int;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (author,'related-author@example.invalid','{"username":"related_author"}'),
 (reader,'related-reader@example.invalid','{"username":"related_reader"}'),
 (other,'related-other@example.invalid','{"username":"related_other"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,published_at)
 values(current_work,author,'QA original','GENERAL','ONGOING','PUBLIC',now());
 for n in 1..10 loop
  insert into public.works(creator_id,title,rating,status,visibility,published_at,updated_at)
  values(author,'QA related '||n,'GENERAL','ONGOING','PUBLIC',now(),now()+n*interval '1 second');
 end loop;
 -- Excluded candidates are intentionally more recent than permitted results.
 insert into public.works(creator_id,title,rating,status,visibility,published_at,updated_at)
 values(author,'QA private','GENERAL','ONGOING','PRIVATE',now(),now()+interval '1 hour'),
 (author,'QA unlisted','GENERAL','ONGOING','UNLISTED',now(),now()+interval '1 hour'),
 (author,'QA registered','GENERAL','ONGOING','REGISTERED',now(),now()+interval '1 hour'),
 (author,'QA draft','GENERAL','DRAFT','PUBLIC',null,now()+interval '1 hour'),
 (author,'QA no publication date','GENERAL','ONGOING','PUBLIC',null,now()+interval '1 hour'),
 (other,'QA other author','GENERAL','ONGOING','PUBLIC',now(),now()+interval '1 hour');
 select array_agg(id) into excluded from public.works where (creator_id=author and (visibility<>'PUBLIC' or status='DRAFT' or published_at is null or id=current_work)) or creator_id=other;
 -- This matches the browser's bounded, explicitly public discovery query.
 for n in 1..3 loop
  if n=1 then perform set_config('request.jwt.claim.sub','',true);set local role anon;
  elsif n=2 then perform set_config('request.jwt.claim.sub',reader::text,true);set local role authenticated;
  else perform set_config('request.jwt.claim.sub',author::text,true);set local role authenticated;end if;
  select array_agg(id) into found from (
   select id from public.public_work_cards
   where creator_id=author and visibility='PUBLIC' and status<>'DRAFT' and published_at is not null and id<>current_work
   order by updated_at desc,id asc limit 8
  ) s;
  if cardinality(found)<>8 then raise exception 'related limit/availability failed role %',n;end if;
  if found&&excluded then raise exception 'related hidden or mismatched item role %',n;end if;
  reset role;
 end loop;
 insert into public.user_blocks(blocker_id,blocked_id) values(reader,author);
 perform set_config('request.jwt.claim.sub',reader::text,true);set local role authenticated;
 if exists(select 1 from public.public_work_cards where creator_id=author and visibility='PUBLIC' and status<>'DRAFT' and published_at is not null and id<>current_work) then raise exception 'blocked author related results';end if;
 reset role;
end $$;
rollback;
