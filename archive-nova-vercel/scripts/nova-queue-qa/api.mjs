import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.waitReady
await db.exec('create role anon; create role authenticated; create role service_role;')
const root=fileURLToPath(new URL('../../', import.meta.url))
for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql'])await db.exec(readFileSync(root+'/supabase/migrations/'+f,'utf8'))
await db.exec('update nova_queue.settings set enabled=true,capacity=1')
let calls=0; let fail=false
const stub=createServer(async(req,res)=>{
 try{
  const name=req.url.split('/').at(-1)
  if(!['nova_queue_allow_identity','nova_queue_poll'].includes(name)){res.writeHead(404);res.end();return}
  let raw='';for await(const chunk of req)raw+=chunk
  const input=JSON.parse(raw);calls++
  if(fail){res.writeHead(503);res.end('{"message":"test failure"}');return}
  const v=name==='nova_queue_poll'?input.ticket_id:input.network_key
  const {rows}=await db.query('select public.'+name+'($1) as result',[v])
  res.setHeader('content-type','application/json');res.end(JSON.stringify(rows[0].result))
 }catch(e){res.writeHead(500);res.end(JSON.stringify({message:String(e)}))}
})
await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NOVA_QUEUE_ENABLED:'true',NOVA_QUEUE_SECRET:'synthetic-32-byte-secret-for-testing-only',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3101',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:'http://127.0.0.1:3101',SUPABASE_SECRET_KEY:'sb_secret_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
let checks=0;function eq(a,b){assert.equal(a,b);checks++}
const origin='http://127.0.0.1:3100',url=origin+'/api/nova-queue'
async function post(body={},cookie='',extra={}){
 const r=await fetch(url,{method:'POST',headers:{origin,'content-type':'application/json',cookie,...extra},body:JSON.stringify(body)})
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
 const a=await post()
 eq(a.status,200);eq(a.data.state,'admitted');eq('token' in a.data,false)
 eq(a.headers.get('cache-control'),'private, no-store')
 const jar=a.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq(a.headers.getSetCookie().every(x=>x.includes('HttpOnly')&&x.includes('Secure')&&x.includes('SameSite=strict')),true)
 const fast=await post({},jar);eq(fast.status,429);eq(fast.data.retryAfter,8)
 const b=await post();eq(b.data.state,'waiting');eq(b.data.position,1)
 const bJar=b.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 await db.exec("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds'")
 eq((await post({},bJar)).data.state,'waiting')
 const altered=jar.replace(/nova_queue_visitor=./,'nova_queue_visitor=z')
 const invalid=await post({},altered);eq(invalid.data.state,'waiting')
 eq(invalid.headers.getSetCookie().some(x=>x.startsWith('nova_queue_visitor=')),true)
 fail=true
 eq((await post({},bJar)).status,503)
 eq((await fetch(origin)).status,200)
 console.log('HTTP route integration assertions:',checks)
}finally{
 app.kill();stub.close();await db.close()
}
