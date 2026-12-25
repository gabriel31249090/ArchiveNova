-- Preserve the security invoker view and existing RLS. Match taxonomy rows directly
-- rather than sorting and building arrays for every candidate just to test existence.
create or replace function public.search_works(
  search_text text default null,
  fandom_filter text default null,
  rating_filter text default null,
  status_filter text default null,
  min_words bigint default 0,
  include_tag text default null,
  exclude_tag text default null,
  hide_explicit boolean default false,
  sort_mode text default 'recent',
  page_size integer default 24,
  page_offset integer default 0
)
returns table (
  id uuid,
  creator_id uuid,
  title text,
  summary text,
  rating text,
  status text,
  visibility text,
  language text,
  expected_chapters integer,
  word_count bigint,
  chapter_count integer,
  kudos_count bigint,
  bookmarks_count bigint,
  comments_count bigint,
  hits_count bigint,
  allow_comments boolean,
  published_at timestamptz,
  updated_at timestamptz,
  created_at timestamptz,
  author_username text,
  author_display_name text,
  fandoms text[],
  tags text[],
  kudosed boolean,
  bookmarked boolean,
  total_count bigint
)
language sql
stable
set search_path = public, pg_temp
as $$
  select
    wc.id,
    wc.creator_id,
    wc.title::text,
    wc.summary::text,
    wc.rating::text,
    wc.status::text,
    wc.visibility::text,
    wc.language::text,
    wc.expected_chapters,
    wc.word_count,
    wc.chapter_count,
    wc.kudos_count,
    wc.bookmarks_count,
    wc.comments_count,
    wc.hits_count,
    wc.allow_comments,
    wc.published_at,
    wc.updated_at,
    wc.created_at,
    wc.author_username,
    wc.author_display_name,
    wc.fandoms,
    wc.tags,
    exists (select 1 from public.kudos k where k.work_id = wc.id and k.user_id = auth.uid()) as kudosed,
    exists (select 1 from public.bookmarks b where b.work_id = wc.id and b.user_id = auth.uid()) as bookmarked,
    count(*) over() as total_count
  from public.public_work_cards wc
  where wc.visibility = 'PUBLIC'
    and wc.status <> 'DRAFT'
    and (coalesce(hide_explicit, false) = false or wc.rating <> 'EXPLICIT')
    and wc.word_count >= greatest(coalesce(min_words, 0), 0)
    and (nullif(btrim(rating_filter), '') is null or wc.rating = upper(btrim(rating_filter)))
    and (nullif(btrim(status_filter), '') is null or wc.status = upper(btrim(status_filter)))
    and (
      nullif(btrim(fandom_filter), '') is null
      or exists (
        select 1
        from public.work_fandoms wf
        join public.fandoms f on f.id = wf.fandom_id
        where wf.work_id = wc.id and (f.slug = fandom_filter or f.name = fandom_filter)
      )
    )
    and (
      nullif(btrim(include_tag), '') is null
      or exists (
        select 1 from public.work_tags wt
        join public.tags t on t.id = wt.tag_id
        where wt.work_id = wc.id and t.name::text ilike '%' || btrim(include_tag) || '%'
      )
    )
    and (
      nullif(btrim(exclude_tag), '') is null
      or not exists (
        select 1 from public.work_tags wt
        join public.tags t on t.id = wt.tag_id
        where wt.work_id = wc.id and t.name::text ilike '%' || btrim(exclude_tag) || '%'
      )
    )
    and (
      nullif(btrim(search_text), '') is null
      or wc.title ilike '%' || btrim(search_text) || '%'
      or wc.summary ilike '%' || btrim(search_text) || '%'
      or wc.author_username ilike '%' || btrim(search_text) || '%'
      or wc.author_display_name ilike '%' || btrim(search_text) || '%'
      or exists (
        select 1 from public.work_fandoms wf
        where wf.work_id=wc.id and wf.fandom_id=any(array(
          select f.id from public.fandoms f where f.name::text ilike '%' || btrim(search_text) || '%'
        ))
      )
      or exists (
        select 1 from public.work_tags wt
        where wt.work_id=wc.id and wt.tag_id=any(array(
          select t.id from public.tags t where t.name::text ilike '%' || btrim(search_text) || '%'
        ))
      )
    )
  order by
    case when lower(coalesce(sort_mode, 'recent')) = 'long' then wc.word_count end desc nulls last,
    case when lower(coalesce(sort_mode, 'recent')) = 'hot' then (wc.kudos_count * 5 + wc.bookmarks_count * 3 + wc.comments_count * 2 + least(wc.hits_count, 100000) / 20) end desc nulls last,
    wc.published_at desc nulls last,
    wc.updated_at desc
  limit greatest(1, least(coalesce(page_size, 24), 100))
  offset greatest(coalesce(page_offset, 0), 0);
$$;

