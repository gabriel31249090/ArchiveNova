-- Recommendations may use only currently readable history/interests; the
-- home resume link follows the same published chapter check as Reader Pro.
create view nova_security.viewer_readable_work_ids with (security_invoker=true) as
 select w.id from public.works w join public.profiles p on p.id=w.creator_id
 where w.deleted_at is null and public.can_read_work(w.id)
 and nova_profile_media.can_see_identity(w.creator_id)
 and (w.creator_id=auth.uid() or (
  p.status='ACTIVE' and w.status<>'DRAFT'
  and (w.visibility in ('PUBLIC','UNLISTED') or (w.visibility='REGISTERED' and auth.uid() is not null))
  and (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'))
 ));
revoke all on nova_security.viewer_readable_work_ids from public,anon,authenticated,service_role;

create view nova_security.viewer_readable_history with (security_invoker=true) as
 select h.* from public.reading_history h
 where h.user_id=auth.uid() and exists(select 1 from nova_security.viewer_readable_work_ids d where d.id=h.work_id)
 and (h.chapter_id is null or exists(select 1 from public.chapters ch where ch.id=h.chapter_id and ch.work_id=h.work_id and ch.status='PUBLISHED'));
revoke all on nova_security.viewer_readable_history from public,anon,authenticated,service_role;

create or replace function public.discovery_feed(
  feed_mode text default 'RECOMMENDED',
  limit_count integer default 24,
  offset_count integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
declare
  uid uuid:=auth.uid();
  mode text:=upper(coalesce(feed_mode,'RECOMMENDED'));
  result jsonb;
begin
  if mode='RECENT' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'work',to_jsonb(x)||jsonb_build_object(
        'bookmarked',uid is not null and exists(select 1 from public.bookmarks b where b.user_id=uid and b.work_id=x.id)
      ),
      'reason','Recém-publicada',
      'reason_code','RECENT'
    ) order by x.published_at desc),'[]'::jsonb)
    into result
    from (
      select wc.*
      from public.public_work_cards wc
      where wc.visibility='PUBLIC' and wc.status<>'DRAFT'
        and wc.published_at is not null
        and exists(select 1 from nova_security.discoverable_work_ids d where d.id=wc.id)
      order by wc.published_at desc
      limit greatest(1,least(limit_count,50))
      offset greatest(0,offset_count)
    ) x;
    return result;
  end if;

  if mode='FOLLOWING' and uid is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'work',to_jsonb(x)||jsonb_build_object(
        'bookmarked',exists(select 1 from public.bookmarks b where b.user_id=uid and b.work_id=x.id)
      ),
      'reason','De um autor que você segue',
      'reason_code','FOLLOWING'
    ) order by x.updated_at desc),'[]'::jsonb)
    into result
    from (
      select wc.*
      from public.public_work_cards wc
      where wc.visibility='PUBLIC' and wc.status<>'DRAFT'
        and exists(select 1 from nova_security.discoverable_work_ids d where d.id=wc.id)
        and exists(
          select 1 from public.user_subscriptions us
          where us.subscriber_id=uid and us.author_id=wc.creator_id
        )
      order by wc.updated_at desc
      limit greatest(1,least(limit_count,50))
      offset greatest(0,offset_count)
    ) x;
    return result;
  end if;

  with interest_sources_raw as (
    select b.work_id,3::numeric weight from public.bookmarks b where b.user_id=uid
    union all
    select le.work_id,
      case le.state when 'FAVORITE' then 4 when 'COMPLETED' then 2.5 when 'READING' then 2 else 1 end
    from public.library_entries le where le.user_id=uid
    union all
    select rh.work_id,1.5::numeric from nova_security.viewer_readable_history rh
  ), interest_sources as materialized(
    select i.work_id,i.weight from interest_sources_raw i
    join nova_security.viewer_readable_work_ids w on w.id=i.work_id
  ),
  interest_tags as (
    select wt.tag_id,sum(i.weight) weight
    from public.work_tags wt
    join interest_sources i on i.work_id=wt.work_id
    group by wt.tag_id
  ),
  interest_fandoms as (
    select wf.fandom_id,sum(i.weight) weight
    from public.work_fandoms wf
    join interest_sources i on i.work_id=wf.work_id
    group by wf.fandom_id
  ),
  scored as (
    select wc.*,
      (
        case when uid is not null and exists(
          select 1 from public.user_subscriptions us
          where us.subscriber_id=uid and us.author_id=wc.creator_id
        ) then 95 else 0 end
        + coalesce((
          select sum(it.weight)*10
          from public.work_tags wt
          join interest_tags it on it.tag_id=wt.tag_id
          where wt.work_id=wc.id
        ),0)
        + coalesce((
          select sum(ifd.weight)*14
          from public.work_fandoms wf
          join interest_fandoms ifd on ifd.fandom_id=wf.fandom_id
          where wf.work_id=wc.id
        ),0)
        + ln(1+greatest(wc.kudos_count,0))*2.2
        + ln(1+greatest(wc.bookmarks_count,0))*2.5
        + ln(1+greatest(wc.comments_count,0))*1.4
        + greatest(0,24-extract(epoch from (now()-coalesce(wc.published_at,wc.updated_at)))/86400)::numeric
        + case
            when wc.hits_count<100 and wc.kudos_count<20 then 9
            when wc.hits_count<500 then 4
            else 0
          end
      ) score,
      case
        when uid is not null and exists(
          select 1 from public.user_subscriptions us
          where us.subscriber_id=uid and us.author_id=wc.creator_id
        ) then 'De um autor que você segue'
        when exists(
          select 1 from public.work_fandoms wf
          join interest_fandoms ifd on ifd.fandom_id=wf.fandom_id
          where wf.work_id=wc.id
        ) then 'De um fandom que aparece nas suas leituras'
        when exists(
          select 1 from public.work_tags wt
          join interest_tags it on it.tag_id=wt.tag_id
          where wt.work_id=wc.id
        ) then 'Combina com tags que você costuma ler'
        when wc.hits_count<100 and wc.kudos_count<20 then 'Uma descoberta fora do óbvio'
        else 'Em destaque no arquivo'
      end reason,
      case
        when uid is not null and exists(
          select 1 from public.user_subscriptions us
          where us.subscriber_id=uid and us.author_id=wc.creator_id
        ) then 'FOLLOWING'
        when exists(
          select 1 from public.work_fandoms wf
          join interest_fandoms ifd on ifd.fandom_id=wf.fandom_id
          where wf.work_id=wc.id
        ) then 'FANDOM'
        when exists(
          select 1 from public.work_tags wt
          join interest_tags it on it.tag_id=wt.tag_id
          where wt.work_id=wc.id
        ) then 'TAG'
        when wc.hits_count<100 and wc.kudos_count<20 then 'DISCOVERY'
        else 'COMMUNITY'
      end reason_code
    from public.public_work_cards wc
    where wc.visibility='PUBLIC' and wc.status<>'DRAFT'
      and exists(select 1 from nova_security.discoverable_work_ids d where d.id=wc.id)
      and (
        uid is null
        or not exists(
          select 1 from nova_security.viewer_readable_history rh
          where rh.work_id=wc.id and rh.last_read_at>=now()-interval '30 days'
        )
      )
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'work',(to_jsonb(x)-'score'-'reason'-'reason_code')||jsonb_build_object(
      'bookmarked',uid is not null and exists(select 1 from public.bookmarks b where b.user_id=uid and b.work_id=x.id)
    ),
    'reason',x.reason,
    'reason_code',x.reason_code
  ) order by x.score desc,x.updated_at desc),'[]'::jsonb)
  into result
  from (
    select *
    from scored
    order by score desc,updated_at desc
    limit greatest(1,least(limit_count,50))
    offset greatest(0,offset_count)
  ) x;

  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Personalized home
