import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.waitReady
await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, raw_app_meta_data jsonb, raw_user_meta_data jsonb);")
const root=fileURLToPath(new URL('../../', import.meta.url))
for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql','20261224025216_nova_queue_signup_gate.sql','20261224035500_nova_queue_expired_claim_recovery.sql','20261224040200_nova_queue_bind_auth_user_id.sql','20261224045400_nova_queue_resume_existing.sql','20261224050100_nova_queue_admin_controls.sql','20261224050600_nova_queue_adaptive_capacity_stage.sql'])await db.exec(readFileSync(root+'/supabase/migrations/'+f,'utf8'))
await db.exec('update nova_queue.settings set enabled=true,capacity=1')
let calls=0,resumeCalls=0; let fail=false; let creations=0,creationAttempts=0,providerMode='success'; let createdPayload=null
const stub=createServer(async(req,res)=>{
 try{
  const name=req.url.split('/').at(-1)
  let raw='';for await(const chunk of req)raw+=chunk
  const input=JSON.parse(raw);calls++;if(name==='nova_queue_resume')resumeCalls++
  if(name==='users' && req.method==='POST') {
    creationAttempts++; createdPayload=input
    if(providerMode==='reject'){res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({message:'QA_FICTIONAL_PROVIDER_DETAIL'}));return}
    creations++
    const stored=await db.query('insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values($1,$2,$3) returning raw_app_meta_data',[input.id,JSON.stringify(input.app_metadata),JSON.stringify(input.user_metadata)])
    if(providerMode==='ambiguous'){res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({message:'QA_FICTIONAL_PROVIDER_DETAIL'}));return}
    res.setHeader('content-type','application/json');res.end(JSON.stringify({id:input.id,aud:'authenticated',role:'authenticated',email:input.email,app_metadata:stored.rows[0].raw_app_meta_data,user_metadata:input.user_metadata,created_at:new Date().toISOString()}));return
  }
  if(name==='is_username_available') {
    res.setHeader('content-type','application/json');res.end(JSON.stringify(input.candidate!=='taken'));return
  }
  if(!['nova_queue_allow_identity','nova_queue_poll','nova_queue_resume','nova_queue_claim_signup_v3','nova_queue_finish_signup_v2'].includes(name)){res.writeHead(404);res.end();return}
  if(fail){res.writeHead(503);res.end('{"message":"test failure"}');return}
  const args=name==='nova_queue_allow_identity'?[input.network_key]:['nova_queue_poll','nova_queue_resume'].includes(name)?[input.ticket_id]:name==='nova_queue_claim_signup_v3'?[input.ticket_id,input.execution_id,input.auth_user_id]:[input.ticket_id,input.execution_id]
  const {rows}=await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)
  res.setHeader('content-type','application/json');res.end(JSON.stringify(rows[0].result))
 }catch(e){res.writeHead(500);res.end(JSON.stringify({message:String(e)}))}
})
await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NOVA_QUEUE_ENABLED:'true',NOVA_SIGNUP_ENABLED:'true',NOVA_LEGAL_APPROVED:'true',NOVA_LEGAL_VERSION:'qa-draft-only',NOVA_QUEUE_SECRET:'synthetic-32-byte-secret-for-testing-only',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3101',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:'http://127.0.0.1:3101',SUPABASE_SECRET_KEY:'sb_secret_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
let checks=0;function eq(a,b){assert.equal(a,b);checks++}
const origin='http://127.0.0.1:3100',url=origin+'/api/nova-queue'
async function post(body={},cookie='',extra={},target=url){
 const r=await fetch(target,{method:'POST',headers:{origin,'content-type':'application/json',cookie,...extra},body:JSON.stringify(body)})
 return {status:r.status,data:await r.json(),headers:r.headers}
}
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 eq((await fetch(origin)).status,200)
 eq((await fetch(url)).status,405)
 eq((await post({},'',{origin:'https://other.invalid'})).status,403)
 eq((await post({password:'fake-test-only'})).status,400)
 eq((await post({},'',{'content-type':'text/plain'})).status,415)
 eq(calls,0)
 const resumeUnknown=await post({resume:true});eq(resumeUnknown.data.state,'none');eq(resumeUnknown.headers.getSetCookie().length,0);eq(calls,0)
 eq((await post({resume:false})).status,400)
 const a=await post()
 eq(a.status,200);eq(a.data.state,'admitted');eq('token' in a.data,false)
 eq(a.headers.get('cache-control')?.includes('private')&&a.headers.get('cache-control')?.includes('no-store'),true)
 const jar=a.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq(a.headers.getSetCookie().every(x=>x.includes('HttpOnly')&&x.includes('Secure')&&x.includes('SameSite=strict')),true)
 const fast=await post({},jar);eq(fast.status,429);eq(fast.data.retryAfter,8)
 const b=await post();eq(b.data.state,'waiting');eq(b.data.position,1)
 const bJar=b.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 await new Promise(r=>setTimeout(r,8100))
 await db.exec("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds'")
 const resumed=await post({resume:true},bJar);eq(resumed.data.state,'waiting');eq(resumed.data.position,1);eq(resumeCalls,1);eq(resumed.headers.getSetCookie().filter(x=>x.startsWith('nova_queue_visitor=')).length,0)
 const admittedResume=await post({resume:true},jar);eq(admittedResume.data.state,'admitted');eq(admittedResume.data.expiresAt,a.data.expiresAt);eq(resumeCalls,2);eq(admittedResume.headers.getSetCookie().some(x=>x.startsWith('nova_queue_admission=')),true);eq(admittedResume.headers.getSetCookie().some(x=>x.startsWith('nova_queue_visitor=')),false)
 await db.exec(`insert into nova_queue.tickets(id,waiting_until,claimed_at,finished_at,signup_used_at)
  select gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '3 minutes',clock_timestamp()-g*interval '8 seconds',clock_timestamp()-g*interval '8 seconds' from generate_series(1,12) g`)
 await new Promise(r=>setTimeout(r,8100))
 await db.exec("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where finished_at is null")
 const estimated=await post({},bJar)
 eq(estimated.data.state,'waiting');eq(Number.isSafeInteger(estimated.data.etaSeconds)&&estimated.data.etaSeconds>=5,true)

 const altered=jar.replace(/nova_queue_visitor=./,'nova_queue_visitor=z')
 const invalid=await post({},altered);eq(invalid.data.state,'waiting')
 eq(invalid.headers.getSetCookie().some(x=>x.startsWith('nova_queue_visitor=')),true)
