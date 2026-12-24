-- Public clients can see the selected sponsored card, not internal campaign metadata.
-- Admin UI retains its existing full campaign management path.
drop policy ad_campaigns_public_read on public.ad_campaigns;
create policy ad_campaigns_admin_read on public.ad_campaigns for select to authenticated
 using(public.is_admin());
revoke select on public.ad_campaigns from public,anon;
create or replace function public.get_active_ad(placement_name text default 'FEED')
returns jsonb language sql volatile security definer set search_path=pg_catalog,public,pg_temp
as $$
 select coalesce((select jsonb_build_object('id',a.id,'advertiser_name',a.advertiser_name,
   'title',a.title,'body',a.body,'image_url',a.image_url,'target_url',a.target_url,'placement',a.placement,'status',a.status)
 from public.ad_campaigns a where a.status='ACTIVE' and a.placement=upper(placement_name)
 and (a.starts_at is null or a.starts_at<=now()) and (a.ends_at is null or a.ends_at>=now())
 order by (-ln(greatest(random(),0.000001))/greatest(a.weight,1)) asc limit 1),'null'::jsonb);
$$;
revoke execute on function public.get_active_ad(text) from public;
grant execute on function public.get_active_ad(text) to anon,authenticated;

-- Disable the old unrestricted counter endpoint before enabling the real UI calls.
revoke execute on function public.track_ad_event(uuid,text) from public,anon,authenticated,service_role;
create table nova_security.ad_metric_windows(
 network_key text not null check(network_key~'^[0-9a-f]{64}$'),
 minute_at timestamptz not null,
 hits integer not null check(hits between 1 and 30),
 primary key(network_key,minute_at)
);
create table nova_security.ad_metric_daily(
 campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
 event_type text not null check(event_type in ('IMPRESSION','CLICK')),
 visitor_key text not null check(visitor_key~'^[0-9a-f]{64}$'),
 metric_day date not null,
 primary key(campaign_id,event_type,visitor_key,metric_day)
);
alter table nova_security.ad_metric_windows enable row level security;
alter table nova_security.ad_metric_daily enable row level security;
revoke all on nova_security.ad_metric_windows,nova_security.ad_metric_daily from public,anon,authenticated,service_role;
create index nova_ad_metric_expiry_idx on nova_security.ad_metric_daily(metric_day);
create index nova_ad_metric_window_expiry_idx on nova_security.ad_metric_windows(minute_at);
create function public.nova_record_ad_metric(target_ad uuid,event_name text,network_key text,visitor_key text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare win timestamptz:=date_trunc('minute',clock_timestamp()); day date:=(clock_timestamp() at time zone 'UTC')::date; accepted int; inserted int;
begin
 if network_key is null or visitor_key is null or network_key !~ '^[0-9a-f]{64}$' or visitor_key !~ '^[0-9a-f]{64}$'
   or event_name is null or event_name not in ('IMPRESSION','CLICK') then return false;end if;
 delete from nova_security.ad_metric_windows where (ad_metric_windows.network_key,minute_at) in (
   select w.network_key,w.minute_at from nova_security.ad_metric_windows w where w.minute_at<win-interval '10 minutes'
   order by w.minute_at limit 100 for update skip locked);
 delete from nova_security.ad_metric_daily d where (d.campaign_id,d.event_type,d.visitor_key,d.metric_day) in (
   select x.campaign_id,x.event_type,x.visitor_key,x.metric_day from nova_security.ad_metric_daily x
   where x.metric_day<day-1 order by x.metric_day limit 100 for update skip locked);
 insert into nova_security.ad_metric_windows as w(network_key,minute_at,hits) values(network_key,win,1)
 on conflict on constraint ad_metric_windows_pkey do update set hits=w.hits+1 where w.hits<30 returning hits into accepted;
 if accepted is null then return false;end if;
 if not exists(select 1 from public.ad_campaigns a where a.id=target_ad and a.status='ACTIVE'
   and (a.starts_at is null or a.starts_at<=clock_timestamp()) and (a.ends_at is null or a.ends_at>=clock_timestamp())) then return false;end if;
 insert into nova_security.ad_metric_daily(campaign_id,event_type,visitor_key,metric_day)
 values(target_ad,event_name,visitor_key,day) on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return false;end if;
 update public.ad_campaigns a set impressions=impressions+case when event_name='IMPRESSION' then 1 else 0 end,
 clicks=clicks+case when event_name='CLICK' then 1 else 0 end
 where a.id=target_ad and a.status='ACTIVE' and (a.starts_at is null or a.starts_at<=clock_timestamp()) and (a.ends_at is null or a.ends_at>=clock_timestamp());
 return found;
end $$;
revoke all on function public.nova_record_ad_metric(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.nova_record_ad_metric(uuid,text,text,text) to service_role;
