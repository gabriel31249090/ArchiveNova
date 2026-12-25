do $$
declare rec record; checks int:=0;
begin
 for rec in select * from (values
 ('ad_requests','delete'),('post_comments','delete'),('reports','delete'),('work_contributions','delete'),
 ('chapter_hits','insert'),('chapter_hits','update'),('chapter_hits','delete'),
 ('chapter_versions','insert'),('chapter_versions','update'),('chapter_versions','delete'),
 ('draft_collaborators','insert'),('draft_collaborators','update'),('draft_collaborators','delete'),
 ('contribution_reviews','update'),('contribution_reviews','delete'),('kudos','update'),('post_likes','update'),('post_poll_votes','update')) v(tbl,op)
 loop
  if has_table_privilege('authenticated','public.'||rec.tbl,rec.op) then raise exception 'Unused auth grant remains: % %',rec.tbl,rec.op;end if;checks:=checks+1;
 end loop;
 if checks<>18 then raise exception 'Unexpected count: %',checks;end if;
 for rec in select * from (values
 ('chapter_hits','select'),('chapter_versions','select'),('draft_collaborators','select'),
 ('contribution_reviews','select'),('work_contributions','select'),('kudos','insert'),('kudos','delete'),
 ('post_likes','insert'),('post_likes','delete'),('post_poll_votes','select'),('post_poll_options','select'),
 ('reports','select'),('draft_inline_comments','select')) v(tbl,op)
 loop
  if rec.tbl='kudos' and rec.op in ('insert','delete') and to_regclass('public.nova_kudos_notification_pair_idx') is not null then
   if has_table_privilege('authenticated','public.kudos',rec.op) then raise exception 'New RPC-only kudos grant remains';end if;
  elsif rec.tbl='post_likes' and rec.op in ('insert','delete') and not has_table_privilege('authenticated','public.community_posts','insert') then
   if has_table_privilege('authenticated','public.post_likes',rec.op) then raise exception 'New RPC-only post likes grant remains';end if;
  elsif not has_table_privilege('authenticated','public.'||rec.tbl,rec.op) then raise exception 'Authorized feature grant removed: % %',rec.tbl,rec.op;end if;
 end loop;
 if not has_column_privilege('authenticated','public.post_comments','body','insert') or not has_column_privilege('authenticated','public.post_comments','body','update') then raise exception 'Authorized comment body grant removed';end if;
end $$;
