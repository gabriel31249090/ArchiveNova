import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url))
const appOrigin='http://127.0.0.1:3100'
let verifies=0
const payload={sub:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}
const fakeToken=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(payload)).toString('base64url'),'qa-signature'].join('.')
const stub=createServer(async(req,res)=>{
  if(req.url.startsWith('/auth/v1/verify')){
    verifies++;let body='';for await(const chunk of req)body+=chunk
    const input=JSON.parse(body)
    res.setHeader('content-type','application/json')
    if(input.token_hash!=='test-token'){res.statusCode=400;res.end(JSON.stringify({error:'invalid_grant',msg:'QA provider failure'}));return}
    res.end(JSON.stringify({access_token:fakeToken,refresh_token:'synthetic-refresh',expires_in:3600,token_type:'bearer',user:{id:payload.sub,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}}));return
  }
  res.statusCode=404;res.end()
})
await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3101',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
let assertions=0
const eq=(a,b)=>{assert.equal(a,b);assertions++}
const callback=async(params)=>{
 const u=new URL('/auth/confirm',appOrigin);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v)
 const r=await fetch(u,{redirect:'manual'})
 eq(r.status,307);eq(r.headers.get('cache-control')?.includes('private')&&r.headers.get('cache-control')?.includes('no-store'),true);eq(r.headers.get('referrer-policy'),'no-referrer')
 const location=new URL(r.headers.get('location'),appOrigin);eq(location.origin,appOrigin)
 return location
}
try{
 for(let i=0;i<40;i++){try{if((await fetch(appOrigin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 let dest=await callback({token_hash:'test-token',type:'unknown',next:'//external.invalid'})
 eq(dest.pathname,'/auth/error');eq(verifies,0)
 dest=await callback({token_hash:'wrong-token',type:'signup',next:'/home'})
 eq(dest.pathname,'/auth/error');eq(verifies,1);eq(dest.search,'')
 dest=await callback({token_hash:'test-token',type:'signup',next:'/%2e%2e//external.invalid'})
 eq(dest.pathname,'/');eq(dest.searchParams.get('verified'),'1');eq(verifies,2)
 dest=await callback({token_hash:'test-token',type:'signup',next:'/explore?tab=qa&access_token=bad&token_hash=bad#access_token=bad'})
 eq(dest.pathname,'/explore');eq(dest.searchParams.get('tab'),'qa');eq(dest.searchParams.get('verified'),'1');eq(dest.searchParams.has('access_token'),false);eq(dest.searchParams.has('token_hash'),false);eq(dest.hash,'');eq(verifies,3)
 console.log('Auth callback HTTP assertions:',assertions)
}finally{app.kill();stub.close()}
