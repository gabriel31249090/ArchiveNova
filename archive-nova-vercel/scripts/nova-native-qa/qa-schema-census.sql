-- Read-only structural fingerprint. No user rows, function bodies, credentials or settings.
WITH inventory(category, item) AS (
  SELECT 'public_tables', jsonb_build_array(c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity)::text
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p')
  UNION ALL
  SELECT 'public_columns', jsonb_build_array(c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated)::text
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT schemaname||'_policies', jsonb_build_array(tablename,policyname,permissive,ARRAY(SELECT r::text FROM unnest(roles) r ORDER BY r::text COLLATE "C"),cmd,qual,with_check)::text
  FROM pg_policies WHERE schemaname IN ('public','storage')
  UNION ALL
  SELECT 'public_anon_security_definers', jsonb_build_array(p.proname,pg_get_function_identity_arguments(p.oid))::text
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon',p.oid,'EXECUTE')
  UNION ALL
  SELECT 'public_security_definer_grants', jsonb_build_array(p.proname,pg_get_function_identity_arguments(p.oid),has_function_privilege('anon',p.oid,'EXECUTE'),has_function_privilege('authenticated',p.oid,'EXECUTE'),has_function_privilege('service_role',p.oid,'EXECUTE'))::text
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prosecdef
  UNION ALL
  SELECT 'auth_users_custom_triggers',jsonb_build_array(t.tgname,t.tgenabled,t.tgtype,p.proname)::text
  FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid
  WHERE n.nspname='auth' AND c.relname='users' AND NOT t.tgisinternal
)
SELECT category,count(*)::int AS count,md5(string_agg(item,E'\n' ORDER BY item COLLATE "C")) AS fingerprint FROM inventory GROUP BY category ORDER BY category COLLATE "C";
