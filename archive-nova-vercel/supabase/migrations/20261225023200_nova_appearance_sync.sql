-- Optional manual appearance copies, with no custom wallpaper, URL or media.
-- A cleared revision tombstone prevents stale tabs resurrecting a deleted copy.
create table nova_security.appearance_copies(
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 revision integer not null check(revision>0),
 prefs jsonb,
 updated_at timestamptz not null default now()
);
alter table nova_security.appearance_copies enable row level security;
revoke all on nova_security.appearance_copies from public,anon,authenticated,service_role;

create function nova_security.valid_appearance_copy(p jsonb)
returns boolean language sql immutable
set search_path=pg_catalog
as $$
 select coalesce(
  jsonb_typeof(p)='object' and pg_column_size(p)<=512
  and p ?& array['mode','palette','background','effects','frame','surprises']
  and p-ARRAY['mode','palette','background','effects','frame','surprises']='{}'::jsonb
  and p->>'mode' in ('light','dark','system')
  and p->>'palette' in ('classic','astral','paper','aurora','contrast','ocean','sakura','noir')
  and (p->'background'='null'::jsonb or p->>'background' in ('default','stars','paper','plain'))
  and p->>'effects' in ('full','reduced','off')
  and p->>'frame' in ('archive','medieval','victorian','cozy','lofi','beach')
  and jsonb_typeof(p->'surprises')='boolean'
 ,false)
$$;
revoke all on function nova_security.valid_appearance_copy(jsonb) from public,anon,authenticated,service_role;
alter table nova_security.appearance_copies add constraint appearance_copies_valid
 check(prefs is null or nova_security.valid_appearance_copy(prefs));

create function public.nova_get_appearance_copy(target_owner uuid)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
declare actor uuid:=auth.uid(); row_data nova_security.appearance_copies%rowtype;
begin
 if actor is null or actor is distinct from target_owner
   or not exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE')
 then raise exception 'APPEARANCE_COPY_DENIED' using errcode='42501';end if;
 select * into row_data from nova_security.appearance_copies r where r.owner_id=actor;
 return jsonb_build_object('state',case when row_data.prefs is null then 'empty' else 'saved' end,
   'revision',coalesce(row_data.revision,0),'prefs',row_data.prefs);
end $$;
revoke all on function public.nova_get_appearance_copy(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_get_appearance_copy(uuid) to authenticated;

create function public.nova_write_appearance_copy(target_owner uuid, expected_revision integer, operation text, new_prefs jsonb)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,nova_security,pg_temp
as $$
declare actor uuid:=auth.uid(); actual uuid; current_revision integer; stored jsonb;
begin
 if actor is null or actor is distinct from target_owner then raise exception 'APPEARANCE_COPY_DENIED' using errcode='42501';end if;
 if expected_revision is null or expected_revision<0 or expected_revision>=2147483647
 or operation is null or operation not in ('save','clear')
 or (operation='save' and not nova_security.valid_appearance_copy(new_prefs))
 or (operation='clear' and new_prefs is not null)
 then raise exception 'APPEARANCE_COPY_INVALID' using errcode='22023';end if;
 -- Serialize first writes, updates and clears; verify owner even after account switch.
 select p.id into actual from public.profiles p where p.id=actor and p.status='ACTIVE' for update;
 if actual is null then raise exception 'APPEARANCE_COPY_DENIED' using errcode='42501';end if;
 perform public.consume_rate_limit(actor,'APPEARANCE_COPY_WRITE',12,60,null);
 select revision into current_revision from nova_security.appearance_copies r where r.owner_id=actor;
 current_revision:=coalesce(current_revision,0);
 if current_revision<>expected_revision then return jsonb_build_object('state','conflict','revision',current_revision);end if;
 stored:=case when operation='save' then new_prefs else null end;
 insert into nova_security.appearance_copies(owner_id,revision,prefs) values(actor,current_revision+1,stored)
 on conflict(owner_id) do update set revision=excluded.revision,prefs=excluded.prefs,updated_at=clock_timestamp();
 return jsonb_build_object('state',case when stored is null then 'empty' else 'saved' end,'revision',current_revision+1,'prefs',stored);
end $$;
revoke all on function public.nova_write_appearance_copy(uuid,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nova_write_appearance_copy(uuid,integer,text,jsonb) to authenticated;
