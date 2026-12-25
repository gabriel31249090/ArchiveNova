-- Maintain one explicit public-discovery definition. Definer RPCs run with
-- the function owner's privileges, so invoker card views alone do not enforce
-- caller RLS. Global catalog metrics remain anonymous/public, while suggestions,
-- taxonomy, and sidebar items additionally honor the current viewer's blocks.
create view nova_security.public_catalog_work_ids with (security_invoker=true) as
 select w.id from public.works w join public.profiles creator on creator.id=w.creator_id
 where w.deleted_at is null and w.visibility='PUBLIC' and w.status<>'DRAFT' and creator.status='ACTIVE'
 and (not (select enabled from nova_security.public_age_guard where singleton) or w.rating in ('GENERAL','TEEN'));
revoke all on nova_security.public_catalog_work_ids from public,anon,authenticated,service_role;
create view nova_security.discoverable_work_ids with (security_invoker=true) as
 select c.id from nova_security.public_catalog_work_ids c join public.works w on w.id=c.id
 where public.can_read_work(c.id) and nova_profile_media.can_see_identity(w.creator_id);
revoke all on nova_security.discoverable_work_ids from public,anon,authenticated,service_role;

create or replace function public.platform_stats()
returns jsonb language sql stable security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
 with catalog as materialized(select w.id,w.word_count from nova_security.public_catalog_work_ids c join public.works w on w.id=c.id)
 select jsonb_build_object('works',(select count(*) from catalog),
   'fandoms',(select count(distinct wf.fandom_id) from public.work_fandoms wf join catalog c on c.id=wf.work_id),
   'users',(select count(*) from public.profiles p where p.status='ACTIVE'),
   'words',(select coalesce(sum(word_count),0) from catalog))
$$;
revoke all on function public.platform_stats() from public,anon,authenticated,service_role;
grant execute on function public.platform_stats() to anon,authenticated;

create or replace function public.active_fandoms(limit_count integer default 8)
returns table(id uuid,name text,slug text,work_count bigint,total_words bigint)
language sql stable security definer set search_path=pg_catalog,public,nova_security,pg_temp as $$
 select f.id,f.name::text,f.slug,count(*) as work_count,coalesce(sum(w.word_count),0)::bigint total_words
 from public.fandoms f join public.work_fandoms wf on wf.fandom_id=f.id
 join nova_security.discoverable_work_ids d on d.id=wf.work_id join public.works w on w.id=d.id
 group by f.id,f.name,f.slug order by work_count desc,total_words desc,f.name::text asc
 limit greatest(1,least(coalesce(limit_count,8),30))
$$;
revoke all on function public.active_fandoms(integer) from public,anon,authenticated,service_role;
grant execute on function public.active_fandoms(integer) to anon,authenticated;

create or replace function public.search_suggestions(
  search_text text,
  limit_count integer default 6
)
returns jsonb
language sql
stable
security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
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
          and exists(select 1 from nova_security.discoverable_work_ids d where d.id=wc.id)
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
          and exists(select 1 from nova_security.discoverable_work_ids d where d.id=w.id)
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
          and exists(select 1 from nova_security.discoverable_work_ids d where d.id=w.id)
        group by t.id,t.name,t.slug,t.type
        order by work_count desc,t.name
        limit (select lim from params)
      ) x
    ),'[]'::jsonb)
  ) end;
$$;


