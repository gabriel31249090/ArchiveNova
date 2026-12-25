// Reconstruct source baseline #41 and verify a local-only checkpoint against hosted structural metadata.
// No network database access, real rows or environment credentials are used.
import EmbeddedPostgres from 'embedded-postgres'
import {readFileSync,readdirSync,mkdtempSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const census=readFileSync(new URL('./qa-schema-census.sql',import.meta.url),'utf8')
const dir=mkdtempSync(join(tmpdir(),'nova-qa-parity-'))
const password=randomUUID()
const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password,port:55443,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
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

 const expected=JSON.parse(readFileSync(process.env.NOVA_QA_CENSUS_BASELINE,'utf8'))
 const out=process.env.NOVA_CHECKPOINT_OUTPUT,bin=process.env.NOVA_PG_CLIENT_BIN
 if(!out||!bin)throw Error('Explicit local checkpoint output and PostgreSQL client required')
 for(let i=0;i<41;i++){
  let sql=readFileSync(join(root,files[i]),'utf8')
  if(files[i]==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron API fixture')
  await c.query(sql)
 }
 const actual=(await c.query(census)).rows
 assert.deepEqual(actual,expected)
 const sourceAccounts=(await c.query('select count(*)::int n from auth.users')).rows[0].n;assert.equal(sourceAccounts,0)
 const env={...process.env,PGPASSWORD:password}
 const args=['-h','127.0.0.1','-p','55443','-U','postgres']
 const run=(name,extra)=>execFileSync(join(bin,name),[...args,...extra],{env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024})
 await c.query('create database nova_restore_checkpoint template template0')
 run('pg_dump',['-d','postgres','--format=custom','--file',out])
 run('pg_restore',['-d','nova_restore_checkpoint','--exit-on-error','--single-transaction',out])
 const restored=pg.getPgClient('nova_restore_checkpoint');await restored.connect()
 try{
  assert.deepEqual((await restored.query(census)).rows,expected)
  assert.equal((await restored.query('select count(*)::int n from auth.users')).rows[0].n,0)
  const info={scope:'local reconstruction of source migrations 1–41, no hosted database dump or real account data',migrations:41,categoriesMatched:expected.length,sourceAccounts,bytes:statSync(out).size,sha256:createHash('sha256').update(readFileSync(out)).digest('hex'),restore:'separate disposable local database verified against fresh hosted structural census'}
  writeFileSync(out+'.json',JSON.stringify(info,null,2)+'\n');console.log('CHECKPOINT '+JSON.stringify(info))
 }finally{await restored.end()}
}finally{await c?.end();await pg.stop();rmSync(dir,{recursive:true,force:true})}
