-- Optional operator-only aggregate. Does not return SQL texts or identifiers.
-- Use only if pg_stat_statements is installed in extensions; no extension
-- installation or reset is needed for this observation.
select case
 when query ilike '%search_works%' then 'search_works'
 when query ilike '%active_fandoms%' then 'active_fandoms'
 when query ilike '%platform_stats%' then 'platform_stats'
 when query ilike '%discovery_feed%' then 'discovery_feed'
 when query ilike '%personalized_home%' then 'personalized_home'
 else 'other statements' end as category,
 count(*) as statement_shapes,sum(calls) as calls,
 round(sum(total_exec_time)::numeric,2) as total_exec_ms,
 sum(temp_blks_written) as temp_blocks_written
from extensions.pg_stat_statements
where dbid=(select oid from pg_database where datname=current_database())
group by 1 order by 4 desc;
