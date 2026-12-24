import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url))
const origin='http://127.0.0.1:3100'
const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
const jwtPayload={sub:user.id,session_id:'00000000-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:'http://127.0.0.1:3101/auth/v1'}
const fakeToken=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(jwtPayload)).toString('base64url'),'qa-signature'].join('.')
let updates=0,logouts=0,verifies=0
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname
 let body='';for await(const chunk of req)body+=chunk
 res.setHeader('content-type','application/json')
 if(path==='/auth/v1/verify'){
  verifies++
  const data=JSON.parse(body)
  if(data.type!=='recovery'||data.token_hash!=='recovery-qa'){res.statusCode=400;res.end('{}');return}
  res.end(JSON.stringify({access_token:fakeToken,refresh_token:'synthetic-refresh',expires_in:3600,token_type:'bearer',user}));return
 }
 if(path==='/auth/v1/user'&&req.headers.authorization==='Bearer '+fakeToken){
  if(req.method==='PUT'){updates++;assert.equal(JSON.parse(body).password,'synthetic-new-password')}
  res.end(JSON.stringify(user));return
 }
 if(path==='/auth/v1/logout'&&req.headers.authorization==='Bearer '+fakeToken){logouts++;res.statusCode=204;res.end();return}
 res.statusCode=401;res.end(JSON.stringify({message:'QA unauthorized'}))
})
await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3101',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NOVA_RECOVERY_ENABLED:'true',NOVA_RECOVERY_SECRET:'synthetic-qa-only-secret-32-characters-minimum',NEXT_PUBLIC_NOVA_RECOVERY_ENABLED:'true',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const post=(cookie='',headers={},password='synthetic-new-password')=>fetch(origin+'/api/nova-recovery/complete',{method:'POST',headers:{origin,'content-type':'application/json',cookie,...headers},body:JSON.stringify({password})})
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 eq((await post()).status,401)
 eq((await post('',{origin:'https://invalid.example'})).status,403)
 eq((await post('',{},'short')).status,400)
 eq(updates,0)
 const cb=await fetch(origin+'/auth/confirm?type=recovery&token_hash=recovery-qa&next=%2Fexplore',{redirect:'manual'})
 eq(cb.status,307);eq(verifies,1)
 eq(new URL(cb.headers.get('location'),origin).pathname,'/auth/update-password')
 const cookies=cb.headers.getSetCookie(),proof=cookies.find(x=>x.startsWith('nova_recovery_proof='))
 eq(!!proof,true);eq(proof.includes('HttpOnly'),true);eq(proof.includes('Secure'),true)
 const jar=cookies.map(x=>x.split(';')[0]).join('; ')
 const tampered=jar.replace(/nova_recovery_proof=([^.]+)\./,'nova_recovery_proof=x.')
 eq((await post(tampered)).status,401)
 eq(updates,0)
 const update=await post(jar)
 const result=await update.json()
 eq(update.status,200);eq(result.state,'changed');eq(result.signedOut,true)
 eq(updates,1);eq(logouts,1)
 eq(update.headers.getSetCookie().some(x=>x.startsWith('nova_recovery_proof=')&&(x.includes('Max-Age=0')||x.includes('Expires=Thu, 01 Jan 1970'))),true)
 console.log('Recovery API assertions:',checks)
}finally{app.kill();stub.close()}
