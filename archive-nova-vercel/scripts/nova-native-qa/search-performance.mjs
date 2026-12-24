import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const migrations=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-search-bench-')),user:'postgres',password:randomUUID(),port:55450,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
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
 const target='20261224093100_nova_search_taxonomy_efficiency.sql'
 for(const f of files.filter(f=>f<target)){
  active=f;let sql=readFileSync(join(migrations,f),'utf8')
  if(f==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron fixture')
  await c.query(sql)
 }
 const sig='public.search_works(text,text,text,text,bigint,text,text,boolean,text,integer,integer)'
 const def=(await c.query('select pg_get_functiondef($1::regprocedure) d',[sig])).rows[0].d
 await c.query(def.replace('FUNCTION public.search_works(','FUNCTION public.qa_legacy_search_works('))
 await c.query(readFileSync(join(migrations,target),'utf8'))
 const author=randomUUID(),reader=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-search-author@example.invalid'),($2,'qa-search-reader@example.invalid')",[author,reader])
 await c.query("insert into public.fandoms(name,slug) select 'Synthetic fandom '||i,'synthetic-'||i from generate_series(1,80) i")
 await c.query("insert into public.tags(name,slug,type) select 'Synthetic tag '||i,'synthetic-tag-'||i,'FREEFORM' from generate_series(1,80) i")
 await c.query(`insert into public.works(creator_id,title,summary,rating,visibility,status,word_count,published_at,updated_at,deleted_at,kudos_count,hits_count)
 select $1,'Synthetic work '||i,case when i%31=0 then 'Rare summary flag' else 'Fictional placeholder' end,
 case when i%19=0 then 'MATURE' when i%23=0 then 'EXPLICIT' else 'GENERAL' end,
 case when i%7=0 then 'PRIVATE' when i%11=0 then 'REGISTERED' else 'PUBLIC' end,
 case when i%13=0 then 'DRAFT' when i%5=0 then 'COMPLETE' else 'ONGOING' end,
 (i%5000)+1,now()-i*interval '1 minute',now()-i*interval '1 minute',case when i%17=0 then now() else null end,i%100,i%500
 from generate_series(1,4000) i`,[author])
 for(const [table,col,data] of [['work_fandoms','fandom_id','fandoms'],['work_tags','tag_id','tags']]){
  await c.query(`insert into public.${table}(work_id,${col}) select w.id,f.id
  from (select id,row_number() over(order by id) n from public.works) w
  join (select id,row_number() over(order by id) n from public.${data}) f
  on f.n in ((w.n%80)+1,((w.n+19)%80)+1,((w.n+37)%80)+1)`)
 }
 const first=(await c.query("select id from public.works where title='Synthetic work 1'")).rows[0].id
 await c.query('insert into public.kudos(work_id,user_id) values($1,$2)',[first,reader])
 await c.query('insert into public.bookmarks(work_id,user_id,private) values($1,$2,true)',[first,reader])
 await c.query('analyze public.works;analyze public.work_tags;analyze public.work_fandoms;analyze public.tags;analyze public.fandoms;analyze public.profiles')
 const cases=[
 ['home',[]],['title',['Synthetic work 1']],['summary',['Rare summary flag']],['author',['qa_search_author']],
 ['fandom',['synthetic fandom 60']],['tag',['synthetic tag 60']],['miss',['missing needle']],
 ['wildcard',['%']],['filters',['', 'synthetic-1','GENERAL','COMPLETE',100,'synthetic tag','synthetic tag 80',true,'long',18,3]],
 ['hot',['synthetic tag 6',null,null,null,0,null,null,false,'hot',18,10]]
 ]
 let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
 const query=(name,args)=>c.query('select * from public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args).then(r=>r.rows)
 const run=async(role,uid,benchmark,ageGuard=false)=>{
  await c.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await c.query('set role '+role)
  const results={}
  try{
   for(const [label,args] of cases){
    console.log('CASE',role,label,benchmark)
    const a=await query('qa_legacy_search_works',args),b=await query('search_works',args)
    eq(b,a);eq(b.every(row=>row.visibility==='PUBLIC'&&row.status!=='DRAFT'),true)
    if(ageGuard)eq(b.every(row=>['GENERAL','TEEN'].includes(row.rating)),true)
    if(label==='home'){
     const r=b.find(row=>row.id===first);eq(!!r,true);eq(r.kudosed,role==='authenticated');eq(r.bookmarked,role==='authenticated')
    }
    if(benchmark&&['home','title','fandom','tag','miss'].includes(label)){
     let old=[],next=[]
     for(let i=0;i<3;i++){for(const [name,times] of(i%2?[['search_works',next],['qa_legacy_search_works',old]]:[['qa_legacy_search_works',old],['search_works',next]])){const t=performance.now();await query(name,args);times.push(performance.now()-t)}}
     const plans={}
     for(const [kind,name] of [['before','qa_legacy_search_works'],['after','search_works']]){
      const plan=(await c.query('explain (analyze,buffers,format json) select * from public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args)).rows[0]['QUERY PLAN'][0]
      plans[kind]={sharedHitBlocks:plan.Plan['Shared Hit Blocks'],executionMs:plan['Execution Time']}
     }
     results[label]={plans,beforeMs:+old.sort((a,b)=>a-b)[1].toFixed(2),afterMs:+next.sort((a,b)=>a-b)[1].toFixed(2),rows:b.length,total:b[0]?.total_count||0}
    }
   }
  }finally{await c.query('reset role')}
  return results
 }
 const results=await run('anon','',true)
 await run('authenticated',reader,false)
 // Verify conditional age guard and private rows remain filtered by RLS.
 await c.query('update nova_security.public_age_guard set enabled=true where singleton')
 await run('anon','',false,true);await run('authenticated',reader,false,true)
 for(const role of ['anon','authenticated'])eq((await c.query("select has_function_privilege($1,$2,'EXECUTE') ok",[role,sig])).rows[0].ok,true)
 eq((await c.query('select prosecdef from pg_proc where oid=$1::regprocedure',[sig])).rows[0].prosecdef,false)
 await c.query("update public.profiles set status='SUSPENDED' where id=$1",[author])
 await c.query("select set_config('request.jwt.claim.sub','',false)");await c.query('set role anon')
 try{eq(await query('search_works',[]),[]);eq(await query('qa_legacy_search_works',[]),[])}finally{await c.query('reset role')}
 console.log(JSON.stringify({checks,works:4000,links:24000,results,production:false}))
} catch(e){console.error('Failed',active,e);process.exitCode=1}
finally{await c?.end();await pg.stop()}
