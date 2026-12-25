-- Preserve the existing public aggregate contract and access grants. No new data
-- is exposed and this migration does not change moderation or age-gate semantics.
-- Count and sum the same eligible works in one scan instead of two.
create or replace function public.platform_stats()
returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'works', totals.work_count,
    'fandoms', (select count(distinct wf.fandom_id) from public.work_fandoms wf join public.works w on w.id=wf.work_id where w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT'),
    'users', (select count(*) from public.profiles p where p.status='ACTIVE'),
    'words', totals.total_words
  )
  from (
    select count(*) work_count,coalesce(sum(w.word_count),0) total_words
    from public.works w where w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT'
  ) totals;
$$;

-- work_fandoms primary key (work_id, fandom_id) guarantees each work is
-- counted once per fandom; works.id and fandoms.id are primary keys too.
-- No per-fandom DISTINCT sort is needed.
create or replace function public.active_fandoms(limit_count integer default 8)
returns table(id uuid,name text,slug text,work_count bigint,total_words bigint)
language sql stable security definer set search_path=public,pg_temp as $$
  select f.id,f.name::text,f.slug,count(*) as work_count,
    coalesce(sum(w.word_count),0)::bigint as total_words
  from public.fandoms f
  join public.work_fandoms wf on wf.fandom_id=f.id
  join public.works w on w.id=wf.work_id
  where w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT'
  group by f.id,f.name,f.slug
  order by work_count desc,total_words desc,f.name::text asc
  limit greatest(1,least(coalesce(limit_count,8),30));
$$;
