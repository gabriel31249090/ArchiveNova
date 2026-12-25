-- Prevent concurrent requests from passing count-before-insert limits together.
-- Preserve existing caller thresholds and payload deduplication.
create index if not exists rate_limit_events_created_at_idx on public.rate_limit_events(created_at);

create or replace function public.consume_rate_limit(
  actor uuid,
  action_bucket text,
  max_actions integer,
  window_seconds integer,
  payload text default null
)
returns void
language plpgsql
security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare
  recent_count integer;
  decision_time timestamptz;
  fingerprint text := case
    when nullif(btrim(coalesce(payload,'')),'') is null then null
    else md5(lower(btrim(payload)))
  end;
begin
  if actor is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if action_bucket is null or char_length(action_bucket) not between 1 and 60
    or max_actions is null or max_actions not between 1 and 1000
    or window_seconds is null or window_seconds not between 1 and 86400 then
    raise exception 'INVALID_RATE_LIMIT_CONFIGURATION' using errcode='22023';
  end if;
  -- All sessions/instances serialize the decision for this actor and category.
  -- Hash collisions only serialize unrelated actors, never grant extra requests.
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':' || action_bucket, 20261224));
  decision_time := clock_timestamp();
  select count(*) into recent_count
  from public.rate_limit_events e
  where e.actor_id=actor and e.bucket=action_bucket
    and e.created_at>=decision_time-make_interval(secs=>window_seconds);

  if recent_count>=max_actions then raise exception 'RATE_LIMITED' using errcode='P0001'; end if;
  if fingerprint is not null and exists(
    select 1 from public.rate_limit_events e
    where e.actor_id=actor and e.bucket=action_bucket and e.payload_hash=fingerprint
      and e.created_at>=decision_time-interval '15 seconds'
  ) then raise exception 'DUPLICATE_SPAM' using errcode='P0001'; end if;

  insert into public.rate_limit_events(actor_id,bucket,payload_hash,created_at)
  values(actor,action_bucket,fingerprint,decision_time);

  -- Bounded cleanup avoids repeatedly scanning/deleting an entire event table and
  -- skips rows already locked by other calls. No raw payload or password retained.
  delete from public.rate_limit_events where id in (
    select e.id from public.rate_limit_events e
    where e.created_at < decision_time-interval '24 hours'
    order by e.created_at limit 100 for update skip locked
  );
end;
$$;
revoke execute on function public.consume_rate_limit(uuid,text,integer,integer,text) from public,anon,authenticated;
