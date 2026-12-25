-- The public contribution calendar must not reveal hidden activity counts.
-- Keep the author's own calendar, and count only discoverable published work
-- and posts actually visible to another viewer. Blocked/inactive identities
-- get an empty array, rather than a distinguisher or activity history.
create or replace function public.profile_contribution_calendar(profile_username text)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
declare target uuid; actor uuid:=auth.uid(); own boolean;
begin
 select p.id into target from public.profiles p
 where p.username=btrim(profile_username) and p.status='ACTIVE'
 and nova_profile_media.can_see_identity(p.id);
 if target is null then return '[]'::jsonb;end if;
 own:=coalesce(actor=target,false);
 return coalesce((
  with relevant_ids as (
    select w.id from public.works w where w.creator_id=target
    union
    select c.work_id from public.work_contributions c where c.contributor_id=target and c.status='ACCEPTED'
      and coalesce(c.merged_at,c.updated_at)>=current_date-364
  ), visible_works as (
    select w.id,w.creator_id from relevant_ids r join public.works w on w.id=r.id join public.profiles p on p.id=w.creator_id
    where w.deleted_at is null
      and public.can_read_work(w.id)
      and (own or (w.visibility='PUBLIC' and w.status<>'DRAFT' and p.status='ACTIVE' and nova_profile_media.can_see_identity(w.creator_id)))
  ), events as (
    select date(coalesce(c.merged_at,c.updated_at)) as day,3 as points
       from public.work_contributions c join visible_works w on w.id=c.work_id
       where c.contributor_id=target and c.status='ACCEPTED' and coalesce(c.merged_at,c.updated_at)>=current_date-364
       and coalesce(c.merged_at,c.updated_at)<=now()
    union all
    select date(cp.created_at),1
       from public.community_posts cp
       where cp.author_id=target and cp.deleted_at is null and cp.created_at>=current_date-364 and cp.created_at<=now()
       and public.can_read_post(cp.id)
       and (own or cp.visibility='PUBLIC' or
         (cp.visibility='FOLLOWERS' and actor is not null and exists(select 1 from public.user_subscriptions us where us.subscriber_id=actor and us.author_id=target)))
    union all
    select date(ch.published_at),1 from public.chapters ch join visible_works w on w.id=ch.work_id
       where w.creator_id=target and ch.status='PUBLISHED' and ch.published_at>=current_date-364 and ch.published_at<=now()
  ), days as (
    select g::date as day from generate_series(current_date-364,current_date,'1 day'::interval) g
  ), daily as (
    select d.day,coalesce(sum(e.points),0)::bigint as count from days d left join events e on e.day=d.day group by d.day order by d.day
  )
  select jsonb_agg(jsonb_build_object('date',daily.day,'count',daily.count) order by daily.day) from daily
 ),'[]'::jsonb);
end $$;
revoke all on function public.profile_contribution_calendar(text) from public,anon,authenticated,service_role;
grant execute on function public.profile_contribution_calendar(text) to anon,authenticated;

-- Optional public support links/payment details must follow the same
-- visibility as the author's actual profile. Owner settings remain readable
-- even when disabled or suspended so the owner can remove their information.
alter policy creator_support_public_read on public.creator_support_profiles using(
 user_id=(select auth.uid()) or
 (enabled and exists(select 1 from public.profiles p where p.id=user_id and p.status='ACTIVE') and nova_profile_media.can_see_identity(user_id))
);
