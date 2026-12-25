begin;
do $$
declare a uuid:=gen_random_uuid();r jsonb;rev int:=0;palette text;
p jsonb:='{"mode":"light","palette":"classic","background":"plain","effects":"full","frame":"archive","surprises":true}';
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-palette-copy@example.invalid','{"username":"qa_palette_copy"}');
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 foreach palette in array array['forest','coffee','lavender','aero'] loop
  r:=public.nova_write_appearance_copy(a,rev,'save',p||jsonb_build_object('palette',palette));rev:=rev+1;
  if r->>'state'<>'saved' or r->'prefs'->>'palette'<>palette or (r->>'revision')::int<>rev then raise exception 'new palette copy failed';end if;
 end loop;
 begin perform public.nova_write_appearance_copy(a,rev,'save',p||'{"primary":"#abcdef"}');raise exception 'local accent sync accepted';exception when invalid_parameter_value then null;end;
 begin perform public.nova_write_appearance_copy(a,rev,'save',p||'{"palette":"url(evil)"}');raise exception 'arbitrary palette accepted';exception when invalid_parameter_value then null;end;
 reset role;
end $$;
rollback;
