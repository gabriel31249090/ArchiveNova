-- Harden public legacy profile payloads and direct column access. Stage with
-- the matching owner-settings client; no hosted change before QA/rollback.
-- Raw external links and the private featured-work selection are retained,
-- but only the account itself can read them via the no-target settings RPC.
revoke select on public.profiles from public,anon,authenticated;
revoke select(avatar_url,banner_url,featured_work_id) on public.profiles from public,anon,authenticated;
grant select(id,username,display_name,bio,role,status,created_at,updated_at,website_url,location,favorite_fandoms)
 on public.profiles to anon,authenticated;

-- A signed-in viewer must not read either direction of a blocked identity
-- through ordinary profile discovery or direct SELECT. The helper bypasses
-- user_blocks RLS only to test the viewer's own pair; no block list exposed.
create function nova_profile_media.can_see_identity(target uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
 select target is not null and (
  auth.uid() is null or target=auth.uid() or not exists(
   select 1 from public.user_blocks b where
    (b.blocker_id=auth.uid() and b.blocked_id=target)
    or (b.blocker_id=target and b.blocked_id=auth.uid())
  )
 )
$$;
revoke all on function nova_profile_media.can_see_identity(uuid) from public,anon,authenticated,service_role;
grant execute on function nova_profile_media.can_see_identity(uuid) to anon,authenticated;

alter policy profiles_public_read on public.profiles using(
 id=(select auth.uid()) or
 ((status='ACTIVE' or (select public.is_staff())) and nova_profile_media.can_see_identity(id))
);

-- Owner-only settings payload, including stored hidden fallback links and
-- a private/draft featured selection. No caller-supplied target account.
create function public.nova_get_my_profile_settings()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare actor uuid:=auth.uid();result jsonb;
begin
 if actor is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select jsonb_build_object(
  'id',p.id,'username',p.username::text,'display_name',p.display_name,'bio',p.bio,
  'avatar_url',p.avatar_url,'banner_url',p.banner_url,'website_url',p.website_url,
  'location',p.location,'favorite_fandoms',p.favorite_fandoms,'featured_work_id',p.featured_work_id
 ) into result from public.profiles p where p.id=actor;
 if result is null then raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 return result;
end $$;
revoke all on function public.nova_get_my_profile_settings() from public,anon,authenticated,service_role;
grant execute on function public.nova_get_my_profile_settings() to authenticated;

-- Only public RPC owners call this private invoker helper. The same kind-
-- specific lock and bidirectional block gate protect legacy and normalized
-- media. A stored historical fallback is not public while a normalized
-- asset occupies that kind (even if a particular client disables previews).
create function nova_profile_media.legacy_media_url(target uuid,target_kind text)
returns text language sql stable security invoker
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
 select case when nova_profile_media.can_view(p.id,target_kind)
  and not exists(select 1 from public.profile_media_assets a where a.owner_id=p.id and a.kind=target_kind)
  then case target_kind when 'avatar' then p.avatar_url when 'banner' then p.banner_url else null end
  else null end
 from public.profiles p where p.id=target
$$;
revoke all on function nova_profile_media.legacy_media_url(uuid,text) from public,anon,authenticated,service_role;

-- Recreate the three effective public payloads with media masking only.
create or replace function public.search_suggestions(
  search_text text,
  limit_count integer default 6
)
returns jsonb
language sql
stable
security definer
set search_path=pg_catalog,public,auth,pg_temp
as $$
  with params as (
    select btrim(coalesce(search_text,'')) q,
           greatest(1,least(coalesce(limit_count,6),12)) lim
  )
  select case when (select char_length(q) from params)<2 then
    jsonb_build_object('works','[]'::jsonb,'authors','[]'::jsonb,'fandoms','[]'::jsonb,'tags','[]'::jsonb)
  else jsonb_build_object(
    'works',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.rank_score desc,x.title)
      from (
        select wc.id,wc.title,wc.author_username,wc.author_display_name,wc.fandoms,
          (
            case when lower(wc.title)=lower(p.q) then 100
                 when wc.title ilike p.q||'%' then 70 else 30 end
            + least(wc.kudos_count,200)/20.0
          ) rank_score
        from public.public_work_cards wc
        cross join params p
        where wc.visibility='PUBLIC' and wc.status<>'DRAFT'
          and public.can_read_work(wc.id)
          and (
            wc.title ilike '%'||p.q||'%'
            or wc.author_username ilike '%'||p.q||'%'
            or exists(select 1 from unnest(wc.fandoms) f where f ilike '%'||p.q||'%')
            or exists(select 1 from unnest(wc.tags) t where t ilike '%'||p.q||'%')
          )
        order by rank_score desc,wc.updated_at desc
        limit (select lim from params)
      ) x
    ),'[]'::jsonb),
    'authors',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.followers desc,x.username)
      from (
        select p.id,p.username::text username,coalesce(p.display_name,p.username::text) display_name,nova_profile_media.legacy_media_url(p.id,'avatar') avatar_url,
          (select count(*) from public.user_subscriptions us where us.author_id=p.id) followers
        from public.profiles p
        cross join params prm
        where p.status='ACTIVE' and nova_profile_media.can_see_identity(p.id)
          and (p.username::text ilike '%'||prm.q||'%' or coalesce(p.display_name,'') ilike '%'||prm.q||'%')
        order by followers desc,p.updated_at desc
        limit (select lim from params)
      ) x
    ),'[]'::jsonb),
    'fandoms',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name)
      from (
        select f.id,f.name::text name,f.slug,
          count(distinct w.id) work_count
        from public.fandoms f
        join public.work_fandoms wf on wf.fandom_id=f.id
        join public.works w on w.id=wf.work_id
        cross join params p
        where f.name::text ilike '%'||p.q||'%'
          and w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT'
        group by f.id,f.name,f.slug
        order by work_count desc,f.name
        limit (select lim from params)
      ) x
    ),'[]'::jsonb),
    'tags',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name)
      from (
        select t.id,t.name::text name,t.slug,t.type,
          count(distinct w.id) work_count
        from public.tags t
        join public.work_tags wt on wt.tag_id=t.id
        join public.works w on w.id=wt.work_id
        cross join params p
        where t.name::text ilike '%'||p.q||'%'
          and w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT'
        group by t.id,t.name,t.slug,t.type
        order by work_count desc,t.name
        limit (select lim from params)
      ) x
    ),'[]'::jsonb)
  ) end;
