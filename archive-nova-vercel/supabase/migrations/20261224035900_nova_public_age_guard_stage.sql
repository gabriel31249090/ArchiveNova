-- Stage conservative public-content protection; do not activate on production before
-- editorial assessment, age assurance, legal review and all read-surface tests.
-- Unknown/unverified viewers do not get restricted works when this guard is enabled.
-- Own-work studio access is preserved; other readers receive only GENERAL/TEEN.
-- No age proof, birth date, documents, or biometrics are collected by this migration.
create table nova_security.public_age_guard (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
alter table nova_security.public_age_guard enable row level security;
revoke all on nova_security.public_age_guard from public,anon,authenticated,service_role;
insert into nova_security.public_age_guard(singleton,enabled) values(true,false);

create or replace function public.can_read_work(target_work uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1
    from public.works w
    join public.profiles creator on creator.id = w.creator_id
    where w.id = target_work
      and w.deleted_at is null
      and (
        w.creator_id = auth.uid()
        or (public.is_staff() and not (select enabled from nova_security.public_age_guard where singleton))
        or (
          (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'))
          and
          creator.status = 'ACTIVE'
          and (
            (w.status <> 'DRAFT' and w.visibility in ('PUBLIC', 'UNLISTED'))
            or (w.status <> 'DRAFT' and w.visibility = 'REGISTERED' and auth.uid() is not null)
          )
        )
      )
  );
$$;

create or replace view public.public_work_cards
with (security_invoker = true)
as
select
  w.id,
  w.creator_id,
  w.title,
  w.summary,
  w.rating,
  w.status,
  w.visibility,
  w.language,
  w.expected_chapters,
  w.word_count,
  w.chapter_count,
  w.kudos_count,
  w.bookmarks_count,
  w.comments_count,
  w.hits_count,
  w.allow_comments,
  w.published_at,
  w.updated_at,
  w.created_at,
  p.username::text as author_username,
  coalesce(p.display_name, p.username::text) as author_display_name,
  coalesce(array(
    select f.name::text
    from public.work_fandoms wf
    join public.fandoms f on f.id = wf.fandom_id
    where wf.work_id = w.id
    order by f.name::text
  ), array[]::text[]) as fandoms,
  coalesce(array(
    select t.name::text
    from public.work_tags wt
    join public.tags t on t.id = wt.tag_id
    where wt.work_id = w.id
    order by t.type, t.name::text
  ), array[]::text[]) as tags,
  w.allow_contributions
from public.works w
join public.profiles p on p.id = w.creator_id
where w.deleted_at is null and public.can_read_work(w.id);

create or replace function public.public_taxonomy_sitemap()
returns table(kind text,slug text,updated_at timestamptz)
language sql
stable
security definer
set search_path=public,pg_temp
as $$
  select 'FANDOM'::text,f.slug,max(w.updated_at)
  from public.fandoms f
  join public.work_fandoms wf on wf.fandom_id=f.id
  join public.works w on w.id=wf.work_id
  where w.visibility='PUBLIC'
    and w.status<>'DRAFT'
    and w.deleted_at is null
    and public.can_read_work(w.id)
  group by f.slug

  union all

  select
    case
      when t.type='CHARACTER' then 'CHARACTER'
      when t.type='RELATIONSHIP' then 'RELATIONSHIP'
      else 'TAG'
    end,
    t.slug,
    max(w.updated_at)
  from public.tags t
  join public.work_tags wt on wt.tag_id=t.id
  join public.works w on w.id=wt.work_id
  where w.visibility='PUBLIC'
    and w.status<>'DRAFT'
    and w.deleted_at is null
    and public.can_read_work(w.id)
  group by t.slug,t.type;
$$;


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
      'featured_work_id',case when public.can_read_work(target.featured_work_id) then target.featured_work_id else null end,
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
    and w.status<>'DRAFT'
    and public.can_read_work(w.id);

  return result;
end;
$$;