const signup=origin+'/api/nova-signup'
 const input={username:'test_user',displayName:'Teste',email:'synthetic@example.invalid',password:'test-only-password',acceptedTerms:true,termsVersion:'qa-draft-only'}
 eq((await post(input,'',{},signup)).status,409)
 eq((await post({...input,acceptedTerms:false},jar,{},signup)).status,400)
 eq((await post({...input,termsVersion:'stale'},jar,{},signup)).status,400)
 eq((await post(input,jar,{origin:'https://other.invalid'},signup)).status,403)
 eq(creations,0)
 const created=await post(input,jar,{},signup)
 eq(created.status,201);eq(created.data.state,'created');eq(creations,1)
 eq(createdPayload.email_confirm,true)
 eq(typeof createdPayload.id,'string')
 eq('nova_queue_claim' in createdPayload.app_metadata,false)
 eq(createdPayload.app_metadata.nova_legal.terms_version,'qa-draft-only')
 eq(createdPayload.app_metadata.nova_legal.email_ownership_verified,false)
 const stored=(await db.query('select raw_app_meta_data from auth.users')).rows[0].raw_app_meta_data
 eq('nova_queue_claim' in stored,false)
 eq(stored.nova_legal.terms_version,'qa-draft-only')
 eq(Object.keys(created.data).length,1)
 eq((await post(input,jar,{},signup)).status,409);eq(creations,1)
 await new Promise(r=>setTimeout(r,8100))
 await db.exec("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds'")
 const admittedB=await post({},bJar);eq(admittedB.data.state,'admitted')
 const bFull=bJar+'; '+admittedB.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq((await post({...input,username:'taken'},bFull,{},signup)).data.state,'username_unavailable')
 eq(creations,1)
 const stale=await post();const staleJar=stale.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 const staleId=staleJar.match(/nova_queue_visitor=([0-9a-f-]{36})/)[1]
 await new Promise(r=>setTimeout(r,8100));await db.query("update nova_queue.tickets set waiting_until=clock_timestamp()-interval '1 second',admitted_until=clock_timestamp()-interval '1 second' where id=$1",[staleId])
 const beforeStale=(await db.query('select count(*)::int n from nova_queue.tickets')).rows[0].n;const expired=await post({resume:true},staleJar);eq(expired.data.state,'expired');eq(resumeCalls,3);eq(expired.headers.getSetCookie().some(x=>x.startsWith('nova_queue_visitor=')&&x.includes('Max-Age=0')),true);eq((await db.query('select count(*)::int n from nova_queue.tickets')).rows[0].n,beforeStale)
 await db.exec('update nova_queue.settings set admissions_paused=true')
 const paused=await post();eq(paused.data.state,'waiting');eq(paused.data.paused,true);eq(paused.headers.getSetCookie().some(x=>x.startsWith('nova_queue_admission=')),false)
 await db.exec('update nova_queue.settings set admissions_paused=false')
 fail=true
 eq((await post({})).status,503)
 eq((await fetch(origin)).status,200)
 fail=false
 // The disposable mock models two ordinary upstream failure outcomes: no account
 // created, and account committed but provider response failed. No actual Auth request.
 async function freshAdmission(){
  await db.exec("update nova_queue.tickets set waiting_until=clock_timestamp()-interval '1 second',admitted_until=clock_timestamp()-interval '1 second' where finished_at is null")
  const r=await post();eq(r.status,200);eq(r.data.state,'admitted')
  return r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 }
 for(const mode of ['reject','ambiguous']){
  providerMode=mode
  const reserved=await freshAdmission(),id=reserved.match(/nova_queue_visitor=([0-9a-f-]{36})/)[1]
  const beforeCount=(await db.query('select count(*)::int n from auth.users')).rows[0].n,beforeAttempts=creationAttempts
  const error=await post({...input,username:'qa_'+mode,email:mode+'@example.invalid'},reserved,{},signup)
  eq(error.status,400);eq(error.data.state,'signup_failed');eq(Object.keys(error.data).length,1);eq(JSON.stringify(error.data).includes('QA_FICTIONAL_PROVIDER_DETAIL'),false)
  eq(error.headers.getSetCookie().filter(x=>x.includes('Max-Age=0')).length,2)
  const state=(await db.query('select finished_at is not null as finished,signup_used_at is not null as used from nova_queue.tickets where id=$1',[id])).rows[0]
  eq(state.finished,true);eq(state.used,mode==='ambiguous')
  eq((await db.query('select count(*)::int n from auth.users')).rows[0].n,beforeCount+(mode==='ambiguous'?1:0))
  eq(creationAttempts,beforeAttempts+1)
  const repeated=await post(input,reserved,{},signup);eq(repeated.status,409);eq(creationAttempts,beforeAttempts+1)
 }
 providerMode='success'
 eq((await fetch(origin)).status,200)
 console.log('HTTP route integration assertions:',checks)
}finally{
 app.kill();stub.close();await db.close()
}