$$;

create or replace function public.get_taxonomy_page(
  target_slug text,
  target_kind text default 'FANDOM'
)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth,pg_temp
as $$
declare
  kind text:=upper(coalesce(target_kind,'FANDOM'));
  result jsonb;
begin
  if kind='FANDOM' then
    select jsonb_build_object(
      'taxonomy',jsonb_build_object(
        'id',f.id,'name',f.name::text,'slug',f.slug,'description',f.description,'kind','FANDOM'
      ),
      'stats',jsonb_build_object(
        'works',(select count(distinct wf2.work_id) from public.work_fandoms wf2 join public.works w2 on w2.id=wf2.work_id where wf2.fandom_id=f.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null),
        'words',(select coalesce(sum(w2.word_count),0) from public.work_fandoms wf2 join public.works w2 on w2.id=wf2.work_id where wf2.fandom_id=f.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null),
        'kudos',(select coalesce(sum(w2.kudos_count),0) from public.work_fandoms wf2 join public.works w2 on w2.id=wf2.work_id where wf2.fandom_id=f.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null),
        'authors',(select count(distinct w2.creator_id) from public.work_fandoms wf2 join public.works w2 on w2.id=wf2.work_id where wf2.fandom_id=f.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null)
      ),
      'works',coalesce((
        select jsonb_agg(to_jsonb(wc) order by wc.updated_at desc)
        from public.work_fandoms wf
        join public.public_work_cards wc on wc.id=wf.work_id
        where wf.fandom_id=f.id and wc.visibility='PUBLIC' and wc.status<>'DRAFT'
      ),'[]'::jsonb),
      'related',coalesce((
        select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name)
        from (
          select t.id,t.name::text name,t.slug,t.type,count(distinct wt.work_id) work_count
          from public.work_fandoms wf
          join public.work_tags wt on wt.work_id=wf.work_id
          join public.tags t on t.id=wt.tag_id
          where wf.fandom_id=f.id
          group by t.id,t.name,t.slug,t.type
          order by work_count desc,t.name
          limit 16
        ) x
      ),'[]'::jsonb),
      'authors',coalesce((
        select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.display_name)
        from (
          select p.id,p.username::text username,coalesce(p.display_name,p.username::text) display_name,nova_profile_media.legacy_media_url(p.id,'avatar') avatar_url,
            count(distinct w.id) work_count
          from public.work_fandoms wf
          join public.works w on w.id=wf.work_id
          join public.profiles p on p.id=w.creator_id
          where wf.fandom_id=f.id
            and w.visibility='PUBLIC' and w.status<>'DRAFT' and w.deleted_at is null
            and p.status='ACTIVE' and nova_profile_media.can_see_identity(p.id)
            and public.can_read_work(w.id)
          group by p.id,p.username,p.display_name
          order by work_count desc,p.updated_at desc
          limit 10
        ) x
      ),'[]'::jsonb)
    )
    into result
    from public.fandoms f
    where f.slug=target_slug;
  else
    select jsonb_build_object(
      'taxonomy',jsonb_build_object(
        'id',t.id,'name',t.name::text,'slug',t.slug,'description',t.description,'kind',t.type
      ),
      'stats',jsonb_build_object(
        'works',(select count(distinct wt2.work_id) from public.work_tags wt2 join public.works w2 on w2.id=wt2.work_id where wt2.tag_id=t.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null),
        'words',(select coalesce(sum(w2.word_count),0) from public.work_tags wt2 join public.works w2 on w2.id=wt2.work_id where wt2.tag_id=t.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null),
        'kudos',(select coalesce(sum(w2.kudos_count),0) from public.work_tags wt2 join public.works w2 on w2.id=wt2.work_id where wt2.tag_id=t.id and w2.visibility='PUBLIC' and w2.status<>'DRAFT' and w2.deleted_at is null)
      ),
      'works',coalesce((
        select jsonb_agg(to_jsonb(wc) order by wc.updated_at desc)
        from public.work_tags wt
        join public.public_work_cards wc on wc.id=wt.work_id
        where wt.tag_id=t.id and wc.visibility='PUBLIC' and wc.status<>'DRAFT'
      ),'[]'::jsonb),
      'related',coalesce((
        select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name)
        from (
          select t2.id,t2.name::text name,t2.slug,t2.type,count(distinct wt2.work_id) work_count
          from public.work_tags source
          join public.work_tags wt2 on wt2.work_id=source.work_id and wt2.tag_id<>source.tag_id
          join public.tags t2 on t2.id=wt2.tag_id
          where source.tag_id=t.id
          group by t2.id,t2.name,t2.slug,t2.type
          order by work_count desc,t2.name
          limit 16
        ) x
      ),'[]'::jsonb),
      'fandoms',coalesce((
        select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name)
        from (
          select f.id,f.name::text name,f.slug,count(distinct wf.work_id) work_count
          from public.work_tags source
          join public.work_fandoms wf on wf.work_id=source.work_id
          join public.fandoms f on f.id=wf.fandom_id
          where source.tag_id=t.id
          group by f.id,f.name,f.slug
          order by work_count desc,f.name
          limit 12
        ) x
      ),'[]'::jsonb)
    )
    into result
    from public.tags t
    where t.slug=target_slug and (kind='TAG' or t.type=kind);
  end if;

  if result is null then raise exception 'TAXONOMY_NOT_FOUND' using errcode='P0002'; end if;
  return result;
end;
$$;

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
    and w.status<>'DRAFT'
    and public.can_read_work(w.id);

  return result;
end;
$$;

-- Preserve anonymous/public application access to deliberately public
-- payloads; raw legacy media and private featured IDs stay owner-only.
revoke execute on function public.search_suggestions(text,integer) from public;
revoke execute on function public.get_taxonomy_page(text,text) from public;
revoke execute on function public.get_public_profile(text) from public;
grant execute on function public.search_suggestions(text,integer) to anon,authenticated;
grant execute on function public.get_taxonomy_page(text,text) to anon,authenticated;
grant execute on function public.get_public_profile(text) to anon,authenticated;
