-- Supabase QA default table grants left 45 privileges to anon even though none
-- had a corresponding anon/public RLS policy. Revoke explicitly, keeping
-- every existing authenticated grant and legitimate public SELECT policy.
revoke select,insert,update,delete on public.chapter_hits,public.chapter_versions,
  public.draft_chapters,public.draft_collaborators,public.draft_inline_comments,public.drafts,
  public.library_entries,public.notification_preferences,public.saved_searches from anon;
revoke select on public.rate_limit_events,public.support_ticket_messages,public.support_tickets from anon;
revoke insert,update,delete on public.shelf_items,public.shelves from anon;
