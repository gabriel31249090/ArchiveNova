import EmbeddedPostgres from 'embedded-postgres'
import pgPkg from 'pg'
import { readFileSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
const {Pool}=pgPkg
const root=fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
const count=Number(process.argv[2]??3000),capacity=300,connections=32
if(![100,300,500,1000,2000,3000].includes(count))throw Error('Choose a bounded local fixture size: 100, 300, 500, 1000, 2000 or 3000')
const waves=Math.ceil(count/capacity)
const DB_PORT=55434
const password=randomUUID()
const instance=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-queue-qa-')),user:'postgres',password,port:DB_PORT,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB','-c','max_connections=48']})
let pool,shuttingDown=false
let checks=0,processed=0,maxActive=0,latency=[]
function eq(a,b){assert.equal(a,b);checks++}
function yes(v){assert.ok(v);checks++}
const rand=randomUUID
try{
 await instance.initialise();await instance.start()
 pool=new Pool({host:'127.0.0.1',port:DB_PORT,user:'postgres',password,database:'postgres',max:connections,statement_timeout:30000})
 pool.on('error',error=>{ if(!shuttingDown){ console.error('Unexpected pool error:',error.message);process.exitCode=1 } })
 await pool.query("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, raw_app_meta_data jsonb, raw_user_meta_data jsonb);")
 for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql','20261224025216_nova_queue_signup_gate.sql','20261224035500_nova_queue_expired_claim_recovery.sql','20261224040200_nova_queue_bind_auth_user_id.sql','20261224045400_nova_queue_resume_existing.sql','20261224050100_nova_queue_admin_controls.sql','20261224050600_nova_queue_adaptive_capacity_stage.sql'])await pool.query(readFileSync(root+'/'+f,'utf8'))
 const call=async(name,args)=> (await pool.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result
 const poll=async(id)=>{const start=performance.now();const result=await call('nova_queue_poll',[id]);latency.push(performance.now()-start);return result}
 const claim=(id,exec,authId)=>call('nova_queue_claim_signup_v3',[id,exec,authId])
 const finish=(id,exec)=>call('nova_queue_finish_signup_v2',[id,exec])
 const createAuth=authId=>pool.query('insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values ($1,$2,$3) returning raw_app_meta_data',[authId,JSON.stringify({nova_legal:{terms_version:'qa'}}),'{}'])
 const active=async()=>{const n=(await pool.query('select count(*)::int n from nova_queue.tickets where finished_at is null and (claimed_at is not null or admitted_until>clock_timestamp())')).rows[0].n;maxActive=Math.max(maxActive,n);yes(n<=capacity);return n}
 eq((await poll(rand())).state,'disabled')
 const existing=rand();await pool.query('insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values($1,$2,$3)',[existing,'{}','{}'])
 await pool.query('update nova_queue.settings set enabled=true,capacity=$1',[capacity])
 const start=performance.now()
 const ids=Array.from({length:count},()=>rand())
 const first=await Promise.all(ids.map(async id=>({id,...await poll(id)})))
 const initialAdmissions=Math.min(count,capacity)
 eq(first.filter(x=>x.state==='admitted').length,initialAdmissions)
 eq(first.filter(x=>x.state==='waiting').length,count-initialAdmissions)
 eq(await active(),initialAdmissions)
 // Sequence assignment happens inside the same transactional admission lock.
 const initialOrder=(await pool.query('select id,admitted_until is not null admitted from nova_queue.tickets order by sequence_id')).rows
 eq(initialOrder.slice(0,initialAdmissions).every(r=>r.admitted),true)
 eq(initialOrder.slice(initialAdmissions).every(r=>!r.admitted),true)
 const firstLatency=latency.slice(1)
 const initialTime=performance.now()-start
 let current=first.filter(x=>x.state==='admitted').map(x=>x.id)
 for(let wave=1;wave<=waves;wave++){
   const waveSize=Math.min(capacity,count-processed)
   eq(current.length,waveSize)
   const pairs=await Promise.all(current.map(async id=>{
     const a=rand(),b=rand(),authA=rand(),authB=rand()
     const both=await Promise.all([claim(id,a,authA),claim(id,b,authB)])
     eq(both.filter(Boolean).length,1)
     return {id,execution:both[0]?a:b,authId:both[0]?authA:authB}
   }))
   eq(await active(),waveSize)
   // The claim stays counted even after its original admission TTL lapses.
   await pool.query("update nova_queue.tickets set admitted_until=clock_timestamp()-interval '1 sec' where claimed_at is not null and finished_at is null")
   const tail=(await pool.query('select id from nova_queue.tickets where admitted_until is null and finished_at is null order by sequence_id desc limit 1')).rows[0]?.id
   if(tail){await pool.query("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 sec' where id=$1",[tail]);eq((await poll(tail)).state,'waiting')}
   // Two simultaneous inserts using the same claim must yield one success.
   const race=await Promise.allSettled([createAuth(pairs[0].authId),createAuth(pairs[0].authId)])
   eq(race.filter(x=>x.status==='fulfilled').length,1);eq(race.filter(x=>x.status==='rejected').length,1)
   const marker=race.find(x=>x.status==='fulfilled').value.rows[0].raw_app_meta_data
   eq('nova_queue_claim' in marker,false)
   const rest=await Promise.all(pairs.slice(1).map(x=>createAuth(x.authId)))
   for(const res of rest){eq('nova_queue_claim' in res.rows[0].raw_app_meta_data,false)}
   processed+=pairs.length;eq(await active(),waveSize)
   // Wrong execution does not release a slot.
   eq(await finish(pairs[0].id,rand()),false)
   const finishes=await Promise.all(pairs.map(x=>finish(x.id,x.execution)))
   yes(finishes.every(Boolean))
   eq(await active(),0)
   eq(await finish(pairs[0].id,pairs[0].execution),false)
   eq((await poll(pairs[0].id)).state,'finished')
   if(wave===waves)break
   const next=(await pool.query('select id from nova_queue.tickets where admitted_until is null and finished_at is null order by sequence_id limit $1',[capacity])).rows.map(x=>x.id)
   const nextSize=Math.min(capacity,count-processed)
   eq(next.length,nextSize)
   // Test clock advancement only for the polling interval, not production timing.
   await pool.query("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 sec' where id=any($1::uuid[])",[next])
   const admitted=await Promise.all(next.map(async id=>({id,...await poll(id)})))
   eq(admitted.filter(x=>x.state==='admitted').length,nextSize)
   eq(await active(),nextSize)
   current=next
   console.log('wave',wave,'completed',processed)
 }
 eq(processed,count)
 eq((await pool.query('select count(*)::int n from auth.users')).rows[0].n,count+1)
 eq((await pool.query('select count(*)::int n from auth.users where id=$1',[existing])).rows[0].n,1)
 eq((await pool.query('select count(*)::int n from nova_queue.tickets where finished_at is not null')).rows[0].n,count)
 await assert.rejects(pool.query("insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values($1,'{}','{}')",[rand()]),/Cadastro disponível/);checks++
 const ordered=firstLatency.sort((a,b)=>a-b)
 console.log(JSON.stringify({engine:'PostgreSQL 17 native local',syntheticRequests:count,poolConnections:connections,reservations:processed,maxActive,initialAdmissions,initialWaiting:count-initialAdmissions,waves,initialElapsedMs:Math.round(initialTime),initialP50Ms:Math.round(ordered[Math.floor(ordered.length*.5)]),initialP95Ms:Math.round(ordered[Math.floor(ordered.length*.95)]),totalElapsedMs:Math.round(performance.now()-start),assertions:checks,realAuth:false,production:false}))
} finally {
 shuttingDown=true
 await pool?.end()
 await new Promise(resolve=>setTimeout(resolve,200))
 await instance.stop().catch(()=>{})
}
