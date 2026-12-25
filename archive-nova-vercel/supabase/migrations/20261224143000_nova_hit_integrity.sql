-- Legacy mismatch must be reviewed; no analytics row is deleted or rewritten.
alter table public.chapter_hits add constraint nova_chapter_hit_same_work
  foreign key(chapter_id,work_id) references public.chapters(id,work_id) on delete cascade;

create table nova_security.hit_rate_windows(
  network_key text not null check(network_key~'^[0-9a-f]{64}$'),
  minute_at timestamptz not null,
  hits integer not null check(hits between 1 and 240),
  primary key(network_key,minute_at)
);
alter table nova_security.hit_rate_windows enable row level security;
revoke all on nova_security.hit_rate_windows from public,anon,authenticated,service_role;
create index nova_hit_rate_expiry_idx on nova_security.hit_rate_windows(minute_at);

-- Viewer identity is verified by the server Auth client, never a browser input.
-- This RPC can only be called with server credentials. Its visibility check
-- mirrors can_read_work for published works; even owners/staff cannot count drafts.
create function public.nova_record_read_hit(
  target_work uuid,target_chapter uuid,viewer_id uuid,network_key text,
  visitor_key text,referrer_source text default null
) returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare win timestamptz:=date_trunc('minute',clock_timestamp());
  day date:=(clock_timestamp() at time zone 'UTC')::date;
  accepted integer; inserted integer; chapter_inserted integer:=0; restricted boolean;
begin
  if network_key is null or visitor_key is null or network_key !~ '^[0-9a-f]{64}$'
       or visitor_key !~ '^[0-9a-f]{64}$' then return false;end if;
  -- Every call, including duplicates/invalid targets, consumes the same bounded
  -- network window. Limiting analytics never limits reading.
  delete from nova_security.hit_rate_windows h where h.minute_at<win-interval '10 minutes';
  insert into nova_security.hit_rate_windows as h(network_key,minute_at,hits)
    values(network_key,win,1)
    on conflict on constraint hit_rate_windows_pkey do update
      set hits=h.hits+1 where h.hits<240 returning hits into accepted;
  if accepted is null then return false;end if;
  select enabled into restricted from nova_security.public_age_guard where singleton;
  if not exists(
    select 1 from public.works w join public.profiles creator on creator.id=w.creator_id
    where w.id=target_work and w.status<>'DRAFT' and w.deleted_at is null
      and (w.creator_id=viewer_id or
        (not coalesce(restricted,true) and exists(select 1 from public.profiles p
         where p.id=viewer_id and p.status='ACTIVE' and p.role in ('ADMIN','MODERATOR')))
        or ((not coalesce(restricted,true) or w.rating in ('GENERAL','TEEN'))
           and creator.status='ACTIVE'
           and (w.visibility in ('PUBLIC','UNLISTED') or (w.visibility='REGISTERED'
             and exists(select 1 from public.profiles p where p.id=viewer_id and p.status='ACTIVE')))))
  ) then return false;end if;
  if target_chapter is not null then
    if not exists(select 1 from public.chapters c where c.id=target_chapter
        and c.work_id=target_work and c.status='PUBLISHED') then return false;end if;
    insert into public.chapter_hits(work_id,chapter_id,visitor_hash,source,hit_day)
      values(target_work,target_chapter,visitor_key,left(referrer_source,80),day)
      on conflict(chapter_id,visitor_hash,hit_day) do nothing;
    get diagnostics chapter_inserted=row_count;
  end if;
  -- The chapter route now records both counts atomically; legacy work-only
  -- readers remain compatible through the separate route.
  insert into public.work_hits(work_id,visitor_hash,hit_day)
    values(target_work,visitor_key,day) on conflict(work_id,visitor_hash,hit_day) do nothing;
  get diagnostics inserted=row_count;
  return inserted+chapter_inserted>0;
end $$;
revoke all on function public.nova_record_read_hit(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.nova_record_read_hit(uuid,uuid,uuid,text,text,text) to service_role;
revoke insert,update,delete on public.work_hits,public.chapter_hits from public,anon,authenticated;
