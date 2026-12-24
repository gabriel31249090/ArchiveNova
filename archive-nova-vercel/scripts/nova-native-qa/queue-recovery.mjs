import EmbeddedPostgres from 'embedded-postgres'
import pgPkg from 'pg'
import {readFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const password=randomUUID(),port=55438
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-queue-recovery-')),user:'postgres',password,port,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let pool,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
try{
 await pg.initialise();await pg.start()
 pool=new pgPkg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',max:8,statement_timeout:5000})
 await pool.query("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb,raw_user_meta_data jsonb);")
 for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql','20261224025216_nova_queue_signup_gate.sql','20261224035500_nova_queue_expired_claim_recovery.sql','20261224040200_nova_queue_bind_auth_user_id.sql']) await pool.query(readFileSync(dir+f,'utf8'))
 const call=async(name,args)=>(await pool.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result
 const poll=id=>call('nova_queue_poll',[id])
 const claim=(id,exec,authId)=>call('nova_queue_claim_signup_v3',[id,exec,authId])
 const finish=(id,exec)=>call('nova_queue_finish_signup_v2',[id,exec])
 const createAuth=authId=>pool.query('insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values($1,$2,$3)',[authId,'{}','{}'])
 const repoll=id=>pool.query("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 sec' where id=$1",[id])
 await pool.query('update nova_queue.settings set enabled=true,capacity=1')
 const old=randomUUID(),execution=randomUUID(),oldAuth=randomUUID(),next=randomUUID()
 eq((await poll(old)).state,'admitted');eq(await claim(old,execution,oldAuth),true)
 await pool.query("update nova_queue.tickets set claimed_at=clock_timestamp()-interval '9 minutes' where id=$1",[old])
 const waiting=await poll(next)
 eq(waiting.state,'waiting');eq(waiting.eta_seconds,undefined)
 await pool.query("update nova_queue.tickets set claimed_at=clock_timestamp()-interval '11 minutes' where id=$1",[old])
 await assert.rejects(createAuth(oldAuth),e=>e.code==='42501');checks++
 // A provider transaction holding the ticket row cannot be reclaimed, even when old.
 const locked=await pool.connect()
 try{
  await locked.query('begin')
  await locked.query('select id from nova_queue.tickets where id=$1 for update',[old])
  await repoll(next)
  eq((await poll(next)).state,'waiting')
  await locked.query('rollback')
 }finally{locked.release()}
 await repoll(next)
 eq((await poll(next)).state,'admitted')
 eq((await poll(old)).state,'finished')
 eq((await pool.query('select recovered_at is not null ok from nova_queue.tickets where id=$1',[old])).rows[0].ok,true)
 eq(await finish(old,execution),false)
 await assert.rejects(createAuth(oldAuth),e=>e.code==='42501');checks++
 const exec2=randomUUID(),auth2=randomUUID()
 eq(await claim(next,exec2,auth2),true)
 await createAuth(auth2);checks++
 eq(await finish(next,exec2),true)
 // Completed synthetic account stays intact while queue capacity is recovered.
 eq((await pool.query('select count(*)::int n from auth.users')).rows[0].n,1)
 const active=randomUUID();eq((await poll(active)).state,'admitted')
 const freshWait=randomUUID();eq((await poll(freshWait)).eta_seconds,undefined)
 await pool.query(`insert into nova_queue.tickets(id,waiting_until,claimed_at,finished_at,signup_used_at)
   select gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '3 minutes',clock_timestamp()-g*interval '8 seconds',clock_timestamp()-g*interval '8 seconds' from generate_series(1,12) g`)
 await repoll(freshWait)
 const estimate=await poll(freshWait)
 eq(estimate.state,'waiting');eq(estimate.position,1)
 eq(Number.isSafeInteger(estimate.eta_seconds)&&estimate.eta_seconds>=5&&estimate.eta_seconds<=3600,true)
 console.log('Queue abandoned-claim recovery/ETA assertions:',checks)
}catch(e){console.error(e);process.exitCode=1}
finally{await pool?.end();await pg.stop()}
