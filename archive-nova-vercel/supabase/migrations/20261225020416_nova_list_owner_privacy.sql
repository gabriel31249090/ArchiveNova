-- List metadata/owner identity and membership must follow the same block
-- and active-profile rules as the public profile. Keep deliberate own reads
-- and membership removal, public anonymous semantics, and unlisted links.
create function nova_security.can_read_list_owner(target_owner uuid,target_visibility text)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
 select target_owner is not null and (
   target_owner=auth.uid()
   or (target_visibility in ('PUBLIC','UNLISTED')
      and exists(select 1 from public.profiles p where p.id=target_owner and p.status='ACTIVE')
      and nova_profile_media.can_see_identity(target_owner))
 )
$$;
revoke all on function nova_security.can_read_list_owner(uuid,text) from public,anon,authenticated,service_role;
grant execute on function nova_security.can_read_list_owner(uuid,text) to anon,authenticated;
alter policy series_read on public.series using(nova_security.can_read_list_owner(owner_id,visibility));
alter policy collections_read on public.collections using(nova_security.can_read_list_owner(owner_id,visibility));
alter policy shelves_read on public.shelves using(nova_security.can_read_list_owner(owner_id,visibility));

-- These three definer RPCs previously bypassed the parent-list SELECT policies.
-- Their card view already filters each work by can_read_work; retain order and
-- per-viewer access but also authorize the list owner before returning metadata.
create or replace function public.get_series(target_series uuid)
returns jsonb
language sql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
  select jsonb_build_object(
    'series',jsonb_build_object(
      'id',s.id,'title',s.title,'summary',s.summary,'visibility',s.visibility,
      'owner_id',s.owner_id,'owner_username',p.username::text,
      'owner_display_name',coalesce(p.display_name,p.username::text),
      'subscribed',exists(
        select 1 from public.series_subscriptions ss
        where ss.series_id=s.id and ss.user_id=auth.uid()
      )
    ),
    'works',coalesce((
      select jsonb_agg(to_jsonb(wc)||jsonb_build_object('series_position',sw.position) order by sw.position)
      from public.series_works sw
      join public.public_work_cards wc on wc.id=sw.work_id
      where sw.series_id=s.id
    ),'[]'::jsonb)
  )
  from public.series s
  join public.profiles p on p.id=s.owner_id
  where s.id=target_series
    and nova_security.can_read_list_owner(s.owner_id,s.visibility);
$$;

create or replace function public.get_collection(target_collection uuid)
returns jsonb
language sql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
  select jsonb_build_object(
    'collection',jsonb_build_object(
      'id',c.id,'name',c.name,'slug',c.slug,'description',c.description,'visibility',c.visibility,
      'owner_id',c.owner_id,'owner_username',p.username::text,
      'owner_display_name',coalesce(p.display_name,p.username::text)
    ),
    'works',coalesce((
      select jsonb_agg(to_jsonb(wc) order by cw.created_at desc)
      from public.collection_works cw
      join public.public_work_cards wc on wc.id=cw.work_id
      where cw.collection_id=c.id
    ),'[]'::jsonb)
  )
  from public.collections c
  join public.profiles p on p.id=c.owner_id
  where c.id=target_collection
    and nova_security.can_read_list_owner(c.owner_id,c.visibility);
$$;

create or replace function public.get_shelf(target_shelf uuid)
returns jsonb
language sql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
  select jsonb_build_object(
    'shelf',jsonb_build_object(
      'id',s.id,'name',s.name,'slug',s.slug,'description',s.description,'visibility',s.visibility,
      'owner_id',s.owner_id,'owner_username',p.username::text,
      'owner_display_name',coalesce(p.display_name,p.username::text)
    ),
    'works',coalesce((
      select jsonb_agg(to_jsonb(wc) order by si.position,si.created_at)
      from public.shelf_items si
      join public.public_work_cards wc on wc.id=si.work_id
      where si.shelf_id=s.id
    ),'[]'::jsonb)
  )
  from public.shelves s
  join public.profiles p on p.id=s.owner_id
  where s.id=target_shelf
    and nova_security.can_read_list_owner(s.owner_id,s.visibility);
$$;

-- Public profile previews also must not count inaccessible associations.
create or replace function public.get_public_profile(profile_username text)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth,pg_temp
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
      'avatar_url',nova_profile_media.legacy_media_url(target.id,'avatar'),
      'banner_url',nova_profile_media.legacy_media_url(target.id,'banner'),
      'website_url',target.website_url,
      'location',target.location,
      'favorite_fandoms',target.favorite_fandoms,
      'featured_work_id',case when exists(select 1 from public.works fw
        where fw.id=target.featured_work_id and fw.creator_id=target.id and fw.deleted_at is null
          and fw.visibility='PUBLIC' and fw.status<>'DRAFT' and public.can_read_work(fw.id))
        then target.featured_work_id else null end,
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
      where wc.id=target.featured_work_id and wc.creator_id=target.id
        and public.can_read_work(wc.id)
        and wc.visibility='PUBLIC'
        and wc.status<>'DRAFT'
      limit 1
    ),
    'series',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'title',s.title,'summary',s.summary,'slug',s.id::text,'updated_at',s.updated_at,
        'work_count',(select count(*) from public.series_works sw where sw.series_id=s.id and public.can_read_work(sw.work_id))
      ) order by s.updated_at desc)
      from public.series s
      where s.owner_id=target.id and s.visibility='PUBLIC'
    ),'[]'::jsonb),
    'collections',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',c.id,'name',c.name,'description',c.description,'slug',c.slug,'updated_at',c.updated_at,
        'work_count',(select count(*) from public.collection_works cw where cw.collection_id=c.id and public.can_read_work(cw.work_id))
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
    and w.status<>'DRAFT'
    and public.can_read_work(w.id);

  return result;
end;
$$;
