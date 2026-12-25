import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
// Hardcoded loopback only. This is a bounded defensive burst, not a DDoS attack.
const root=fileURLToPath(new URL('../../',import.meta.url))
const origin='http://127.0.0.1:3100',dbOrigin='http://127.0.0.1:3101'
const db=new PGlite();await db.waitReady
await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb,raw_user_meta_data jsonb);")
for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql','20261224025216_nova_queue_signup_gate.sql','20261224035500_nova_queue_expired_claim_recovery.sql','20261224040200_nova_queue_bind_auth_user_id.sql'])await db.exec(readFileSync(root+'/supabase/migrations/'+f,'utf8'))
await db.exec('update nova_queue.settings set enabled=true,capacity=3')
let networkKey='',pollCalls=0,identityCalls=0,checks=0,requests=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const gateway=createServer(async(req,res)=>{
 try{
  const name=req.url.split('/').at(-1)
  let raw='';for await(const c of req)raw+=c
  const input=JSON.parse(raw||'{}')
  let args
  if(name==='nova_queue_allow_identity'){networkKey=input.network_key;identityCalls++;args=[networkKey]}
  else if(name==='nova_queue_poll'){pollCalls++;args=[input.ticket_id]}
  else{res.writeHead(404);res.end('{}');return}
  const {rows}=await db.query('select public.'+name+'($1) result',args)
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(rows[0].result))
 }catch{res.writeHead(503);res.end('{}')}
})
await new Promise(ok=>gateway.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:dbOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:dbOrigin,SUPABASE_SECRET_KEY:'sb_secret_localtest',NOVA_QUEUE_ENABLED:'true',NOVA_QUEUE_SECRET:'synthetic-local-only-32-byte-secret',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
const times=[]
async function req({cookie='',headerOrigin=origin,body='{}'}={}){
 if(++requests>160)throw Error('Safety request cap reached')
 const start=performance.now()
 const r=await fetch(origin+'/api/nova-queue',{method:'POST',headers:{origin:headerOrigin,'content-type':'application/json',cookie},body,signal:AbortSignal.timeout(5000)})
 times.push(performance.now()-start)
 if(r.status>=500)throw Error('Local service degraded: '+r.status)
 return {status:r.status,data:await r.json(),headers:r.headers}
}
async function burst(n,params){
 const out=[]
 // Max eight requests in flight; stop the burst on any server error.
 for(let i=0;i<n;i+=8)out.push(...await Promise.all(Array.from({length:Math.min(8,n-i)},()=>req(params))))
 return out
}
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/api/nova-queue')).status===405)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const before=identityCalls+pollCalls
 const cross=await burst(24,{headerOrigin:'https://external.invalid'})
 eq(cross.every(x=>x.status===403),true);eq(identityCalls+pollCalls,before)
 const invalid=await burst(16,{body:'{"password":"synthetic-not-allowed"}'})
 eq(invalid.every(x=>x.status===400),true);eq(identityCalls+pollCalls,before)
 const big=await req({body:JSON.stringify({challenge:'x'.repeat(5000)})})
 eq(big.status,413);eq(identityCalls+pollCalls,before)
 const slot=await req()
 eq(slot.status,200);eq(slot.data.state,'admitted')
 const cookie=slot.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 const beforePoll=pollCalls
 const repeated=await burst(40,{cookie})
 eq(repeated.every(x=>x.status===429),true)
 const repeatedDbCalls=pollCalls-beforePoll
 eq(repeatedDbCalls,0)
 // Prime the synthetic local quota to 175, then test a small bounded burst.
 await db.query("insert into nova_queue.rate_windows(network_key,minute_at,hits) values($1,date_trunc('minute',clock_timestamp()),175) on conflict(network_key,minute_at) do update set hits=175",[networkKey])
 if(new Date().getUTCSeconds()>=55)await new Promise(r=>setTimeout(r,(61-new Date().getUTCSeconds())*1000))
 await db.query("insert into nova_queue.rate_windows(network_key,minute_at,hits) values($1,date_trunc('minute',clock_timestamp()),175) on conflict(network_key,minute_at) do update set hits=175",[networkKey])
 const fresh=await burst(32,{})
 eq(fresh.filter(x=>x.status===200).length,5)
 eq(fresh.filter(x=>x.status===429).length,27)
 const {rows:[stats]}=await db.query("select count(*) filter(where admitted_until>clock_timestamp())::int admitted,count(*)::int tickets from nova_queue.tickets")
 eq(stats.admitted<=3,true);eq(stats.tickets,6)
 const availability=await fetch(origin+'/offline',{signal:AbortSignal.timeout(5000)})
 eq(availability.status,200)
 times.sort((a,b)=>a-b);const p95=Math.round(times[Math.floor((times.length-1)*0.95)])
 console.log(JSON.stringify({checks,requests,concurrency:8,repeatedDbCalls,repeatedDenied:40,freshDenied:27,capacity:3,admitted:stats.admitted,p95ms:p95,target:'local only',realDDoS:false}))
}finally{app.kill();gateway.close();await db.close()}
