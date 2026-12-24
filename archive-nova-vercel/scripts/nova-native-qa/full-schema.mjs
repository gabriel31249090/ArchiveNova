import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const migrations=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-full-schema-')),user:'postgres',password:randomUUID(),port:55436,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c, passed=0, active=''
try {
 await pg.initialise(); await pg.start(); c=pg.getPgClient(); await c.connect()
 // Minimal platform fixtures. This does not simulate GoTrue, REST, object storage or the cron scheduler.
 await c.query(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage; create schema extensions; create schema cron;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null);
 alter table storage.objects enable row level security;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:greatest(cardinality(string_to_array(name,'/'))-1,0)]$$;
 create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text);
 create function cron.schedule(jobname text,schedule text,command text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values(jobname,schedule,command) on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
 `)
 const files=readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort()
 const sqlFor=(f, batch=false)=>{
   let sql=readFileSync(join(migrations,f),'utf8')
   // pg_cron isn't installed in embedded PG. Replace only its installation statement, retaining the SQL schedule stub.
   if(f==='202609150011_novashield_background_queue.sql') sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron API fixture')
   // Historical migration has its own transaction; remove only known outer delimiters in batch mode.
   if(batch && f==='202609140006_admin_security_center.sql') sql=sql.replace(/^begin;$/m,'').replace(/^commit;$/m,'')
   return sql
 }
 const grouped=process.argv.includes('--batch')
 for (const f of grouped ? files.slice(0,4) : files) {
   active=f
   await c.query(sqlFor(f)); passed++; console.log('PASS',f)
 }
 if(grouped){
   const remaining=files.slice(4)
   active='remaining 22 migrations in one transaction'
   await c.query('begin;\n'+remaining.map(f=>'-- '+f+'\n'+sqlFor(f,true)).join('\n')+
     "\ndelete from cron.job where jobname in ('archive_nova_publish_scheduled','archivenova-novashield-pending');\ncommit;")
   passed+=remaining.length
   console.log('PASS batch',remaining.length)
 }
 const {rows:[counts]}=await c.query(`select
 (select count(*)::int from pg_tables where schemaname='public') tables,
 (select count(*)::int from pg_policies where schemaname='public') policies,
 (select count(*)::int from pg_tables where schemaname='public' and not rowsecurity) unprotected_tables`)
 console.log(JSON.stringify({passed,...counts,fixture:'native Postgres; auth/storage/cron platform stubs'}))
 assert.equal(passed,files.length)
 assert.equal(counts.unprotected_tables,0)
 assert.ok(counts.tables>=60)
 assert.ok(counts.policies>=150)
} catch(e) { console.error('FAILED',active,e.message,e.code,e.position,e.detail,e.hint); process.exitCode=1 }
finally {if(c) await c.end(); await pg.stop()}
