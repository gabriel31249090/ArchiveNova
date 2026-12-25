-- Shelf order is separate from reading progress, favorites and work metadata.
-- Public profile order is deliberate curation of public readable owned works.
-- The private library order must never be readable by another viewer.
create table nova_security.shelf_orders(
 owner_id uuid not null references public.profiles(id) on delete cascade,
 shelf_scope text not null check(shelf_scope in ('profile','library')),
 work_ids uuid[] not null check(cardinality(work_ids)<=1000 and coalesce(array_ndims(work_ids),1)=1),
 revision integer not null check(revision>0),
 updated_at timestamptz not null default now(),
 primary key(owner_id,shelf_scope)
);
alter table nova_security.shelf_orders enable row level security;
revoke all on nova_security.shelf_orders from public,anon,authenticated,service_role;

-- Internal filter used for both validation and read-time redaction. Even
-- previously stored IDs disappear if a work is withdrawn, blocked, deleted,
-- or no longer in the private library. Never accept arbitrary stored IDs.
create function nova_security.filter_shelf_order(target_owner uuid,target_scope text,ordered_ids uuid[])
returns uuid[] language sql stable security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
 select coalesce(array_agg(input.id order by input.pos),array[]::uuid[])
 from unnest(ordered_ids) with ordinality as input(id,pos)
 join public.works w on w.id=input.id and w.deleted_at is null
 where public.can_read_work(w.id) and (
  (target_scope='profile' and w.creator_id=target_owner and w.visibility='PUBLIC' and w.status<>'DRAFT')
  or (target_scope='library' and exists(select 1 from public.library_entries le where le.user_id=target_owner and le.work_id=w.id))
 )
$$;
revoke all on function nova_security.filter_shelf_order(uuid,text,uuid[]) from public,anon,authenticated,service_role;

create function public.nova_get_shelf_order(target_owner uuid,target_scope text)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,nova_security,nova_profile_media,pg_temp
as $$
declare actor uuid:=auth.uid(); result nova_security.shelf_orders%rowtype;
begin
 if target_owner is null or target_scope is null or target_scope not in ('profile','library') then
   raise exception 'SHELF_ORDER_INVALID' using errcode='22023';end if;
 if target_scope='library' and (actor is null or actor<>target_owner) then raise exception 'SHELF_ORDER_NOT_ALLOWED' using errcode='42501';end if;
 if not exists(select 1 from public.profiles p where p.id=target_owner and p.status='ACTIVE')
   or not nova_profile_media.can_see_identity(target_owner)
 then raise exception 'SHELF_ORDER_NOT_ALLOWED' using errcode='42501';end if;
 select * into result from nova_security.shelf_orders r where r.owner_id=target_owner and r.shelf_scope=target_scope;
 return jsonb_build_object('ids',nova_security.filter_shelf_order(target_owner,target_scope,coalesce(result.work_ids,array[]::uuid[])),
   'revision',case when actor=target_owner then coalesce(result.revision,0) else null end);
end $$;
revoke all on function public.nova_get_shelf_order(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nova_get_shelf_order(uuid,text) to anon,authenticated;

create function public.nova_save_shelf_order(target_owner uuid,target_scope text,ordered_ids uuid[],expected_revision integer)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
declare actor uuid:=auth.uid(); actual uuid; current_revision integer; filtered uuid[];
begin
 if actor is null or actor is distinct from target_owner then raise exception 'SHELF_ORDER_NOT_ALLOWED' using errcode='42501';end if;
 if target_scope is null or target_scope not in ('profile','library') or ordered_ids is null or
    cardinality(ordered_ids)>1000 or coalesce(array_ndims(ordered_ids),1)<>1 or expected_revision is null or expected_revision<0 or expected_revision>=2147483647
 then raise exception 'SHELF_ORDER_INVALID' using errcode='22023';end if;
 if (select count(distinct id) from unnest(ordered_ids) as u(id))<>cardinality(ordered_ids)
 then raise exception 'SHELF_ORDER_INVALID' using errcode='22023';end if;
 -- Serialize writes including the first insert. The explicit owner guards
 -- a tab from writing a stale previous account's order after auth changes.
 select p.id into actual from public.profiles p where p.id=actor and p.status='ACTIVE' for update;
 if actual is null then raise exception 'SHELF_ORDER_NOT_ALLOWED' using errcode='42501';end if;
 filtered:=nova_security.filter_shelf_order(actor,target_scope,ordered_ids);
 if cardinality(filtered)<>cardinality(ordered_ids) then raise exception 'SHELF_ORDER_NOT_ALLOWED' using errcode='42501';end if;
 perform public.consume_rate_limit(actor,'SHELF_ORDER_SAVE',20,60,null);
 select revision into current_revision from nova_security.shelf_orders r where r.owner_id=actor and r.shelf_scope=target_scope;
 current_revision:=coalesce(current_revision,0);
 if current_revision<>expected_revision then return jsonb_build_object('state','conflict','revision',current_revision);end if;
 insert into nova_security.shelf_orders(owner_id,shelf_scope,work_ids,revision)
 values(actor,target_scope,filtered,current_revision+1)
 on conflict(owner_id,shelf_scope) do update set work_ids=excluded.work_ids,revision=excluded.revision,updated_at=clock_timestamp();
 return jsonb_build_object('state','saved','revision',current_revision+1,'ids',filtered);
end $$;
revoke all on function public.nova_save_shelf_order(uuid,text,uuid[],integer) from public,anon,authenticated,service_role;
grant execute on function public.nova_save_shelf_order(uuid,text,uuid[],integer) to authenticated;
