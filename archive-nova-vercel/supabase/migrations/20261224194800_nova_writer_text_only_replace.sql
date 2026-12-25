-- A literal replacement must never edit a tag, URL, attribute, image path, or
-- hidden script/style content. Apply only to visible text runs, not rich-text
-- boundaries. Unknown HTML entities are treated as opaque, not substrings.
create function nova_security.writer_escape_text(value text)
returns text language sql immutable set search_path=pg_catalog as $$
 select replace(replace(replace(coalesce(value,''),'&','&amp;'),'<','&lt;'),'>','&gt;')
$$;

create function nova_security.writer_replace_text_run(plain text,raw text,query_text text,replacement_text text)
returns jsonb language plpgsql immutable set search_path=pg_catalog,nova_security as $$
declare count_hits integer; escaped text; estimate bigint;
begin
 if query_text='' then return jsonb_build_object('html',raw,'matches',0);end if;
 count_hits:=(length(plain)-length(replace(plain,query_text,'')))/length(query_text);
 if count_hits=0 or query_text=replacement_text then return jsonb_build_object('html',raw,'matches',count_hits);end if;
 escaped:=nova_security.writer_escape_text(replacement_text);
 estimate:=octet_length(nova_security.writer_escape_text(plain))::bigint+count_hits::bigint*octet_length(escaped);
 if estimate>1048576 then raise exception 'WRITER_REPLACE_SIZE' using errcode='22001';end if;
 return jsonb_build_object('html',nova_security.writer_escape_text(replace(plain,query_text,replacement_text)),'matches',count_hits);
end $$;

