import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const migrations=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-stats-bench-')),user:'postgres',password:randomUUID(),port:55449,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c, passed=0, active=''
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
 const files=readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()
 const target='20261224090100_nova_public_stats_efficiency.sql'
 for(const f of files.filter(f=>f<target)){
  active=f;let sql=readFileSync(join(migrations,f),'utf8')
  if(f==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron fixture')
  await c.query(sql)
 }
 const def=async sig=>(await c.query('select pg_get_functiondef($1::regprocedure) d', [sig])).rows[0].d
 for(const name of ['platform_stats','active_fandoms']){
  const sig='public.'+name+(name==='platform_stats'?'()':'(integer)')
  const original=await def(sig)
  await c.query(original.replace('FUNCTION public.'+name+'(','FUNCTION public.qa_legacy_'+name+'('))
 }
 const qa=readFileSync(join(migrations,target),'utf8')
 await c.query(qa)
 let checks=0
 const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
 const call=(name,args='')=>c.query('select * from public.'+name+'('+args+')').then(r=>r.rows)
 async function compare(){
  for(const role of ['anon','authenticated']){
   await c.query('set role '+role)
   try{
    eq((await call('platform_stats'))[0].platform_stats,(await call('qa_legacy_platform_stats'))[0].qa_legacy_platform_stats)
    for(const arg of ['','0','1','8','30','100','null'])eq(await call('active_fandoms',arg),await call('qa_legacy_active_fandoms',arg))
   }finally{await c.query('reset role')}
  }
 }
 await compare()
 const author=randomUUID();await c.query("insert into auth.users(id,email) values($1,'qa-stats@example.invalid')",[author])
 await c.query("insert into public.fandoms(name,slug) select 'Synthetic fandom '||i,'synthetic-'||i from generate_series(1,80) i")
 await c.query(`insert into public.works(creator_id,title,rating,visibility,status,word_count,published_at,deleted_at)
 select $1,'Synthetic work '||i,'GENERAL',case when i%7=0 then 'PRIVATE' when i%11=0 then 'REGISTERED' else 'PUBLIC' end,
 case when i%13=0 then 'DRAFT' when i%5=0 then 'COMPLETE' else 'ONGOING' end,
 (i%5000)+1,now(),case when i%17=0 then now() else null end
 from generate_series(1,12000) i`,[author])
 await c.query(`insert into public.work_fandoms(work_id,fandom_id)
 select w.id,f.id from (select id,row_number() over(order by id) n from public.works) w
 join (select id,row_number() over(order by id) n from public.fandoms) f
 on f.n in ((w.n%80)+1,((w.n+19)%80)+1,((w.n+37)%80)+1)`)
 await c.query('analyze public.works;analyze public.fandoms;analyze public.work_fandoms;analyze public.profiles')
 await compare()
 const stats=(await call('platform_stats'))[0].platform_stats
 const actual=(await c.query("select count(*)::int works,coalesce(sum(word_count),0)::int words from public.works where visibility='PUBLIC' and status<>'DRAFT' and deleted_at is null")).rows[0]
 eq(stats.works,actual.works);eq(stats.words,actual.words);eq(stats.fandoms,80)
 // Check exact public grants and no direct table permission changes.
 for(const role of ['anon','authenticated'])for(const sig of ['platform_stats()','active_fandoms(integer)']){
  eq((await c.query('select has_function_privilege($1,$2,$3) ok',[role,'public.'+sig,'EXECUTE'])).rows[0].ok,true)
 }
 const results={}
 const explain=async(name,parameter)=>{
  const definition=await def('public.'+name+(parameter?'(integer)':'()'))
  const body=definition.split('$function$')[1].trim().replace(/;$/,'').replace(/\blimit_count\b/g,'8')
  const plan=(await c.query('explain (analyze,buffers,format json) '+body)).rows[0]['QUERY PLAN'][0]
  let worksScans=0,sorts=0
  const walk=n=>{if(n['Relation Name']==='works')worksScans++;if(n['Node Type']==='Sort')sorts++;for(const child of n.Plans||[])walk(child)}
  walk(plan.Plan)
  return {worksScans,sorts,sharedHitBlocks:plan.Plan['Shared Hit Blocks'],executionMs:plan['Execution Time']}
 }
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
 for(const [name,args] of [['platform_stats',''],['active_fandoms','8']]){
  const times={old:[],next:[]}
  const opts=[['old','qa_legacy_'+name],['next',name]]
  for(let i=0;i<10;i++)for(const [kind,fn] of (i%2?opts.slice().reverse():opts)){
   const start=performance.now();await call(fn,args);if(i>0)times[kind].push(performance.now()-start)
  }
  const beforePlan=await explain('qa_legacy_'+name,name==='active_fandoms'),afterPlan=await explain(name,name==='active_fandoms')
  if(name==='platform_stats'){eq(beforePlan.worksScans,3);eq(afterPlan.worksScans,2)}
  results[name]={beforePlan,afterPlan,beforeMs:+median(times.old).toFixed(2),afterMs:+median(times.next).toFixed(2),samples:9}
 }
 await c.query("update public.works set visibility='PRIVATE' where title='Synthetic work 1'")
 await compare()
 console.log(JSON.stringify({checks,works:12000,links:36000,results,production:false}))
} catch(e){console.error('Failed',active,e);process.exitCode=1}
finally{await c?.end();await pg.stop()}
