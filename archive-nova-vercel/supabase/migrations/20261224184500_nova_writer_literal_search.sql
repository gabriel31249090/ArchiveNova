-- Search and replace text literally; SQL wildcard characters are ordinary manuscript text.
create or replace function public.writer_search_draft(target_draft uuid,search_text text)
returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare q text:=lower(btrim(coalesce(search_text,'')));
begin
  if q='' then return '[]'::jsonb; end if;
  if auth.uid() is null or not exists(select 1 from public.drafts where id=target_draft and user_id=auth.uid()) then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('chapter_id',c.id,'title',coalesce(c.title,''),'position',c.position,'matches',
    ((length(lower(regexp_replace(c.content_html,'<[^>]+>',' ','g')))-length(replace(lower(regexp_replace(c.content_html,'<[^>]+>',' ','g')),q,'')))/greatest(length(q),1))
  ) order by c.position) from public.draft_chapters c where c.draft_id=target_draft and strpos(lower(regexp_replace(c.content_html,'<[^>]+>',' ','g')),q)>0),'[]'::jsonb);
end $$;

create or replace function public.writer_replace_draft(target_draft uuid,find_text text,replacement_text text,apply_changes boolean default false)
returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid(); q text:=coalesce(find_text,''); c public.draft_chapters%rowtype; chapter_hits integer:=0; replacements integer:=0; occurrences integer;
begin
  perform 1 from public.drafts where id=target_draft and user_id=uid for update;
  if not found then raise exception 'NOT_OWNER' using errcode='42501'; end if;
  if q='' then return jsonb_build_object('chapters',0,'replacements',0); end if;
  for c in select * from public.draft_chapters where draft_id=target_draft and strpos(content_html,q)>0 order by position loop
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