create function nova_security.writer_replace_text_chunk(chunk text,query_text text,replacement_text text)
returns jsonb language plpgsql immutable set search_path=pg_catalog,nova_security as $$
declare token text;decoded text;plain_parts text[]:='{}';raw_parts text[]:='{}';output_parts text[]:='{}';result jsonb;hits integer:=0;total_bytes bigint:=0;
begin
 if length(chunk)-length(replace(chunk,'&',''))>20000 then raise exception 'WRITER_REPLACE_SIZE' using errcode='22001';end if;
 for token in select m[1] from regexp_matches(chunk,$re$(&#[xX][0-9a-fA-F]+;|&#[0-9]+;|&[a-zA-Z][a-zA-Z0-9]+;|[^&]+|&)$re$,'g') m loop
  decoded:=case token when '&amp;' then '&' when '&lt;' then '<' when '&gt;' then '>' when '&quot;' then '"'
    when '&#39;' then chr(39) when '&#039;' then chr(39) when '&apos;' then chr(39)
    when '&nbsp;' then chr(160) when '&#160;' then chr(160)
    when '&#x27;' then chr(39) when '&#x26;' then '&' when '&#x3c;' then '<' when '&#x3e;' then '>'
    when '&#38;' then '&' when '&#60;' then '<' when '&#62;' then '>' when '&#34;' then '"'
    else case when token like '&%;' then null else token end end;
  if decoded is null then
   result:=nova_security.writer_replace_text_run(array_to_string(plain_parts,''),array_to_string(raw_parts,''),query_text,replacement_text);
   total_bytes:=total_bytes+octet_length(result->>'html')+octet_length(token);
   if total_bytes>1048576 then raise exception 'WRITER_REPLACE_SIZE' using errcode='22001';end if;
   output_parts:=array_append(output_parts,result->>'html');hits:=hits+(result->>'matches')::integer;
   output_parts:=array_append(output_parts,token);plain_parts:='{}';raw_parts:='{}';
  else
   plain_parts:=array_append(plain_parts,decoded);raw_parts:=array_append(raw_parts,token);
  end if;
 end loop;
 result:=nova_security.writer_replace_text_run(array_to_string(plain_parts,''),array_to_string(raw_parts,''),query_text,replacement_text);
 total_bytes:=total_bytes+octet_length(result->>'html');
 if total_bytes>1048576 then raise exception 'WRITER_REPLACE_SIZE' using errcode='22001';end if;
 output_parts:=array_append(output_parts,result->>'html');hits:=hits+(result->>'matches')::integer;
 return jsonb_build_object('html',array_to_string(output_parts,''),'matches',hits);
end $$;

create function nova_security.writer_transform_visible_text(markup text,query_text text,replacement_text text)
returns jsonb language plpgsql immutable set search_path=pg_catalog,nova_security as $$
declare token text;tag_name text;closing boolean;blocked text:=null;depth integer:=0;output_parts text[]:='{}';result jsonb;hits integer:=0;total_bytes bigint:=0;piece text;
begin
 markup:=coalesce(markup,'');
 if query_text='' then return jsonb_build_object('html',markup,'matches',0,'skipped',false);end if;
 if octet_length(markup)>1048576 or length(markup)-length(replace(markup,'<',''))>20000 then
  return jsonb_build_object('html',markup,'matches',0,'skipped',true);end if;
 for token in select m[1] from regexp_matches(markup,$re$(<!--.*?-->|<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+|<)$re$,'g') m loop
  piece:=token;
  if token='<' or (left(token,4)='<!--' and right(token,3)<>'-->') then
   return jsonb_build_object('html',markup,'matches',0,'skipped',true);
  elsif left(token,1)='<' then
   if left(token,4)<>'<!--' then
    tag_name:=(regexp_match(lower(token),$re$^<\s*/?\s*([a-z][a-z0-9:_-]*)$re$))[1];
    closing:=token~$re$^<\s*/$re$;
    if blocked is not null and tag_name=blocked then
     if closing then depth:=depth-1;elsif right(token,2)<>'/>' then depth:=depth+1;end if;
     if depth=0 then blocked:=null;end if;
    elsif blocked is null and not closing and right(token,2)<>'/>' and tag_name in
     ('script','style','iframe','object','svg','math','form','textarea','option','template','noscript','video','audio','picture') then
     blocked:=tag_name;depth:=1;
    end if;
   end if;
  elsif blocked is null then
   result:=nova_security.writer_replace_text_chunk(token,query_text,replacement_text);
   piece:=result->>'html';hits:=hits+(result->>'matches')::integer;
  end if;
  total_bytes:=total_bytes+octet_length(piece);
  if total_bytes>1048576 then return jsonb_build_object('html',markup,'matches',0,'skipped',true);end if;
  output_parts:=array_append(output_parts,piece);
 end loop;
 if blocked is not null then return jsonb_build_object('html',markup,'matches',0,'skipped',true);end if;
 return jsonb_build_object('html',array_to_string(output_parts,''),'matches',hits,'skipped',false);
exception when string_data_right_truncation then return jsonb_build_object('html',markup,'matches',0,'skipped',true);
end $$;

revoke all on function nova_security.writer_escape_text(text),nova_security.writer_replace_text_run(text,text,text,text),
 nova_security.writer_replace_text_chunk(text,text,text),nova_security.writer_transform_visible_text(text,text,text) from public,anon,authenticated,service_role;

create or replace function public.writer_search_draft(target_draft uuid,search_text text)
returns jsonb language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare q text:=coalesce(search_text,'');c record;r jsonb;hits integer;results jsonb:='[]'::jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.drafts where id=target_draft and user_id=auth.uid()) then raise exception 'NOT_OWNER' using errcode='42501';end if;
 if q='' then return results;end if;
 if length(q)>500 then raise exception 'WRITER_QUERY_TOO_LONG' using errcode='22023';end if;
 if (select coalesce(sum(octet_length(content_html)),0) from public.draft_chapters where draft_id=target_draft)>12582912 then raise exception 'WRITER_DRAFT_TOO_LARGE' using errcode='22023';end if;
 for c in select id,title,position,content_html from public.draft_chapters where draft_id=target_draft order by position loop
  r:=nova_security.writer_transform_visible_text(c.content_html,q,'');hits:=(r->>'matches')::integer;
  if hits>0 or (r->>'skipped')::boolean then
   results:=results||jsonb_build_array(jsonb_build_object('chapter_id',c.id,'title',coalesce(c.title,''),'position',c.position,'matches',hits,'skipped',(r->>'skipped')::boolean));
  end if;
 end loop;
 return results;
end $$;

create or replace function public.writer_replace_draft(target_draft uuid,find_text text,replacement_text text,apply_changes boolean default false)
returns jsonb language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare uid uuid:=auth.uid();q text:=coalesce(find_text,'');replacement text:=coalesce(replacement_text,'');c public.draft_chapters%rowtype;
 r jsonb;chapter_hits integer:=0;replacements integer:=0;skipped integer:=0;occurrences integer;new_html text;
begin
 if coalesce(apply_changes,false) then
  perform 1 from public.drafts where id=target_draft and user_id=uid for update;
 else
  perform 1 from public.drafts where id=target_draft and user_id=uid;
 end if;
 if not found then raise exception 'NOT_OWNER' using errcode='42501';end if;
 if q='' then return jsonb_build_object('chapters',0,'replacements',0,'skipped',0);end if;
 if length(q)>500 or length(replacement)>5000 then raise exception 'WRITER_QUERY_TOO_LONG' using errcode='22023';end if;
 if (select coalesce(sum(octet_length(content_html)),0) from public.draft_chapters where draft_id=target_draft)>12582912 then raise exception 'WRITER_DRAFT_TOO_LARGE' using errcode='22023';end if;
 for c in select * from public.draft_chapters where draft_id=target_draft order by position loop
  r:=nova_security.writer_transform_visible_text(c.content_html,q,replacement);
  if (r->>'skipped')::boolean then skipped:=skipped+1;continue;end if;
  occurrences:=(r->>'matches')::integer;if occurrences=0 then continue;end if;
  chapter_hits:=chapter_hits+1;replacements:=replacements+occurrences;new_html:=r->>'html';
  if coalesce(apply_changes,false) and new_html is distinct from c.content_html then
   insert into public.writer_draft_versions(draft_id,chapter_id,user_id,revision,title,content_html,content_json,word_count,source)
   values(c.draft_id,c.id,uid,c.revision,c.title,c.content_html,c.content_json,c.word_count,'MANUAL');
   update public.draft_chapters set content_html=new_html,content_json='{}'::jsonb,
    word_count=public.count_words(regexp_replace(new_html,'<[^>]+>',' ','g')),revision=revision+1,updated_at=now() where id=c.id;
  end if;
 end loop;
 if coalesce(apply_changes,false) and chapter_hits>0 and q is distinct from replacement then update public.drafts set revision=revision+1,updated_at=now() where id=target_draft;end if;
 return jsonb_build_object('chapters',chapter_hits,'replacements',replacements,'skipped',skipped);
end $$;
