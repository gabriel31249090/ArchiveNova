-- Reports enter via the existing RPC; internal NovaShield retains its own trusted path.
revoke insert,update,delete on public.reports from public,anon,authenticated;
create index if not exists nova_reports_reporter_target_idx on public.reports(reporter_id,work_id,comment_id,reason,created_at desc);

create or replace function public.nova_guard_report_insert()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
begin
  if new.reporter_id is null and new.reason='NOVASHIELD' and new.work_id is not null
      and new.comment_id is null and new.status='OPEN' then return new; end if;
  -- The RPC supplies server-owned reporter, status and timestamp.
  if new.reporter_id is null or new.reason not in ('HARASSMENT','HATE','SPAM','PLAGIARISM','ILLEGAL','OTHER')
     or new.status<>'OPEN' or new.resolved_at is not null
     or (new.work_id is null)=(new.comment_id is null) then
    raise exception 'INVALID_REPORT' using errcode='22023';
  end if;
  -- Identical retries are handled by the RPC; unrelated reports with identical
  -- reason/details are not duplicate spam. Keep the original six/hour limit.
  perform public.consume_rate_limit(new.reporter_id,'REPORT',6,3600,null);
  return new;
end $$;
revoke execute on function public.nova_guard_report_insert() from public,anon,authenticated;
drop trigger reports_archive_guard on public.reports;
create trigger reports_archive_guard before insert on public.reports
for each row execute function public.nova_guard_report_insert();

create or replace function public.submit_report(
  target_work uuid default null,target_comment uuid default null,
  report_reason text default 'OTHER',report_details text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); rid uuid;
 normalized_reason text:=upper(btrim(coalesce(report_reason,'')));
 normalized_details text:=nullif(btrim(coalesce(report_details,'')),'');
begin
  if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then
    raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if (target_work is null)=(target_comment is null) then raise exception 'REPORT_ONE_TARGET' using errcode='22023';end if;
  if normalized_reason not in ('HARASSMENT','HATE','SPAM','PLAGIARISM','ILLEGAL','OTHER') then
    raise exception 'INVALID_REASON' using errcode='22023';end if;
  if char_length(coalesce(report_details,''))>5000 then raise exception 'DETAILS_TOO_LONG' using errcode='22023';end if;
  if target_work is not null and not public.can_read_work(target_work) then
    raise exception 'TARGET_NOT_FOUND' using errcode='P0002';end if;
  if target_comment is not null and not exists(
    select 1 from public.comments c join public.chapters ch on ch.id=c.chapter_id
    where c.id=target_comment and c.status='VISIBLE' and ch.status='PUBLISHED'
    and public.can_read_work(ch.work_id)
  ) then raise exception 'TARGET_NOT_FOUND' using errcode='P0002';end if;
  -- Same actor/bucket lock as the rate limiter; concurrent retries cannot create
  -- two records, and only actual new submissions consume quota.
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':REPORT',20261224));
  select id into rid from public.reports r
    where r.reporter_id=uid and r.work_id is not distinct from target_work
    and r.comment_id is not distinct from target_comment and r.reason=normalized_reason
    and r.details is not distinct from normalized_details and r.status in ('OPEN','REVIEWING')
    order by r.created_at desc limit 1;
  if rid is not null then return rid;end if;
  insert into public.reports(reporter_id,work_id,comment_id,reason,details)
    values(uid,target_work,target_comment,normalized_reason,normalized_details) returning id into rid;
  return rid;
end $$;
revoke execute on function public.submit_report(uuid,uuid,text,text) from public,anon;
grant execute on function public.submit_report(uuid,uuid,text,text) to authenticated;

create or replace function public.resolve_report(target_report uuid,next_status text)
returns void language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare normalized text:=upper(coalesce(next_status,'RESOLVED')); prior text;
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY' using errcode='42501';end if;
  if normalized not in ('REVIEWING','RESOLVED','DISMISSED') then raise exception 'INVALID_REPORT_STATUS' using errcode='22023';end if;
  select status into prior from public.reports where id=target_report for update;
  if not found then raise exception 'REPORT_NOT_FOUND' using errcode='P0002';end if;
  if prior=normalized then return;end if;
  if prior not in ('OPEN','REVIEWING') then raise exception 'REPORT_ALREADY_CLOSED' using errcode='22023';end if;
  update public.reports set status=normalized,
    resolved_at=case when normalized in ('RESOLVED','DISMISSED') then now() else null end
    where id=target_report;
  insert into public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'REPORT_'||normalized,'REPORT',target_report,'{}'::jsonb);
end $$;
revoke execute on function public.resolve_report(uuid,text) from public,anon;
grant execute on function public.resolve_report(uuid,text) to authenticated;
