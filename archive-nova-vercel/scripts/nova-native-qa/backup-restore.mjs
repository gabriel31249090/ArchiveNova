import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID, createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
const migrations=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const password=randomUUID(),port=55442
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-backup-qa-')),user:'postgres',password,port,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c,restored,checks=0
const workdir=mkdtempSync(join(tmpdir(),'nova-backup-artifact-'))
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const clientBin=process.env.NOVA_PG_CLIENT_BIN
if(!clientBin)throw Error('Set NOVA_PG_CLIENT_BIN to official PostgreSQL 17 client directory')
const run=(name,args)=>execFileSync(join(clientBin,name),args,{env:{...process.env,PGPASSWORD:password},encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024})
try {
 await pg.initialise(); await pg.start(); c=pg.getPgClient(); await c.connect()
 // Minimal platform fixtures. This does not simulate GoTrue, REST, object storage or the cron scheduler.
 await c.query(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage; create schema extensions; create schema cron;
 -- Mimic Supabase hosted function default privileges, observed via QA advisors.
 alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
 alter default privileges in schema public grant select,insert,update,delete on tables to anon, authenticated, service_role;
 alter default privileges in schema public grant usage,select on sequences to anon, authenticated, service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
 grant usage on schema auth to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null);
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated,service_role;
 grant select on storage.objects to anon;
 grant select,insert,update,delete on storage.objects to authenticated;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:greatest(cardinality(string_to_array(name,'/'))-1,0)]$$;
 create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text);
 create function cron.schedule(jobname text,schedule text,command text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values(jobname,schedule,command) on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
 `)
 const files=readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort()
 for(const file of files){
  let sql=readFileSync(join(migrations,file),'utf8')
  if(file==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron fixture')
  await c.query(sql)
 }
 const a=randomUUID(),b=randomUUID(),m=randomUUID(),published=randomUUID(),privateWork=randomUUID(),chapter=randomUUID(),privateChapter=randomUUID(),ticket=randomUUID(),series=randomUUID(),collection=randomUUID(),shelf=randomUUID()
 await c.query(`insert into auth.users(id,email,raw_user_meta_data) values($1,'backup-a@example.invalid','{"username":"backup_author"}'),($2,'backup-b@example.invalid','{"username":"backup_reader"}'),($3,'backup-m@example.invalid','{"username":"backup_mod"}')`,[a,b,m])
 await c.query("update public.profiles set role='MODERATOR' where id=$1",[m])
 await c.query("insert into public.works(id,creator_id,title,rating,visibility,status,published_at) values($1,$3,'QA public work','GENERAL','PUBLIC','ONGOING',now()),($2,$3,'QA private work','GENERAL','PRIVATE','DRAFT',null)",[published,privateWork,a])
 await c.query("insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values($1,$3,1,'QA chapter','Fictional public manuscript','PUBLISHED',now()),($2,$4,1,'QA private chapter','Fictional private manuscript','DRAFT',null)",[chapter,privateChapter,published,privateWork])
 await c.query("insert into public.series(id,owner_id,title,visibility) values($1,$2,'QA backup series','PUBLIC')",[series,a])
 await c.query("insert into public.collections(id,owner_id,name,slug,visibility) values($1,$2,'QA backup collection','qa-backup-collection','PUBLIC')",[collection,a])
 await c.query("insert into public.shelves(id,owner_id,name,slug,visibility) values($1,$2,'QA backup shelf','qa-backup-shelf','PUBLIC')",[shelf,a])
 await c.query("insert into public.series_works(series_id,work_id,position) values($1,$2,1),($1,$3,2)",[series,published,privateWork])
 await c.query("insert into public.collection_works(collection_id,work_id,added_by) values($1,$2,$4),($1,$3,$4)",[collection,published,privateWork,a])
 await c.query("insert into public.shelf_items(shelf_id,work_id,position,note) values($1,$2,1,'QA public note'),($1,$3,2,'QA private note')",[shelf,published,privateWork])
 await c.query("update nova_legal.settings set enabled=true,version='qa-backup-v1' where singleton")
 eq((await c.query("select public.nova_legal_accept($1,'qa-backup-v1') value",[b])).rows[0].value,'accepted')
 await c.query("update nova_legal.settings set enabled=false where singleton")
 await c.query("update nova_queue.settings set enabled=true,capacity=2 where singleton")
 eq((await c.query('select public.nova_queue_poll($1) value',[ticket])).rows[0].value.state,'admitted')
 await c.query("update nova_queue.settings set enabled=false,capacity=300 where singleton")
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 await c.query('set role authenticated')
 const report=(await c.query("select public.submit_report($1,null,'OTHER','Fictional QA backup report') id",[published])).rows[0].id
 await c.query('reset role')
 await c.query("select set_config('request.jwt.claim.sub','',false)")
 // Preserve all source rows and all schema object counts; no actual storage object bytes
 // or hosted auth credentials are present in the disposable test.
 const snapshot=async(client)=>{
  const result={}
  const tables=(await client.query("select schemaname,tablename,rowsecurity from pg_tables where schemaname not in ('pg_catalog','information_schema') and schemaname not like 'pg_%' order by 1,2")).rows
  for(const row of tables){
   const identifier=x=>'"'+x.replace(/"/g,'""')+'"'
   const t=identifier(row.schemaname)+'.'+identifier(row.tablename)
   const data=(await client.query("select count(*)::int n,md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by to_jsonb(t)::text),'')) digest from "+t+" t")).rows[0]
   result[t]={...data,rls:row.rowsecurity}
  }
  return result
 }
 // Include newer private media ledgers and synthetic scrubbed tombstones in the
 // dump. These are local disposable records; no object bytes or hosted media.
 const profileAsset=randomUUID(),coverAsset=randomUUID()
 await c.query("insert into nova_profile_media.asset_history(asset_id,retired_at,completed_at) values($1,now(),now())",[profileAsset])
 await c.query("insert into nova_work_cover_private.asset_history(asset_id,retired_at,completed_at) values($1,now(),now())",[coverAsset])
 await c.query("insert into nova_profile_media.reports(reporter_id,owner_id,kind,asset_id,reason,details) values($1,$2,'avatar',$3,'OTHER','Fictional QA media report')",[b,a,profileAsset])
 const before=await snapshot(c)
 // Compare effective grants and security-definer metadata, not just schema counts.
 const securitySnapshot=async(client)=>{
  const functions=(await client.query(`select n.nspname as schema,p.proname,pg_get_function_identity_arguments(p.oid) as args,p.prosecdef,p.proconfig,
    has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec,has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,has_function_privilege('service_role',p.oid,'EXECUTE') as service_exec
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' order by 1,2,3`)).rows
  const relations=(await client.query(`select n.nspname as schema, c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,
    has_table_privilege('anon',c.oid,'SELECT') as anon_select,has_table_privilege('anon',c.oid,'INSERT') as anon_insert,has_table_privilege('anon',c.oid,'UPDATE') as anon_update,has_table_privilege('anon',c.oid,'DELETE') as anon_delete,
    has_table_privilege('authenticated',c.oid,'SELECT') as auth_select,has_table_privilege('authenticated',c.oid,'INSERT') as auth_insert,has_table_privilege('authenticated',c.oid,'UPDATE') as auth_update,has_table_privilege('authenticated',c.oid,'DELETE') as auth_delete,
    has_table_privilege('service_role',c.oid,'SELECT') as service_select,has_table_privilege('service_role',c.oid,'INSERT') as service_insert,has_table_privilege('service_role',c.oid,'UPDATE') as service_update,has_table_privilege('service_role',c.oid,'DELETE') as service_delete
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','f') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' order by 1,2`)).rows
  const schemas=(await client.query(`select nspname,has_schema_privilege('anon',oid,'USAGE') as anon_usage,has_schema_privilege('authenticated',oid,'USAGE') as auth_usage,has_schema_privilege('service_role',oid,'USAGE') as service_usage from pg_namespace where nspname not in ('pg_catalog','information_schema') and nspname not like 'pg_%' order by 1`)).rows
  return {functions,relations,schemas}
 }
 const beforeSecurity=await securitySnapshot(c)
 const beforePolicies=(await c.query("select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies order by 1,2,3")).rows
 if(process.env.NOVA_QA_POLICY_INVENTORY){
  // Inventory only local synthetic PostgreSQL metadata; no stored values.
  const relations=new Map(beforeSecurity.relations.map(r=>[r.schema+'.'+r.relname,r]))
  const columnGrants=(await c.query(`select n.nspname schema,c.relname,a.attname,
   has_column_privilege('anon',c.oid,a.attnum,'SELECT') anon_select,
   has_column_privilege('authenticated',c.oid,a.attnum,'SELECT') auth_select,
   has_column_privilege('anon',c.oid,a.attnum,'INSERT') anon_insert,
   has_column_privilege('authenticated',c.oid,a.attnum,'INSERT') auth_insert,
   has_column_privilege('anon',c.oid,a.attnum,'UPDATE') anon_update,
   has_column_privilege('authenticated',c.oid,a.attnum,'UPDATE') auth_update
   from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
   where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m','f') and n.nspname not like 'pg_%' and n.nspname not in ('pg_catalog','information_schema') order by 1,2,3`)).rows.filter(col=>{
    const rel=relations.get(col.schema+'.'+col.relname)
    return ['anon_select','auth_select','anon_insert','auth_insert','anon_update','auth_update'].some(p=>col[p]&&!rel?.[p])
   })
  const broad=v=>v===null||/^\(?\s*true\s*\)?$/i.test(v)
  const policies=beforePolicies.map(p=>{
   const rel=relations.get(p.schemaname+'.'+p.tablename),ops=p.cmd==='ALL'?['select','insert','update','delete']:[p.cmd.toLowerCase()]
   const effective=[]
   for(const [role,prefix] of [['anon','anon'],['authenticated','auth']]){
    if(!(p.roles.includes('public')||p.roles.includes(role)))continue
    for(const op of ops){const name=prefix+'_'+op
     if(rel?.[name]||columnGrants.some(c=>c.schema===p.schemaname&&c.relname===p.tablename&&c[name]))effective.push(role+':'+op)
    }
   }
   const broadWrite=effective.some(e=>{const op=e.split(':')[1];return op==='insert'?broad(p.with_check):op==='update'?broad(p.qual)||broad(p.with_check??p.qual):op==='delete'?broad(p.qual):false})
   return {...p,effective,broadWrite}
  })
  const callableDefiners=beforeSecurity.functions.filter(f=>f.prosecdef&&(f.anon_exec||f.auth_exec))
  const missingSearchPath=callableDefiners.filter(f=>!(f.proconfig||[]).some(v=>v.startsWith('search_path=')))
  const exposedRelations=beforeSecurity.relations.filter(r=>r.relkind==='r'&&!r.relrowsecurity&&(r.anon_select||r.auth_select||r.anon_insert||r.auth_insert||r.anon_update||r.auth_update||r.anon_delete||r.auth_delete))
  const report={scope:'local synthetic PostgreSQL; effective table/column grants and policy metadata only; not formal semantic review or hosted',policies,columnGrants,callableDefiners,missingSearchPath,exposedRelations}
  writeFileSync(process.env.NOVA_QA_POLICY_INVENTORY,JSON.stringify(report,null,2)+'\n')
  console.log('POLICY_INVENTORY '+JSON.stringify({policies:policies.length,columnGrants:columnGrants.length,broadWrite:policies.filter(p=>p.broadWrite).length,callableDefiners:callableDefiners.length,missingSearchPath:missingSearchPath.length,exposedRelations:exposedRelations.length}))
 }
 // Physical platform roles are pre-provisioned in this fresh DB's local cluster.
 // Do not use --clean, --create, network destinations, or any production data.
 await c.query('create database nova_restore_fixture template template0')
 const file=join(workdir,'fixture.dump'),dbArgs=['-h','127.0.0.1','-p',String(port),'-U','postgres']
 const started=performance.now()
 run('pg_dump',[...dbArgs,'-d','postgres','--format=custom','--file',file])
 const dumpMs=Math.round(performance.now()-started),digest=createHash('sha256').update(readFileSync(file)).digest('hex')
 eq(digest.length,64)
 const listing=run('pg_restore',['--list',file])
 for(const expected of ['TABLE DATA public works','TABLE DATA auth users','TABLE DATA nova_queue tickets','TABLE DATA nova_legal acceptances','TABLE DATA nova_profile_media asset_history','TABLE DATA nova_work_cover_private asset_history'])eq(listing.includes(expected),true)
 const restoreStart=performance.now()
 run('pg_restore',[...dbArgs,'-d','nova_restore_fixture','--exit-on-error','--single-transaction',file])
 const restoreMs=Math.round(performance.now()-restoreStart)
 restored=pg.getPgClient('nova_restore_fixture');await restored.connect()
 const after=await snapshot(restored)
 const afterSecurity=await securitySnapshot(restored)
 eq(afterSecurity,beforeSecurity)
 for(const [schema,asset] of [['nova_profile_media',profileAsset],['nova_work_cover_private',coverAsset]]){eq((await restored.query("select count(*)::int n from "+schema+".asset_history where asset_id=$1 and completed_at is not null and owner_id is null",[asset])).rows[0].n,1);eq((await restored.query("select has_table_privilege('anon',$1,'SELECT') allowed",[schema+'.asset_history'])).rows[0].allowed,false)}
 eq(Object.keys(after),Object.keys(before))
 for(const k of Object.keys(before))eq(after[k],before[k])
 // PostgreSQL deparses three known visibility text[] casts differently after
 // dump/restore. Accept only that exact equivalent expression; all other
 // policy metadata and expressions must match byte-for-byte.
 const canonical=rows=>rows.map(r=>({...r,qual:r.qual?.replace("((ARRAY['PUBLIC'::character varying, 'UNLISTED'::character varying])::text[])","(ARRAY[('PUBLIC'::character varying)::text, ('UNLISTED'::character varying)::text])")??null}))
 eq(canonical((await restored.query("select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies order by 1,2,3")).rows),canonical(beforePolicies))
 eq((await restored.query("select enabled,capacity from nova_queue.settings where singleton")).rows[0],{enabled:false,capacity:300})
 eq((await restored.query("select enabled,version from nova_legal.settings where singleton")).rows[0],{enabled:false,version:'qa-backup-v1'})
 eq((await restored.query("select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity")).rows[0].n,0)
 eq((await restored.query("select has_function_privilege('anon','public.nova_queue_poll(uuid)','EXECUTE') allowed")).rows[0].allowed,false)
 eq((await restored.query("select has_function_privilege('service_role','public.nova_queue_poll(uuid)','EXECUTE') allowed")).rows[0].allowed,true)
 eq((await restored.query("select has_table_privilege('authenticated','public.reports','INSERT') allowed")).rows[0].allowed,false)
 await restored.query('set role anon')
 eq((await restored.query('select title from public.works order by title')).rows,[{title:'QA public work'}])
 eq((await restored.query('select content from public.chapters')).rows,[{content:'Fictional public manuscript'}])
 for(const [table] of [['series_works'],['collection_works'],['shelf_items']])eq((await restored.query('select work_id from public.'+table)).rows,[{work_id:published}])
 await restored.query('reset role')
 await restored.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await restored.query('set role authenticated')
 eq((await restored.query('select title from public.works order by title')).rows,[{title:'QA private work'},{title:'QA public work'}])
 for(const table of ['series_works','collection_works','shelf_items'])eq((await restored.query('select count(*)::int n from public.'+table)).rows[0].n,2)
 await restored.query('reset role')
 await restored.query("select set_config('request.jwt.claim.sub',$1,false)",[m]);await restored.query('set role authenticated')
 eq((await restored.query("select count(*)::int n from public.reports where id=$1",[report])).rows[0].n,1)
 await restored.query("select public.resolve_report($1,'RESOLVED')",[report])
 eq((await restored.query("select status from public.reports where id=$1",[report])).rows[0].status,'RESOLVED')
 await restored.query('reset role')
 eq((await restored.query("select count(*)::int n from public.audit_log where entity_id=$1",[report])).rows[0].n,1)
 // Source not mutated by validating the restore.
 eq((await c.query("select status from public.reports where id=$1",[report])).rows[0].status,'OPEN')
 console.log(JSON.stringify({fixture:'PostgreSQL 17 logical backup and restore',migrations:files.length,tables:Object.keys(before).length,policies:beforePolicies.length,functionsWithGrants:beforeSecurity.functions.length,relationsWithGrants:beforeSecurity.relations.length,schemasWithGrants:beforeSecurity.schemas.length,bytes:statSync(file).size,dumpMs,restoreMs,assertions:checks,sourcePreserved:true,syntheticOnly:true,hosted:false,production:false}))
}catch(e){console.error('BACKUP_RESTORE_QA_FAILED',e.message);process.exitCode=1}
finally{await restored?.end();await c?.end();await pg.stop();rmSync(workdir,{recursive:true,force:true})}
