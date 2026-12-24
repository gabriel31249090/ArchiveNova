-- Preserve RLS and private subscription grants while allowing anonymous reading.
create or replace function public.get_work_detail(target_work uuid)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  work_json jsonb;
  chapters_json jsonb;
begin
  select to_jsonb(wc) || jsonb_build_object(
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'position',sw.position) order by sw.position)
      from public.series_works sw
      join public.series s on s.id=sw.series_id
      where sw.work_id=wc.id
        and (s.visibility in ('PUBLIC','UNLISTED') or s.owner_id=auth.uid())
    ), '[]'::jsonb)
  )
  into work_json
  from public.public_work_cards wc
  where wc.id=target_work;

  if work_json is null then raise exception 'WORK_NOT_FOUND' using errcode='P0002'; end if;

  -- Anonymous readers must not need SELECT privileges on private subscriptions.
  if auth.uid() is null then
    work_json := work_json || jsonb_build_object('kudosed',false,'bookmarked',false,'subscribed',false);
  else
    work_json := work_json || jsonb_build_object(
      'kudosed', exists(select 1 from public.kudos k where k.work_id=target_work and k.user_id=auth.uid()),
      'bookmarked', exists(select 1 from public.bookmarks b where b.work_id=target_work and b.user_id=auth.uid()),
      'subscribed', exists(select 1 from public.work_subscriptions sub where sub.work_id=target_work and sub.user_id=auth.uid())
    );
  end if;


  select coalesce(jsonb_agg(to_jsonb(c) order by c.chapter_number), '[]'::jsonb)
  into chapters_json
  from public.chapters c
  where c.work_id=target_work
    and (c.status='PUBLISHED' or exists(select 1 from public.works w where w.id=target_work and w.creator_id=auth.uid()));

  return jsonb_build_object('work',work_json,'chapters',chapters_json);
end;
$$;


-- The actual series table has no slug column; routes already use its UUID.
create or replace function public.get_public_profile(profile_username text)
returns jsonb
language plpgsql
stable
security definer
set search_path=public,auth,pg_temp
as $$
declare
  target public.profiles%rowtype;
  viewer uuid:=auth.uid();
  result jsonb;
begin
  select * into target
  from public.profiles p
  where p.username=btrim(profile_username)
    and p.status='ACTIVE'
  limit 1;

  if target.id is null then raise exception 'PROFILE_NOT_FOUND' using errcode='P0002'; end if;

  if viewer is not null and viewer<>target.id and exists(
    select 1 from public.user_blocks b
    where (b.blocker_id=viewer and b.blocked_id=target.id)
       or (b.blocker_id=target.id and b.blocked_id=viewer)
  ) then
    raise exception 'PROFILE_BLOCKED' using errcode='42501';
  end if;

  select jsonb_build_object(
    'profile',jsonb_build_object(
      'id',target.id,
      'username',target.username::text,
      'display_name',target.display_name,
      'bio',target.bio,
      'role',target.role,
      'avatar_url',target.avatar_url,
      'banner_url',target.banner_url,
      'website_url',target.website_url,
      'location',target.location,
      'favorite_fandoms',target.favorite_fandoms,
      'featured_work_id',target.featured_work_id,
      'created_at',target.created_at
    ),
    'stats',jsonb_build_object(
      'works',count(*) filter(where w.id is not null),
      'words',coalesce(sum(w.word_count),0),
      'hits',coalesce(sum(w.hits_count),0),
      'kudos',coalesce(sum(w.kudos_count),0),
      'followers',(select count(*) from public.user_subscriptions us where us.author_id=target.id),
      'following',(select count(*) from public.user_subscriptions us where us.subscriber_id=target.id)
    ),
    'viewer',jsonb_build_object(
      'is_self',viewer=target.id,
      'following',viewer is not null and exists(
        select 1 from public.user_subscriptions us
        where us.subscriber_id=viewer and us.author_id=target.id
      ),
      'blocked',viewer is not null and exists(
        select 1 from public.user_blocks ub
        where ub.blocker_id=viewer and ub.blocked_id=target.id
      )
    ),
    'works',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.updated_at desc)
      from (
        select wc.*
        from public.public_work_cards wc
        where wc.creator_id=target.id
          and wc.visibility='PUBLIC'
          and wc.status<>'DRAFT'
        order by wc.updated_at desc
      ) x
    ),'[]'::jsonb),
    'featured_work',(
      select to_jsonb(wc)
      from public.public_work_cards wc
      where wc.id=target.featured_work_id
        and wc.visibility='PUBLIC'
        and wc.status<>'DRAFT'
      limit 1
    ),
    'series',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'summary',s.summary,'slug',s.id::text,'updated_at',s.updated_at,
        'work_count',(select count(*) from public.series_works sw where sw.series_id=s.id)
      ) order by s.updated_at desc)
      from public.series s
      where s.owner_id=target.id and s.visibility='PUBLIC'
    ),'[]'::jsonb),
    'collections',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',c.id,'name',c.name,'description',c.description,'slug',c.slug,'updated_at',c.updated_at,
        'work_count',(select count(*) from public.collection_works cw where cw.collection_id=c.id)
      ) order by c.updated_at desc)
      from public.collections c
      where c.owner_id=target.id and c.visibility='PUBLIC'
    ),'[]'::jsonb)
  )
  into result
  from public.works w
  where w.creator_id=target.id
    and w.deleted_at is null
    and w.visibility='PUBLIC'
    and w.status<>'DRAFT';

  return result;
end;
$$;

