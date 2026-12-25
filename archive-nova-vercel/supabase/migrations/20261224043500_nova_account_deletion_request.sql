-- A request is NOT a deletion. Actual erasure requires a reviewed retention and export workflow.
alter table nova_legal.settings add column deletion_requests_enabled boolean not null default false;
create table nova_legal.account_deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'requested' check(status in ('requested','canceled','in_review')),
  requested_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
alter table nova_legal.account_deletion_requests enable row level security;
revoke all on nova_legal.account_deletion_requests from public,anon,authenticated,service_role;

create function public.nova_account_deletion_request(account_id uuid, request_action text)
returns text language plpgsql security definer set search_path=pg_catalog,nova_legal as $$
declare current_status text;
begin
  if not exists(select 1 from nova_legal.settings where singleton and deletion_requests_enabled) then return 'unavailable'; end if;
  if not exists(select 1 from auth.users where id=account_id) then return 'unauthorized'; end if;
  if request_action is null or request_action not in ('status','request','cancel') then return 'invalid'; end if;
  if request_action='status' then
    select status into current_status from nova_legal.account_deletion_requests where user_id=account_id;
    return coalesce(current_status,'none');
  end if;
  -- Different requests for one account serialize; other accounts do not block each other.
  perform pg_advisory_xact_lock(hashtextextended('nova-deletion:'||account_id::text,0));
  if request_action='request' then
    insert into nova_legal.account_deletion_requests(user_id) values(account_id)
      on conflict(user_id) do update set status='requested',requested_at=clock_timestamp(),updated_at=clock_timestamp()
      where nova_legal.account_deletion_requests.status='canceled';
  else
    update nova_legal.account_deletion_requests set status='canceled',updated_at=clock_timestamp()
      where user_id=account_id and status='requested';
  end if;
  select status into current_status from nova_legal.account_deletion_requests where user_id=account_id;
  return coalesce(current_status,'none');
end; $$;
revoke all on function public.nova_account_deletion_request(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_account_deletion_request(uuid,text) to service_role;

-- No personal data, e-mail addresses, manuscript content or deletion operation in this administrative view.
create function public.nova_admin_deletion_queue()
returns table(user_id uuid,status text,requested_at timestamptz) language plpgsql stable security definer set search_path=pg_catalog,nova_legal as $$
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501'; end if;
  return query select r.user_id,r.status,r.requested_at from nova_legal.account_deletion_requests r
    where r.status in ('requested','in_review') order by r.requested_at limit 50;
end; $$;
revoke all on function public.nova_admin_deletion_queue() from public,anon,authenticated,service_role;
grant execute on function public.nova_admin_deletion_queue() to authenticated;
