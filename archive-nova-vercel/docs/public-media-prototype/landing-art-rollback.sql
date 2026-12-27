-- PROTOTYPE ONLY. This rollback removes only new media and routines.
begin;
drop function if exists public.nova_landing_art_write(uuid,integer,uuid,uuid,text,text);
drop function if exists public.nova_landing_art_read(boolean);
drop table if exists nova_security.landing_notice_art;
commit;
