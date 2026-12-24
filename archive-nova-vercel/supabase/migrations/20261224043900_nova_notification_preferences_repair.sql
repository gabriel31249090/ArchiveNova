-- The later reconciliation referred to nonexistent work_updates and beta_reader columns.
-- That caused the notification trigger to fail even when another CASE branch was selected,
-- rolling back follows/comments/etc. Preserve the existing settings and UI column names.
create or replace function public.filter_notification_preferences()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare allowed boolean;
begin
 select case
   when new.type='KUDOS' then np.kudos
   when new.type='COMMENT' then np.comments
   when new.type='COMMENT_REPLY' then np.replies
   when new.type='NEW_FOLLOWER' then np.follows
   when new.type='NEW_CHAPTER' then np.chapters
   when new.type='BETA_READER_INVITE' or new.type like '%CONTRIB%' or new.type like '%COLLAB%' then np.collaborations
   when new.type like '%MODERAT%' or new.type like '%REPORT%' then np.moderation
   else true
 end into allowed from public.notification_preferences np where np.user_id=new.user_id;
 if coalesce(allowed,true)=false then return null; end if;
 return new;
end; $$;
revoke all on function public.filter_notification_preferences() from public,anon,authenticated,service_role;
