-- Only the existing authenticated proposal workflow can create a request.
-- Preserve submissions already stored; the migration makes no historical edits.
revoke insert,update,delete on public.ad_requests from public,anon,authenticated;
create index if not exists nova_ad_requests_owner_created_idx on public.ad_requests(requester_id,created_at desc);
create function public.nova_submit_ad_request(advertiser text,contact text,headline text,destination text,placement_name text,notes text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); rid uuid;
 name_value text:=btrim(coalesce(advertiser,'')); email_value text:=lower(btrim(coalesce(contact,'')));
 title_value text:=btrim(coalesce(headline,'')); url_value text:=btrim(coalesce(destination,''));
 place_value text:=upper(btrim(coalesce(placement_name,''))); note_value text:=nullif(btrim(coalesce(notes,'')),'');
 host_value text;
begin
 if uid is null or not exists(select 1 from public.profiles p where p.id=uid and p.status='ACTIVE') then
   raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if not coalesce((public.platform_public_settings()->>'allow_new_ad_requests')::boolean,false) then
   raise exception 'AD_REQUESTS_CLOSED' using errcode='42501';end if;
 if char_length(name_value) not between 1 and 120 or char_length(title_value) not between 1 and 180
   or char_length(email_value) not between 3 and 320 or email_value!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
   or char_length(coalesce(note_value,''))>3000 or char_length(url_value) not between 1 and 2048
   or place_value not in ('FEED','EXPLORE','READER','SIDEBAR') then
   raise exception 'INVALID_AD_REQUEST' using errcode='22023';end if;
 -- Store only ordinary explicit web links with a domain. No network fetch,
 -- no userinfo, active schemes, browser-local hosts or literal IP addresses.
 host_value:=lower(substring(url_value from '^https?://([A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z][A-Za-z0-9-]*)(?:[:][0-9]{1,5})?(?:[/?#]|$)'));
 if host_value is null or host_value~'\.(localhost|local|internal)$' or host_value in ('localhost','local','internal')
   or url_value~'[[:cntrl:][:space:]]' or position(chr(92) in url_value)>0 then
   raise exception 'INVALID_AD_URL' using errcode='22023';end if;
 -- Retries of the same open proposal are idempotent and consume no new quota.
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':AD_REQUEST',20261224));
 select id into rid from public.ad_requests r where r.requester_id=uid
   and r.advertiser_name=name_value and r.contact_email=email_value and r.title=title_value
   and r.target_url=url_value and r.placement=place_value and r.message is not distinct from note_value
   and r.status in ('OPEN','CONTACTED') order by r.created_at desc limit 1;
 if rid is not null then return rid;end if;
 perform public.consume_rate_limit(uid,'AD_REQUEST',6,86400,null);
 insert into public.ad_requests(requester_id,advertiser_name,contact_email,title,target_url,placement,message)
 values(uid,name_value,email_value,title_value,url_value,place_value,note_value) returning id into rid;
 return rid;
end $$;
revoke execute on function public.nova_submit_ad_request(text,text,text,text,text,text) from public,anon;
grant execute on function public.nova_submit_ad_request(text,text,text,text,text,text) to authenticated;

-- Status updates are administrative decisions, not a claimant-controlled input.
-- Retain existing choices, no automatic campaign creation or external contact.
create function public.nova_set_ad_request_status(target_request uuid,next_status text)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare previous text; normalized text:=upper(btrim(coalesce(next_status,'')));
begin
 if not public.is_admin() then raise exception 'ADMIN_ONLY' using errcode='42501';end if;
 if normalized not in ('OPEN','CONTACTED','APPROVED','REJECTED') then
   raise exception 'INVALID_AD_REQUEST_STATUS' using errcode='22023';end if;
 select status into previous from public.ad_requests where id=target_request for update;
 if not found then raise exception 'AD_REQUEST_NOT_FOUND' using errcode='P0002';end if;
 if previous=normalized then return;end if;
 update public.ad_requests set status=normalized where id=target_request;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
 values(auth.uid(),'AD_REQUEST_'||normalized,'AD_REQUEST',target_request,jsonb_build_object('previous',previous));
end $$;
revoke execute on function public.nova_set_ad_request_status(uuid,text) from public,anon;
grant execute on function public.nova_set_ad_request_status(uuid,text) to authenticated;
