import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url))
const origin='http://127.0.0.1:3100'
const dbPort=Number(process.env.NOVA_QA_DB_PORT||3119),backend='http://127.0.0.1:'+dbPort
const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
function token(expiresIn) {
 const claims={sub:user.id,aud:'authenticated',role:'authenticated',session_id:'00000000-0000-4000-8000-000000000003',exp:Math.floor(Date.now()/1000)+expiresIn,iat:Math.floor(Date.now()/1000),iss:backend+'/auth/v1'}
 return [Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-signature'].join('.')
}
const authResponse=(seconds,refresh)=>JSON.stringify({access_token:token(seconds),refresh_token:refresh,expires_in:seconds,token_type:'bearer',user})
let refreshes=0,providerCalls=0
const stub=createServer(async(req,res)=>{
 providerCalls++
 const path=new URL(req.url,'http://127.0.0.1').pathname
 let body='';for await(const chunk of req)body+=chunk
 res.setHeader('content-type','application/json')
 if(path==='/auth/v1/verify'){res.end(authResponse(1,'qa-old-refresh'));return}
 if(path==='/auth/v1/token'){refreshes++;res.end(authResponse(3600,'qa-new-refresh'));return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/works'){
  const filter=new URL(req.url,'http://127.0.0.1').searchParams.get('id')
  const owner=filter==='eq.aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'?user.id:'00000000-0000-4000-8000-000000000002'
  res.end(JSON.stringify([{id:filter?.slice(3),title:'Synthetic QA Work',summary:'QA only',language:'pt-BR',creator_id:owner}]));return
 }
 if(path==='/rest/v1/chapters'){res.end(JSON.stringify([{chapter_number:1,title:'QA chapter',content:'<p>Private synthetic manuscript</p>',notes_before:'',notes_after:''}]));return}

 res.statusCode=404;res.end('{}')
})
await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:backend,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const privateHeader=r=>eq(r.headers.get('cache-control')?.includes('no-store'),true)
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const before=providerCalls
 const anon=await fetch(origin+'/explore')
 eq(anon.status,200);eq(providerCalls,before)
 const bad=await fetch(origin+'/api/works/not-a-uuid/export');eq(bad.status,400);privateHeader(bad)
 const denied=await fetch(origin+'/api/works/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/export');eq(denied.status,401);privateHeader(denied)
 const callback=await fetch(origin+'/auth/confirm?type=signup&token_hash=qa',{redirect:'manual'})
 eq(callback.status,307);privateHeader(callback)
 const cookies=callback.headers.getSetCookie()
 eq(cookies.some(c=>c.startsWith('sb-')),true)
 const jar=cookies.map(x=>x.split(';')[0]).join('; ')
 await new Promise(r=>setTimeout(r,1200))
 // Static first-paint script contains no user state and must never refresh Auth.
 const beforeBoot=providerCalls,beforeBootRefresh=refreshes
 const boot=await fetch(origin+'/nova-theme-boot.js',{headers:{cookie:jar}})
 eq(boot.status,200);eq(boot.headers.getSetCookie().length,0);eq(providerCalls,beforeBoot);eq(refreshes,beforeBootRefresh)
 eq(boot.headers.get('content-type')?.includes('javascript'),true)
 eq((await boot.text()).includes('archiveNovaTheme'),true)
 const page=await fetch(origin+'/explore',{headers:{cookie:jar}})
 eq(page.status,200);privateHeader(page)
 eq(refreshes>=1,true)
 eq(page.headers.getSetCookie().some(c=>c.startsWith('sb-')),true)
 eq(page.headers.get('pragma'),'no-cache')
 const after=await fetch(origin+'/explore')
 eq(after.status,200);eq(after.headers.getSetCookie().length,0)
 const newJar=page.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 const other=await fetch(origin+'/api/works/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb/export',{headers:{cookie:newJar}})
 eq(other.status,403);privateHeader(other)
 for(const format of ['txt','docx','pdf','epub']){
  const exported=await fetch(origin+'/api/works/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/export?format='+format,{headers:{cookie:newJar}})
  eq(exported.status,200);privateHeader(exported)
  eq(exported.headers.get('content-disposition')?.endsWith('.'+format+'"'),true)
  const bytes=Buffer.from(await exported.arrayBuffer())
  eq(bytes.length>0,true)
  if(format==='txt')eq(bytes.toString().includes('Private synthetic manuscript'),true)
 }

 console.log('Session cache HTTP assertions:',checks)
}finally{app.kill();stub.close()}
