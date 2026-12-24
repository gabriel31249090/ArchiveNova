-- QA ONLY: isolated safe placeholders and reader authorization checks.
-- Entire fixture rolled back; the public-age guard remains disabled.
do $qa$
declare
 author_id uuid:=gen_random_uuid();
 safe_work uuid:=gen_random_uuid();
 restricted_work uuid:=gen_random_uuid();
 series_id uuid:=gen_random_uuid();
 reader_data jsonb;
 profile_data jsonb;
 checks integer:=0;
begin
 if exists(select 1 from auth.users) or (select enabled from nova_queue.settings where singleton)
    or (select enabled from nova_security.public_age_guard where singleton) then
   raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED';
 end if;
 begin
   insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
     values(author_id,'nova-qa-reader@example.invalid','{"username":"nova_qa_reader"}','{}');
   insert into public.works(id,creator_id,title,rating,visibility,status,published_at) values
     (safe_work,author_id,'QA safe placeholder','GENERAL','PUBLIC','ONGOING',now()),
     (restricted_work,author_id,'QA rating placeholder','MATURE','PUBLIC','ONGOING',now());
   insert into public.chapters(work_id,chapter_number,title,content,status,published_at) values
     (safe_work,1,'QA chapter','Fictional harmless text','PUBLISHED',now()),
     (restricted_work,1,'QA chapter','Fictional harmless text','PUBLISHED',now());
   insert into public.series(id,owner_id,title,visibility) values(series_id,author_id,'QA series','PUBLIC');
   update public.profiles set featured_work_id=restricted_work where id=author_id;
   update nova_security.public_age_guard set enabled=true where singleton;

   -- Exercise real anonymous table grants and policies (not superuser bypass).
   set local role anon;
   reader_data:=public.get_work_detail(safe_work);
   if reader_data->'work'->>'subscribed' is distinct from 'false' or jsonb_array_length(reader_data->'chapters')<>1 then raise exception 'QA_ANON_READER_FAILED'; end if;
   checks:=checks+1;
   begin
     perform public.get_work_detail(restricted_work);
     raise exception 'QA_RESTRICTED_READER_BYPASS';
   exception when sqlstate 'P0002' then
     if sqlerrm<>'WORK_NOT_FOUND' then raise; end if;
   end;
   checks:=checks+1;
   if exists(select 1 from public.chapters where work_id=restricted_work) then raise exception 'QA_CHAPTER_RLS_BYPASS'; end if;
   checks:=checks+1;
   profile_data:=public.get_public_profile('nova_qa_reader');
   if profile_data->'profile'->>'featured_work_id' is not null
      or jsonb_array_length(profile_data->'works')<>1 then raise exception 'QA_PROFILE_RESTRICTED_LEAK'; end if;
   checks:=checks+1;
   if profile_data->'series'->0->>'slug' is distinct from series_id::text then raise exception 'QA_SERIES_PROFILE_BROKEN'; end if;
   checks:=checks+1;
   reset role;
   raise exception using errcode='P0004',message='NOVA_QA_AGE_READER_ROLLBACK';
 exception when sqlstate 'P0004' then
   if sqlerrm<>'NOVA_QA_AGE_READER_ROLLBACK' then raise; end if;
 end;
 if checks<>5 then raise exception 'QA_ASSERTION_COUNT_MISMATCH: %',checks; end if;
 if exists(select 1 from auth.users) or (select enabled from nova_security.public_age_guard where singleton) then
    raise exception 'QA_ROLLBACK_FAILED';
 end if;
 raise notice '5 reader/age tests passed; no fixture retained; guard disabled.';
end $qa$;
