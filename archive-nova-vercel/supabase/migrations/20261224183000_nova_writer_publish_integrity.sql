-- Writer Cloud uses RPCs; prevent alternate client mutations bypassing revisions.
revoke insert,update,delete on public.drafts,public.draft_chapters from public,anon,authenticated;
-- Minimal private receipt: no manuscript text, only original draft id and owner/work.
create table nova_security.writer_publication_receipts(
 draft_id uuid primary key,owner_id uuid not null references public.profiles(id) on delete cascade,
 work_id uuid not null references public.works(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table nova_security.writer_publication_receipts enable row level security;
revoke all on nova_security.writer_publication_receipts from public,anon,authenticated,service_role;

create or replace function public.save_writer_draft(
  target_draft uuid,target_chapter uuid,next_title text,next_chapter_title text,
  next_content_html text,next_content_json jsonb,next_word_count integer,
  expected_draft_revision bigint,expected_chapter_revision bigint
)
returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid(); d public.drafts%rowtype; c public.draft_chapters%rowtype; now_value timestamptz:=now(); delta integer:=0;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into d from public.drafts where id=target_draft and user_id=uid for update;
  if not found then raise exception 'DRAFT_NOT_FOUND' using errcode='P0002'; end if;
  select * into c from public.draft_chapters where id=target_chapter and draft_id=target_draft for update;
  if not found then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002'; end if;
  if d.revision is distinct from expected_draft_revision or c.revision is distinct from expected_chapter_revision then
    return jsonb_build_object('ok',false,'conflict',true,'draft_revision',d.revision,'chapter_revision',c.revision,
      'updated_at',greatest(d.updated_at,c.updated_at),'remote',jsonb_build_object(
        'title',d.title,'chapter_title',coalesce(c.title,''),'content_html',c.content_html,'content_json',c.content_json,'word_count',c.word_count));
  end if;

  if c.content_html is distinct from coalesce(nullif(next_content_html,''),'<p></p>')
     and not exists(select 1 from public.writer_draft_versions v where v.chapter_id=c.id and v.created_at>now_value-interval '15 minutes') then
    insert into public.writer_draft_versions(draft_id,chapter_id,user_id,revision,title,content_html,content_json,word_count,source)
    values(target_draft,c.id,uid,c.revision,c.title,c.content_html,c.content_json,c.word_count,'AUTO');
  end if;

  delta:=greatest(0,greatest(0,coalesce(next_word_count,0))-c.word_count);
  update public.drafts set title=left(coalesce(next_title,''),300),revision=revision+1,updated_at=now_value where id=target_draft;
  update public.draft_chapters set
    title=nullif(left(btrim(coalesce(next_chapter_title,'')),300),''),
    content_html=coalesce(nullif(next_content_html,''),'<p></p>'),
    content_json=coalesce(next_content_json,content_json),
    word_count=greatest(0,coalesce(next_word_count,0)),revision=revision+1,updated_at=now_value
  where id=target_chapter;

  insert into public.writer_activity(user_id,draft_id,activity_date,words_added,saves,updated_at)
  values(uid,target_draft,current_date,delta,1,now_value)
  on conflict(user_id,draft_id,activity_date) do update
    set words_added=public.writer_activity.words_added+excluded.words_added,
        saves=public.writer_activity.saves+1,updated_at=excluded.updated_at;

  return jsonb_build_object('ok',true,'conflict',false,'draft_revision',d.revision+1,'chapter_revision',c.revision+1,'updated_at',now_value);
end $$;

create or replace function public.add_writer_draft_chapter(target_draft uuid, next_title text default '')
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
  cid uuid;
  next_position integer;
  now_value timestamptz := now();
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if not exists (select 1 from public.drafts where id = target_draft and user_id = uid) then raise exception 'DRAFT_NOT_FOUND' using errcode = 'P0002'; end if;
  select coalesce(max(position),0)+1 into next_position from public.draft_chapters where draft_id = target_draft;
  insert into public.draft_chapters(draft_id,title,position)
  values (target_draft,nullif(left(btrim(coalesce(next_title,'')),300),''),next_position)
  returning id into cid;
  update public.drafts set revision=revision+1, updated_at=now_value where id=target_draft;
  return jsonb_build_object('id',cid,'title',coalesce(next_title,''),'position',next_position,'revision',1,'updated_at',now_value);
end;
$$;

create or replace function public.delete_writer_draft_chapter(target_chapter uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
  did uuid;
  chapter_total integer;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select c.draft_id into did from public.draft_chapters c join public.drafts d on d.id=c.draft_id where c.id=target_chapter and d.user_id=uid;
  if did is null then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from public.drafts where id=did and user_id=uid for update;
  if not found then raise exception 'DRAFT_NOT_FOUND' using errcode='P0002';end if;
  if not exists(select 1 from public.draft_chapters where id=target_chapter and draft_id=did) then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002';end if;
  select count(*) into chapter_total from public.draft_chapters where draft_id=did;
  if chapter_total <= 1 then raise exception 'LAST_CHAPTER'; end if;
  delete from public.draft_chapters where id=target_chapter;
  update public.draft_chapters set position=position+1000000 where draft_id=did;
  with ordered as (select id,row_number() over(order by position,created_at)::integer as new_position from public.draft_chapters where draft_id=did)
  update public.draft_chapters c set position=o.new_position from ordered o where c.id=o.id;
  update public.drafts set revision=revision+1,updated_at=now() where id=did;
end;
$$;

create or replace function public.writer_update_chapter_meta(
  target_chapter uuid,next_stage text,next_synopsis text,next_pov text,next_target_words integer,next_scheduled_for timestamptz
)
returns void language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare did uuid; normalized text:=upper(coalesce(next_stage,'DRAFT'));
begin
  select c.draft_id into did from public.draft_chapters c join public.drafts d on d.id=c.draft_id
  where c.id=target_chapter and d.user_id=auth.uid();
  if did is null then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  perform 1 from public.drafts where id=did and user_id=auth.uid() for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501';end if;
  if normalized not in ('IDEA','DRAFT','REVISION','READY') then raise exception 'INVALID_STAGE'; end if;
  update public.draft_chapters set stage=normalized,synopsis=nullif(left(coalesce(next_synopsis,''),12000),''),
    pov=nullif(left(btrim(coalesce(next_pov,'')),120),''),
    target_words=case when next_target_words is null then null else greatest(1,least(next_target_words,1000000)) end,
    scheduled_for=next_scheduled_for,updated_at=now()
  where id=target_chapter and draft_id=did;
  if not found then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002';end if;
  update public.drafts set revision=revision+1,updated_at=now() where id=did;
end $$;

create or replace function public.reorder_writer_draft_chapters(target_draft uuid,ordered_chapter_ids uuid[])
returns void language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare expected_count integer; supplied_count integer; item uuid; pos integer:=0;
begin
  perform 1 from public.drafts where id=target_draft and user_id=auth.uid() for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  select count(*) into expected_count from public.draft_chapters where draft_id=target_draft;
  supplied_count:=coalesce(cardinality(ordered_chapter_ids),0);
  if supplied_count<>expected_count or (select count(distinct x) from unnest(ordered_chapter_ids) x)<>expected_count then raise exception 'INVALID_ORDER'; end if;
  if exists(select 1 from unnest(ordered_chapter_ids) x where not exists(select 1 from public.draft_chapters c where c.id=x and c.draft_id=target_draft)) then raise exception 'FOREIGN_CHAPTER'; end if;
  update public.draft_chapters set position=position+1000000 where draft_id=target_draft;
  foreach item in array ordered_chapter_ids loop pos:=pos+1; update public.draft_chapters set position=pos where id=item; end loop;
  update public.drafts set revision=revision+1,updated_at=now() where id=target_draft;
end $$;

create or replace function public.writer_restore_snapshot(version_id uuid)
returns void language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid(); v public.writer_draft_versions%rowtype; c public.draft_chapters%rowtype;
begin
  select * into v from public.writer_draft_versions where id=version_id and user_id=uid;
  if not found then raise exception 'VERSION_NOT_FOUND'; end if;
  perform 1 from public.drafts where id=v.draft_id and user_id=uid for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501';end if;
  select * into c from public.draft_chapters where id=v.chapter_id and draft_id=v.draft_id for update;
  if not found then raise exception 'CHAPTER_NOT_FOUND'; end if;
  insert into public.writer_draft_versions(draft_id,chapter_id,user_id,revision,title,content_html,content_json,word_count,source)
  values(c.draft_id,c.id,uid,c.revision,c.title,c.content_html,c.content_json,c.word_count,'RESTORE');
  update public.draft_chapters set title=v.title,content_html=v.content_html,content_json=v.content_json,
    word_count=v.word_count,revision=revision+1,updated_at=now() where id=c.id;
  update public.drafts set revision=revision+1,updated_at=now() where id=c.draft_id;
end $$;

create or replace function public.writer_replace_draft(target_draft uuid,find_text text,replacement_text text,apply_changes boolean default false)
returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid(); q text:=coalesce(find_text,''); c public.draft_chapters%rowtype; chapter_hits integer:=0; replacements integer:=0; occurrences integer;
begin
  perform 1 from public.drafts where id=target_draft and user_id=uid for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  if q='' then return jsonb_build_object('chapters',0,'replacements',0); end if;
  for c in select * from public.draft_chapters where draft_id=target_draft and content_html like '%'||q||'%' order by position loop
    occurrences:=(length(c.content_html)-length(replace(c.content_html,q,'')))/greatest(length(q),1);
    chapter_hits:=chapter_hits+1; replacements:=replacements+occurrences;
    if coalesce(apply_changes,false) then
      insert into public.writer_draft_versions(draft_id,chapter_id,user_id,revision,title,content_html,content_json,word_count,source)
      values(c.draft_id,c.id,uid,c.revision,c.title,c.content_html,c.content_json,c.word_count,'MANUAL');
      update public.draft_chapters set content_html=replace(c.content_html,q,coalesce(replacement_text,'')),content_json='{}'::jsonb,
        word_count=public.count_words(regexp_replace(replace(c.content_html,q,coalesce(replacement_text,'')),'<[^>]+>',' ','g')),
        revision=revision+1,updated_at=now() where id=c.id;
    end if;
  end loop;
  if coalesce(apply_changes,false) and chapter_hits>0 then update public.drafts set revision=revision+1,updated_at=now() where id=target_draft; end if;
  return jsonb_build_object('chapters',chapter_hits,'replacements',replacements);
end $$;

create or replace function public.writer_import_chapters(target_draft uuid,imported_chapters jsonb)
returns integer language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid(); item jsonb; pos integer; inserted_count integer:=0; html text; ttl text;
begin
  perform 1 from public.drafts where id=target_draft and user_id=uid for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  if jsonb_typeof(imported_chapters)<>'array' then raise exception 'INVALID_IMPORT'; end if;
  select coalesce(max(position),0) into pos from public.draft_chapters where draft_id=target_draft;
  for item in select value from jsonb_array_elements(imported_chapters) loop
    html:=coalesce(item->>'html',''); ttl:=left(coalesce(item->>'title',''),300);
    if btrim(regexp_replace(html,'<[^>]+>',' ','g'))<>'' then
      pos:=pos+1;
      insert into public.draft_chapters(draft_id,title,content_html,content_json,word_count,position,stage)
      values(target_draft,nullif(btrim(ttl),''),html,'{}'::jsonb,public.count_words(regexp_replace(html,'<[^>]+>',' ','g')),pos,'DRAFT');
      inserted_count:=inserted_count+1;
    end if;
  end loop;
  if inserted_count>0 then update public.drafts set revision=revision+1,updated_at=now() where id=target_draft; end if;
  return inserted_count;
end $$;

-- Both old and checked publication RPCs use one transactional implementation.
create function nova_security.publish_writer_transaction(
 target_draft uuid,expected_revision bigint,work_title text,work_summary text,work_rating text,work_status text,
 fandom_names text[],tag_names text[],expected_chapter_count integer,work_language text,allow_comments_input boolean
)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); current_revision bigint; first_chapter public.draft_chapters%rowtype;
 chapter_row public.draft_chapters%rowtype; wid uuid; cid uuid; publish_now boolean; current_time_value timestamptz:=clock_timestamp();
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(coalesce(target_draft::text,''),202612249));
 select work_id into wid from nova_security.writer_publication_receipts where draft_id=target_draft and owner_id=uid;
 if found then return wid;end if;
 select revision into current_revision from public.drafts where id=target_draft and user_id=uid for update;
 if not found then raise exception 'DRAFT_NOT_FOUND' using errcode='P0002';end if;
 if expected_revision is not null and expected_revision<>current_revision then raise exception 'DRAFT_CHANGED' using errcode='P0001';end if;
 select * into first_chapter from public.draft_chapters where draft_id=target_draft order by position limit 1;
 if first_chapter.id is null or public.count_words(regexp_replace(first_chapter.content_html,'<[^>]+>',' ','g'))=0 then raise exception 'EMPTY_CHAPTER';end if;
 wid:=public.publish_work(work_title,work_summary,work_rating,work_status,fandom_names,tag_names,first_chapter.title,first_chapter.content_html,expected_chapter_count,work_language,allow_comments_input);
 -- The first chapter was previously unconditionally published by publish_work.
 -- Correct its timing inside the same transaction, before any reader can see it.
 if upper(coalesce(work_status,'ONGOING'))<>'DRAFT' and first_chapter.scheduled_for>current_time_value then
   select id into cid from public.chapters where work_id=wid and chapter_number=1;
   perform public.schedule_chapter(cid,first_chapter.scheduled_for);
 end if;
 for chapter_row in select * from public.draft_chapters where draft_id=target_draft and id<>first_chapter.id order by position loop
  if public.count_words(regexp_replace(chapter_row.content_html,'<[^>]+>',' ','g'))>0 then
   publish_now:=upper(coalesce(work_status,'ONGOING'))<>'DRAFT' and not (chapter_row.scheduled_for is not null and chapter_row.scheduled_for>current_time_value);
   cid:=public.add_chapter(wid,chapter_row.title,chapter_row.content_html,publish_now);
   if upper(coalesce(work_status,'ONGOING'))<>'DRAFT' and chapter_row.scheduled_for>current_time_value then perform public.schedule_chapter(cid,chapter_row.scheduled_for);end if;
  end if;
 end loop;
 if not exists(select 1 from public.chapters where work_id=wid and status='PUBLISHED') then update public.works set published_at=null where id=wid;end if;
 insert into nova_security.writer_publication_receipts(draft_id,owner_id,work_id) values(target_draft,uid,wid);
 delete from public.drafts where id=target_draft and user_id=uid;
 return wid;
end $$;
revoke all on function nova_security.publish_writer_transaction(uuid,bigint,text,text,text,text,text[],text[],integer,text,boolean) from public,anon,authenticated,service_role;
create or replace function public.publish_writer_draft(
 target_draft uuid,work_title text,work_summary text,work_rating text,work_status text,
 fandom_names text[],tag_names text[],expected_chapter_count integer default null,work_language text default 'pt-BR',allow_comments_input boolean default true
)
returns uuid language sql security definer set search_path=pg_catalog,public,pg_temp
as $$select nova_security.publish_writer_transaction(target_draft,null,work_title,work_summary,work_rating,work_status,fandom_names,tag_names,expected_chapter_count,work_language,allow_comments_input)$$;
create function public.publish_writer_draft_checked(
 target_draft uuid,expected_revision bigint,work_title text,work_summary text,work_rating text,work_status text,
 fandom_names text[],tag_names text[],expected_chapter_count integer default null,work_language text default 'pt-BR',allow_comments_input boolean default true
)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$begin
 if expected_revision is null or expected_revision<=0 then raise exception 'DRAFT_CHANGED' using errcode='P0001';end if;
 return nova_security.publish_writer_transaction(target_draft,expected_revision,work_title,work_summary,work_rating,work_status,fandom_names,tag_names,expected_chapter_count,work_language,allow_comments_input);
end $$;
create function public.writer_publication_receipt(target_draft uuid)
returns uuid language sql stable security definer set search_path=pg_catalog,public,pg_temp
as $$select r.work_id from nova_security.writer_publication_receipts r where r.draft_id=target_draft and r.owner_id=auth.uid()$$;
revoke execute on function public.publish_writer_draft_checked(uuid,bigint,text,text,text,text,text[],text[],integer,text,boolean), public.writer_publication_receipt(uuid) from public,anon;
grant execute on function public.publish_writer_draft_checked(uuid,bigint,text,text,text,text,text[],text[],integer,text,boolean), public.writer_publication_receipt(uuid) to authenticated;

create or replace function public.schedule_chapter(target_chapter uuid,publish_at timestamptz)
returns timestamptz language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if publish_at is null or not isfinite(publish_at) or publish_at<=clock_timestamp() then raise exception 'SCHEDULE_MUST_BE_FUTURE' using errcode='22023';end if;
 update public.chapters c set status='SCHEDULED',scheduled_for=publish_at,published_at=null,updated_at=now()
 from public.works w where c.id=target_chapter and w.id=c.work_id and w.creator_id=auth.uid() and w.deleted_at is null;
 if not found then raise exception 'CHAPTER_NOT_FOUND_OR_FORBIDDEN' using errcode='42501';end if;
 return publish_at;
end $$;
create or replace function public.publish_due_chapters()
returns integer language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare affected integer:=0; wid uuid;
begin
 for wid in update public.chapters c set status='PUBLISHED',published_at=coalesce(c.published_at,now()),scheduled_for=null,updated_at=now()
   from public.works w join public.profiles p on p.id=w.creator_id and p.status='ACTIVE'
   where c.work_id=w.id and w.deleted_at is null and w.status<>'DRAFT' and c.status='SCHEDULED'
     and c.scheduled_for is not null and c.scheduled_for<=now()
   returning c.work_id
 loop
   update public.works set published_at=coalesce(published_at,now()) where id=wid;
   affected:=affected+1;
 end loop;
 return affected;
end $$;
revoke execute on function public.publish_due_chapters() from public,anon,authenticated;
grant execute on function public.publish_due_chapters() to service_role;
