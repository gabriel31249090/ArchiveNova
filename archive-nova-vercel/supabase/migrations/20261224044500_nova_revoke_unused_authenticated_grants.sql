-- Remove 18 authenticated privileges without any matching RLS policy.
-- Existing legitimate reads/writes and SECURITY DEFINER RPCs remain unchanged.
revoke delete on public.ad_requests,public.post_comments,public.reports,public.work_contributions from authenticated;
revoke insert,update,delete on public.chapter_hits,public.chapter_versions,public.draft_collaborators from authenticated;
revoke update,delete on public.contribution_reviews from authenticated;
revoke update on public.kudos,public.post_likes,public.post_poll_votes from authenticated;
