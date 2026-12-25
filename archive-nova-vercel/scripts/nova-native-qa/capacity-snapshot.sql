-- Read-only aggregate measurements. Run only with an authorized operator
-- connection; never expose this query, role or results to the browser.
select jsonb_build_object(
 'database_bytes',pg_database_size(current_database()),
 'public_relation_bytes',(select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','m')),
 'connection_limit',current_setting('max_connections')::int,
 'connections_now',(select numbackends from pg_stat_database where datname=current_database()),
 'database_stats',(select jsonb_build_object('read_blocks',blks_read,'cached_blocks',blks_hit,'temp_bytes',temp_bytes,'deadlocks',deadlocks,'stats_reset',stats_reset) from pg_stat_database where datname=current_database()),
 'storage',(select jsonb_build_object('object_count',count(*),'known_size_objects',count(*) filter(where metadata->>'size' ~ '^[0-9]{1,18}$'),'known_size_bytes',coalesce(sum(case when metadata->>'size' ~ '^[0-9]{1,18}$' then (metadata->>'size')::numeric else 0 end),0)) from storage.objects)
) as aggregate_snapshot;