revoke all on function public.search_suggestions(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.search_suggestions(text,integer) to anon,authenticated;

create or replace function public.get_taxonomy_page(target_slug text,target_kind text default 'FANDOM')
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
declare kind text:=upper(coalesce(target_kind,'FANDOM'));result jsonb;target uuid;
begin
 if kind='FANDOM' then
  select f.id into target from public.fandoms f where f.slug=target_slug;
  if target is null then raise exception 'TAXONOMY_NOT_FOUND' using errcode='P0002';end if;
  with eligible as materialized(
    select w.id,w.creator_id,w.word_count,w.kudos_count,w.updated_at
    from public.work_fandoms wf join nova_security.discoverable_work_ids d on d.id=wf.work_id
    join public.works w on w.id=d.id where wf.fandom_id=target
  )
  select jsonb_build_object(
    'taxonomy',jsonb_build_object('id',f.id,'name',f.name::text,'slug',f.slug,'description',f.description,'kind','FANDOM'),
    'stats',(select jsonb_build_object('works',count(*),'words',coalesce(sum(word_count),0),'kudos',coalesce(sum(kudos_count),0),'authors',count(distinct creator_id)) from eligible),
    'works',coalesce((select jsonb_agg(to_jsonb(wc) order by wc.updated_at desc,wc.id) from eligible e join public.public_work_cards wc on wc.id=e.id),'[]'::jsonb),
    'related',coalesce((select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name) from (
      select t.id,t.name::text name,t.slug,t.type,count(*) work_count
      from eligible e join public.work_tags wt on wt.work_id=e.id join public.tags t on t.id=wt.tag_id
      group by t.id,t.name,t.slug,t.type order by work_count desc,t.name limit 16
    ) x),'[]'::jsonb),
    'authors',coalesce((select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.display_name) from (
      select p.id,p.username::text username,coalesce(p.display_name,p.username::text) display_name,
      nova_profile_media.legacy_media_url(p.id,'avatar') avatar_url,count(*) work_count
      from eligible e join public.profiles p on p.id=e.creator_id
      group by p.id,p.username,p.display_name order by work_count desc,p.updated_at desc limit 10
    ) x),'[]'::jsonb)
  ) into result from public.fandoms f where f.id=target;
 else
  select t.id into target from public.tags t where t.slug=target_slug and (kind='TAG' or t.type=kind);
  if target is null then raise exception 'TAXONOMY_NOT_FOUND' using errcode='P0002';end if;
  with eligible as materialized(
    select w.id,w.creator_id,w.word_count,w.kudos_count,w.updated_at
    from public.work_tags wt join nova_security.discoverable_work_ids d on d.id=wt.work_id
    join public.works w on w.id=d.id where wt.tag_id=target
  )
  select jsonb_build_object(
    'taxonomy',jsonb_build_object('id',t.id,'name',t.name::text,'slug',t.slug,'description',t.description,'kind',t.type),
    'stats',(select jsonb_build_object('works',count(*),'words',coalesce(sum(word_count),0),'kudos',coalesce(sum(kudos_count),0)) from eligible),
    'works',coalesce((select jsonb_agg(to_jsonb(wc) order by wc.updated_at desc,wc.id) from eligible e join public.public_work_cards wc on wc.id=e.id),'[]'::jsonb),
    'related',coalesce((select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name) from (
      select t2.id,t2.name::text name,t2.slug,t2.type,count(*) work_count
      from eligible e join public.work_tags wt2 on wt2.work_id=e.id and wt2.tag_id<>target join public.tags t2 on t2.id=wt2.tag_id
      group by t2.id,t2.name,t2.slug,t2.type order by work_count desc,t2.name limit 16
    ) x),'[]'::jsonb),
    'fandoms',coalesce((select jsonb_agg(to_jsonb(x) order by x.work_count desc,x.name) from (
      select f.id,f.name::text name,f.slug,count(*) work_count
      from eligible e join public.work_fandoms wf on wf.work_id=e.id join public.fandoms f on f.id=wf.fandom_id
      group by f.id,f.name,f.slug order by work_count desc,f.name limit 12
    ) x),'[]'::jsonb)
  ) into result from public.tags t where t.id=target;
 end if;
 return result;
end $$;
revoke all on function public.get_taxonomy_page(text,text) from public,anon,authenticated,service_role;
grant execute on function public.get_taxonomy_page(text,text) to anon,authenticated;

-- Sitemap is a global anonymous discovery artifact, not personalized.
create or replace function public.public_taxonomy_sitemap()
returns table(kind text,slug text,updated_at timestamptz)
language sql stable security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
 select 'FANDOM'::text,f.slug,max(w.updated_at)
 from public.fandoms f join public.work_fandoms wf on wf.fandom_id=f.id
 join nova_security.public_catalog_work_ids c on c.id=wf.work_id join public.works w on w.id=c.id
 group by f.slug
 union all
 select case when t.type='CHARACTER' then 'CHARACTER' when t.type='RELATIONSHIP' then 'RELATIONSHIP' else 'TAG' end,t.slug,max(w.updated_at)
 from public.tags t join public.work_tags wt on wt.tag_id=t.id
 join nova_security.public_catalog_work_ids c on c.id=wt.work_id join public.works w on w.id=c.id
 group by t.slug,t.type
$$;
revoke all on function public.public_taxonomy_sitemap() from public,anon,authenticated,service_role;
grant execute on function public.public_taxonomy_sitemap() to anon,authenticated;
