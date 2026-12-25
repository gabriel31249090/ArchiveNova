-- No data access or modifications; only metadata checks.
do $$
declare tbl text; op text; checks integer:=0;
begin
 foreach tbl in array array['chapter_hits','chapter_versions','draft_chapters','draft_collaborators','draft_inline_comments','drafts','library_entries','notification_preferences','saved_searches'] loop
  foreach op in array array['select','insert','update','delete'] loop
   if has_table_privilege('anon','public.'||tbl,op) then raise exception 'Unused anon privilege remains: % %',tbl,op;end if;
   checks:=checks+1;
  end loop;
 end loop;
 foreach tbl in array array['rate_limit_events','support_ticket_messages','support_tickets'] loop
  if has_table_privilege('anon','public.'||tbl,'select') then raise exception 'Private table remains selectable: %',tbl;end if;
  checks:=checks+1;
 end loop;
 foreach tbl in array array['shelf_items','shelves'] loop
  foreach op in array array['insert','update','delete'] loop
   if has_table_privilege('anon','public.'||tbl,op) then raise exception 'Unused anon shelf write stays: % %',tbl,op;end if;
   checks:=checks+1;
  end loop;
 end loop;
 if checks<>45 then raise exception 'Unexpected count: %',checks; end if;
 foreach tbl in array array['shelves','shelf_items','bookmarks','works','chapters','community_posts','fandoms','tags','profiles','public_work_cards'] loop
  if tbl='profiles' and to_regprocedure('public.nova_get_my_profile_settings()') is not null then
   if has_table_privilege('anon','public.profiles','SELECT') or not has_column_privilege('anon','public.profiles','username','SELECT') or has_column_privilege('anon','public.profiles','avatar_url','SELECT') then raise exception 'Profile column grants wrong';end if;
  elsif not has_table_privilege('anon','public.'||tbl,'select') then raise exception 'Public read removed: %',tbl;end if;
 end loop;
 foreach tbl in array array['drafts','draft_chapters','library_entries','saved_searches','notification_preferences','shelves','shelf_items'] loop
  if not has_table_privilege('authenticated','public.'||tbl,'select') then raise exception 'Authenticated read removed: %',tbl;end if;
  if tbl in ('drafts','draft_chapters') and to_regclass('nova_security.writer_publication_receipts') is not null then
   if has_table_privilege('authenticated','public.'||tbl,'insert') then raise exception 'RPC-only draft insert remains: %',tbl;end if;
  elsif not has_table_privilege('authenticated','public.'||tbl,'insert') then raise exception 'Authenticated feature removed: %',tbl;end if;
 end loop;
end $$;
