-- Permit only four additional built-in palettes. Private local custom colors are never synchronized.
create or replace function nova_security.valid_appearance_copy(p jsonb)
returns boolean language sql immutable
set search_path=pg_catalog
as $$
 select coalesce(
  jsonb_typeof(p)='object' and pg_column_size(p)<=512
  and p ?& array['mode','palette','background','effects','frame','surprises']
  and p-ARRAY['mode','palette','background','effects','frame','surprises']='{}'::jsonb
  and p->>'mode' in ('light','dark','system')
  and p->>'palette' in ('classic','astral','paper','aurora','contrast','ocean','sakura','noir','forest','coffee','lavender','aero')
  and (p->'background'='null'::jsonb or p->>'background' in ('default','stars','paper','plain'))
  and p->>'effects' in ('full','reduced','off')
  and p->>'frame' in ('archive','medieval','victorian','cozy','lofi','beach')
  and jsonb_typeof(p->'surprises')='boolean'
 ,false)
$$;
revoke all on function nova_security.valid_appearance_copy(jsonb) from public,anon,authenticated,service_role;
