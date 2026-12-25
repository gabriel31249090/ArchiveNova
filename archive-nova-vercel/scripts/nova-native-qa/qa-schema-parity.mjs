// Compare a disposable local Postgres reconstruction to a read-only hosted metadata census.
// No network database access, real rows or environment credentials are used.
import EmbeddedPostgres from 'embedded-postgres'
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const census=readFileSync(new URL('./qa-schema-census.sql',import.meta.url),'utf8')
const dir=mkdtempSync(join(tmpdir(),'nova-qa-parity-'))
const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password:randomUUID(),port:55443,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c
try {
 await pg.initialise();await pg.start();c=pg.getPgClient();await c.connect()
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

 const files=readdirSync(root).filter(f=>f.endsWith('.sql')).sort()
 assert(files.length>=82)
 assert.equal(files[40],'20261224050600_nova_queue_adaptive_capacity_stage.sql')
 const rows={}
 for(let i=0;i<files.length;i++){
  let sql=readFileSync(join(root,files[i]),'utf8')
  if(files[i]==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron API fixture')
  await c.query(sql)
  if([41,45,49,53,58,62,66,71,76,82].includes(i+1)||i===files.length-1)rows[i+1]=(await c.query(census)).rows
 }
 console.log('CENSUS '+JSON.stringify({scope:'disposable local native PostgreSQL; Auth/Storage/cron stubs',count:files.length,rows}))
 if(process.argv.includes('--bookmarks')){
   await c.query(readFileSync(new URL('./local-qa-library-bookmarks.sql',import.meta.url),'utf8'))
   console.log('PASS saved-bookmark library fixtures')
 }
 if(process.env.NOVA_QA_CENSUS_BASELINE){
  const hosted=JSON.parse(readFileSync(process.env.NOVA_QA_CENSUS_BASELINE,'utf8'))
  const local=rows[41],diffs=[]
  assert.equal(hosted.length,local.length,'census categories differ')
  assert.equal(new Set(hosted.map(row=>row.category)).size,hosted.length,'duplicated category')
  for(const h of hosted){const l=local.find(x=>x.category===h.category);if(!l||l.count!==h.count||l.fingerprint!==h.fingerprint)diffs.push({category:h.category,hostedCount:h.count,localCount:l?.count??null,hashSame:l?.fingerprint===h.fingerprint})}
  console.log('PARITY '+JSON.stringify({matched:hosted.length-diffs.length,total:hosted.length,diffs,scope:'metadata only; identical fingerprints do not prove behavior'}))
  assert.equal(diffs.length,0,'Metadata drift: hold pending migration batch')
 }
}finally{await c?.end();await pg.stop();rmSync(dir,{recursive:true,force:true})}
