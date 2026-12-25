begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); q uuid:=gen_random_uuid();
 r jsonb; x jsonb; p jsonb:='{"mode":"dark","palette":"astral","background":"stars","effects":"reduced","frame":"victorian","surprises":false}';checks int:=0;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'copy-a@example.invalid','{"username":"copy_a"}'),(b,'copy-b@example.invalid','{"username":"copy_b"}'),(q,'copy-q@example.invalid','{"username":"copy_q"}');
 if has_function_privilege('anon','public.nova_get_appearance_copy(uuid)','EXECUTE')
 or has_function_privilege('anon','public.nova_write_appearance_copy(uuid,integer,text,jsonb)','EXECUTE')
 or has_function_privilege('service_role','public.nova_get_appearance_copy(uuid)','EXECUTE')
 or has_table_privilege('authenticated','nova_security.appearance_copies','SELECT')
 or has_table_privilege('authenticated','nova_security.appearance_copies','INSERT')
 or has_table_privilege('authenticated','nova_security.appearance_copies','UPDATE')
 or has_table_privilege('anon','nova_security.appearance_copies','SELECT')
 or has_table_privilege('service_role','nova_security.appearance_copies','SELECT')
 then raise exception 'unexpected direct privilege';end if; checks:=checks+8;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.nova_get_appearance_copy(a);if r<>'{"state":"empty","revision":0,"prefs":null}'::jsonb then raise exception 'not empty';end if;checks:=checks+1;
 r:=public.nova_write_appearance_copy(a,0,'save',p);if r->>'state'<>'saved' or r->>'revision'<>'1' or r->'prefs'<>p then raise exception 'save wrong';end if;checks:=checks+1;
 r:=public.nova_get_appearance_copy(a);if r->'prefs'<>p or r->>'revision'<>'1' then raise exception 'read wrong';end if;checks:=checks+1;
 r:=public.nova_write_appearance_copy(a,0,'save',p||'{"palette":"noir"}');if r->>'state'<>'conflict' then raise exception 'stale accepted';end if;checks:=checks+1;
 r:=public.nova_get_appearance_copy(a);if r->'prefs'<>p then raise exception 'conflict overwrote';end if;checks:=checks+1;
 begin perform public.nova_get_appearance_copy(b);raise exception 'foreign read';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_write_appearance_copy(b,0,'save',p);raise exception 'foreign write';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_write_appearance_copy(b,0,'clear',null);raise exception 'foreign delete';exception when insufficient_privilege then null;end;checks:=checks+1;
 foreach x in array array[null::jsonb,'null'::jsonb,'[]'::jsonb,p-'palette',p||'{"extra":"private"}',p||'{"background":"custom"}',p||'{"background":"blob:abc"}',p||'{"background":"https://example.invalid/x"}',p||'{"mode":null}',p||'{"surprises":"false"}',p||'{"effects":"javascript:"}',p||'{"frame":[]}',p||jsonb_build_object('palette',repeat('x',1500))]
 loop
  begin perform public.nova_write_appearance_copy(a,1,'save',x);raise exception 'invalid payload accepted %',x;exception when invalid_parameter_value then null;end;checks:=checks+1;
 end loop;
 begin perform public.nova_write_appearance_copy(a,-1,'save',p);raise exception 'negative rev';exception when invalid_parameter_value then null;end;checks:=checks+1;
 begin perform public.nova_write_appearance_copy(a,1,'clear',p);raise exception 'clear with content';exception when invalid_parameter_value then null;end;checks:=checks+1;
 r:=public.nova_write_appearance_copy(a,1,'save',p||'{"background":null}');if r->'prefs'->'background'<>'null'::jsonb or r->>'revision'<>'2' then raise exception 'device-only setting not omitted';end if;checks:=checks+1;
 r:=public.nova_write_appearance_copy(a,2,'clear',null);if r<>'{"state":"empty","revision":3,"prefs":null}'::jsonb then raise exception 'clear wrong';end if;checks:=checks+1;
 r:=public.nova_write_appearance_copy(a,2,'save',p);if r->>'state'<>'conflict' then raise exception 'cleared copy resurrected';end if;checks:=checks+1;
 r:=public.nova_get_appearance_copy(a);if r->'prefs'<>'null'::jsonb then raise exception 'cleared data retained';end if;checks:=checks+1;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 r:=public.nova_get_appearance_copy(b);if r->>'revision'<>'0' then raise exception 'other account copied';end if;checks:=checks+1;
 begin perform public.nova_get_appearance_copy(a);raise exception 'cross account data';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;
 update public.profiles set status='SUSPENDED' where id=b;
 set local role authenticated;
 begin perform public.nova_get_appearance_copy(b);raise exception 'inactive read';exception when insufficient_privilege then null;end;checks:=checks+1;
 begin perform public.nova_write_appearance_copy(b,0,'save',p);raise exception 'inactive write';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);set local role authenticated;
 begin perform public.nova_get_appearance_copy(a);raise exception 'missing actor';exception when insufficient_privilege then null;end;checks:=checks+1;
 reset role;
 perform set_config('request.jwt.claim.sub',q::text,true);set local role authenticated;
 for i in 0..11 loop
  r:=public.nova_write_appearance_copy(q,i,'save',p);if r->>'revision'<>(i+1)::text then raise exception 'rate setup';end if;checks:=checks+1;
 end loop;
 begin perform public.nova_write_appearance_copy(q,12,'save',p);raise exception 'rate bypass';exception when raise_exception then if sqlerrm<>'RATE_LIMITED' then raise;end if;end;checks:=checks+1;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 delete from auth.users where id=a or id=q;
 if exists(select 1 from nova_security.appearance_copies where owner_id in (a,q)) then raise exception 'cascade failed';end if;checks:=checks+1;
 raise notice 'Appearance copy: % assertions passed',checks;
end $$;
rollback;