-- -----------------------------------------------------------------------------

create or replace function public.personalized_home(limit_count integer default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
declare
  uid uuid:=auth.uid();
  lim integer:=greatest(3,least(coalesce(limit_count,8),16));
  result jsonb;
begin
  select jsonb_build_object(
    'viewer',jsonb_build_object(
      'authenticated',uid is not null,
      'library_count',case when uid is null then 0 else (select count(*) from public.library_entries le where le.user_id=uid and exists(select 1 from nova_security.viewer_readable_work_ids d where d.id=le.work_id)) end,
      'unread_notifications',case when uid is null then 0 else (select count(*) from public.notifications n where n.user_id=uid and n.read_at is null) end
    ),
    'stats',public.platform_stats(),
    'continue_reading',case when uid is null then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(x) order by x.last_read_at desc)
      from (
        select wc.*,rh.chapter_id last_chapter_id,rh.progress_percent progress,rh.last_read_at
        from nova_security.viewer_readable_history rh
        join public.public_work_cards wc on wc.id=rh.work_id
        where rh.user_id=uid
          and rh.completed=false
          and public.can_read_work(wc.id)
        order by rh.last_read_at desc
        limit lim
      ) x
    ),'[]'::jsonb) end,
    'recommended',public.discovery_feed('RECOMMENDED',lim,0),
    'following',case when uid is null then '[]'::jsonb else public.discovery_feed('FOLLOWING',lim,0) end,
    'recent',public.discovery_feed('RECENT',lim,0),
    'fandoms',coalesce((
      select jsonb_agg(to_jsonb(f))
      from public.active_fandoms(lim) f
    ),'[]'::jsonb)
  )
  into result;

  return result;
end;
$$;


revoke all on function public.discovery_feed(text,integer,integer),public.personalized_home(integer) from public,anon,authenticated,service_role;
grant execute on function public.discovery_feed(text,integer,integer),public.personalized_home(integer) to anon,authenticated;
