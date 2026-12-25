import EmbeddedPostgres from 'embedded-postgres'
import {readFileSync,readdirSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID,randomBytes,createHmac} from 'node:crypto'
import {spawn,spawnSync} from 'node:child_process'
import {createServer} from 'node:http'
import {createServer as createTcpServer} from 'node:net'
import pgPkg from 'pg'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'

const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const binary=process.env.GOTRUE_QA_BINARY
if(!binary)throw Error('Set GOTRUE_QA_BINARY to the verified official local Auth release')
const port=55440,httpPort=55439,password=randomUUID(),jwtSecret=randomBytes(48).toString('hex')
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-real-auth-')),user:'postgres',password,port,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c,auth,gateway,nextApp,rpcPool,smtp,checks=0
const capturedMail=[]
const base='http://127.0.0.1:'+httpPort
const env={...process.env,GOTRUE_JWT_SECRET:jwtSecret,GOTRUE_JWT_EXP:'3600',GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_JWT_ADMIN_ROLES:'supabase_admin,service_role',GOTRUE_DB_DRIVER:'postgres',DB_NAMESPACE:'auth',DATABASE_URL:'postgres://postgres:'+password+'@127.0.0.1:'+port+'/postgres?sslmode=disable&search_path=auth%2Cpublic',API_EXTERNAL_URL:base,GOTRUE_API_HOST:'127.0.0.1',PORT:String(httpPort),GOTRUE_SITE_URL:'http://127.0.0.1:3100',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',GOTRUE_DISABLE_SIGNUP:'false',GOTRUE_SMTP_HOST:'127.0.0.1',GOTRUE_SMTP_PORT:'55441',GOTRUE_SMTP_ADMIN_EMAIL:'qa@example.invalid',GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED:'false',GOTRUE_SMTP_MAX_FREQUENCY:'0s',GOTRUE_MAILER_TEMPLATES_RECOVERY:'http://127.0.0.1:3101/recovery-template',GOTRUE_RATE_LIMIT_EMAIL_SENT:'1000',GOTRUE_RATE_LIMIT_HEADER:'X-Nova-QA-Client',GOTRUE_RATE_LIMIT_TOKEN_REFRESH:'1'}
function serviceToken(){const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');const p=Buffer.from(JSON.stringify({role:'service_role',aud:'authenticated',iss:'supabase',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');return h+'.'+p+'.'+createHmac('sha256',jwtSecret).update(h+'.'+p).digest('base64url')}
const eq=(a,b)=>{assert.equal(a,b);checks++}
async function call(path,body,admin=false,token){
 const headers={'Content-Type':'application/json'}
 if(admin)headers.Authorization='Bearer '+serviceToken()
 else if(token)headers.Authorization='Bearer '+token
 const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})})
 let data;try{data=await r.json()}catch{data={}}
 // Never print raw request/response including credentials.
 return {status:r.status,data}
}
try{
 await pg.initialise();await pg.start()
 // Local-only SMTP sink: protocol responses and captured messages stay in memory.
 // No relay, no external recipients, no email/token values logged.
 smtp=createTcpServer(socket=>{
   let buffer='',message=[],dataMode=false
   socket.write('220 local-qa-sink ESMTP\r\n')
   socket.on('data',chunk=>{
     buffer+=chunk.toString()
     let i
     while((i=buffer.indexOf('\r\n'))>=0){
       const line=buffer.slice(0,i);buffer=buffer.slice(i+2)
       if(dataMode){
         if(line==='.'){capturedMail.push(message.join('\r\n'));message=[];dataMode=false;socket.write('250 accepted locally\r\n')}
         else message.push(line.startsWith('..')?line.slice(1):line)
       } else if(/^EHLO|^HELO/i.test(line))socket.write('250 local-qa-sink\r\n')
       else if(/^MAIL FROM|^RCPT TO|^RSET|^NOOP/i.test(line))socket.write('250 ok\r\n')
       else if(/^DATA$/i.test(line)){dataMode=true;socket.write('354 end data with dot\r\n')}
       else if(/^QUIT$/i.test(line)){socket.end('221 bye\r\n')}
       else socket.write('502 unsupported\r\n')
     }
   })
 })
 await new Promise(ok=>smtp.listen(55441,'127.0.0.1',ok))

 c=pg.getPgClient();await c.connect()
 await c.query("create role anon;create role authenticated;create role service_role bypassrls;create role supabase_admin;create role supabase_auth_admin;create schema auth;create schema extensions;create schema storage;create schema cron;")
 // GoTrue's own actual schema is migrated by the official binary, not an auth.users stub.
 const m=spawnSync(binary,['migrate'],{cwd:join(binary,'..'),env,encoding:'utf8',timeout:60000})
 if(m.status!==0){console.error('GoTrue migration failed',m.stderr?.slice(-1200),m.stdout?.slice(-1200));throw Error('auth migration')}
 await c.query(`
 create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null);
 alter table storage.objects enable row level security;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:greatest(cardinality(string_to_array(name,'/'))-1,0)]$$;
 create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text);
 create function cron.schedule(jobname text,schedule text,command text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values(jobname,schedule,command) on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
 `)
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){
  let sql=readFileSync(join(dir,f),'utf8')
  if(f==='202609150011_novashield_background_queue.sql')sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron fixture')
  await c.query(sql)
 }
 auth=spawn(binary,['serve'],{cwd:join(binary,'..'),env,stdio:['ignore','pipe','pipe']})
 let ready=false,authLogs=''
 auth.stdout.on('data',d=>{authLogs=(authLogs+d.toString()).slice(-8000)})
 auth.stderr.on('data',d=>{authLogs=(authLogs+d.toString()).slice(-8000)})
 for(let i=0;i<60;i++){try{const r=await call('/health');if(r.status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 if(!ready){console.error('GoTrue startup failed',authLogs.replace(/postgres:\/\/[^@]+@/g,'postgres://[redacted]@'));throw Error('auth readiness')}
 const health=await call('/health');eq(health.data.version,'v2.200.0')
 const callDb=async(name,args)=>(await c.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result
 const poll=id=>callDb('nova_queue_poll',[id])
 const claim=(id,exec,authId)=>callDb('nova_queue_claim_signup_v3',[id,exec,authId])
 const finish=(id,exec)=>callDb('nova_queue_finish_signup_v2',[id,exec])
 const pwd='qa-'+randomBytes(18).toString('hex')
 // No external SMTP: only fake addresses at the reserved invalid domain.
 const solo=await call('/signup',{email:'qa-disabled@example.invalid',password:pwd,data:{username:'qa_disabled'}})
 eq(solo.status,200);eq(!!solo.data.access_token,true)
 await c.query('update nova_queue.settings set enabled=true,capacity=1')
 const denied=await call('/signup',{email:'qa-direct@example.invalid',password:pwd,data:{username:'qa_direct'}})
 eq(denied.status>=400,true)
 const markerless=await call('/admin/users',{email:'qa-admin-direct@example.invalid',password:pwd,email_confirm:true,user_metadata:{username:'qa_admin_direct'}},true)
 eq(markerless.status>=400,true)
 const ticket=randomUUID(),exec=randomUUID(),authId=randomUUID()
 eq((await poll(ticket)).state,'admitted');eq(await claim(ticket,exec,authId),true)
 const marker={ticket_id:ticket,execution_id:exec}
 const forged=await call('/signup',{email:'qa-forged@example.invalid',password:pwd,id:authId,data:{username:'qa_forged',nova_queue_claim:marker,role:'ADMIN'}})
 eq(forged.status>=400,true)
 const admitted=await call('/admin/users',{id:authId,email:'qa-admitted@example.invalid',password:pwd,email_confirm:true,user_metadata:{username:'qa_admitted',role:'ADMIN'},app_metadata:{nova_legal:{terms_version:'qa-only',accepted_at:new Date().toISOString(),email_ownership_verified:false}}},true)
 eq(admitted.status,200)
 const id=admitted.data.id||admitted.data.user?.id;eq(id,authId)
 const profile=(await c.query('select role,status from public.profiles where id=$1',[id])).rows[0]
 eq(profile.role,'USER');eq(profile.status,'ACTIVE')
 const registered=(await c.query('select raw_app_meta_data from auth.users where id=$1',[id])).rows[0].raw_app_meta_data
 eq('nova_queue_claim' in registered,false);eq(registered.nova_legal.terms_version,'qa-only')
 const reuse=await call('/admin/users',{id:authId,email:'qa-reuse@example.invalid',password:pwd,email_confirm:true,user_metadata:{username:'qa_reuse'},app_metadata:{nova_queue_claim:marker}},true)
 eq(reuse.status>=400,true)
 eq(await finish(ticket,exec),true)
 const login=await call('/token?grant_type=password',{email:'qa-admitted@example.invalid',password:pwd})
 eq(login.status,200);eq(!!login.data.access_token,true);eq(login.data.user.id,id)
 const verified=await call('/user',undefined,false,login.data.access_token)
 eq(verified.status,200);eq(verified.data.id,id)
 const bad=await call('/token?grant_type=password',{email:'qa-admitted@example.invalid',password:'wrong-synthetic-password'})
 eq(bad.status>=400,true)
 eq((await c.query('select count(*)::int n from auth.users')).rows[0].n,2)
 console.log('Real local GoTrue direct assertions:',checks)
 // Real Next.js route -> synthetic local gateway -> real PostgreSQL and GoTrue.
 // The gateway implements only the small PostgREST RPC subset required by signup.
 const adminKey=serviceToken(),gatewayOrigin='http://127.0.0.1:3101',appOrigin='http://127.0.0.1:3100'
 rpcPool=new pgPkg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',max:4})
 const rpcArguments={
   nova_queue_allow_identity:['network_key'],nova_queue_poll:['ticket_id'],
   nova_queue_claim_signup_v3:['ticket_id','execution_id','auth_user_id'],
   nova_queue_finish_signup_v2:['ticket_id','execution_id'],is_username_available:['candidate'],
   nova_legal_status:['account_id','expected_version'],nova_legal_accept:['account_id','expected_version'],nova_account_deletion_request:['account_id','request_action'],
 }
 gateway=createServer(async(req,res)=>{
   const parsed=new URL(req.url,gatewayOrigin)
   let raw='';for await(const chunk of req)raw+=chunk
   try{
     if(parsed.pathname==='/recovery-template'){
       res.writeHead(200,{'content-type':'text/html;charset=utf-8'})
       res.end('<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/update-password">Recover</a>');return
     }
     if(parsed.pathname.startsWith('/auth/v1/')){
       const target=base+parsed.pathname.slice('/auth/v1'.length)+parsed.search
       const response=await fetch(target,{method:req.method,headers:{'Content-Type':'application/json',...(req.headers.authorization?{Authorization:req.headers.authorization}:{})},...(raw?{body:raw}:{})})
       res.writeHead(response.status,{'content-type':response.headers.get('content-type')||'application/json'})
       res.end(await response.text());return
     }
     const name=parsed.pathname.split('/').at(-1)
     if(!parsed.pathname.startsWith('/rest/v1/rpc/')||!Object.hasOwn(rpcArguments,name)||req.headers.authorization!=='Bearer '+adminKey){
       res.writeHead(403);res.end('{}');return
     }
     const input=JSON.parse(raw||'{}'),args=rpcArguments[name].map(k=>input[k])
     const client=await rpcPool.connect()
     try{await client.query('begin');await client.query('set local role service_role')
       const {rows}=await client.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)
       await client.query('commit');res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(rows[0].result))
     }catch(e){await client.query('rollback');res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({code:e.code,message:'local RPC error'}))}
     finally{client.release()}
   }catch{res.writeHead(500,{'content-type':'application/json'});res.end('{}')}
 })
 await new Promise(ok=>gateway.listen(3101,'127.0.0.1',ok))
 const root=fileURLToPath(new URL('../../',import.meta.url))
 nextApp=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],
  {cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:gatewayOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:gatewayOrigin,SUPABASE_SECRET_KEY:adminKey,NOVA_QUEUE_ENABLED:'true',NOVA_SIGNUP_ENABLED:'true',NOVA_LEGAL_APPROVED:'true',NOVA_LEGAL_VERSION:'qa-only',NOVA_LEGAL_REACCEPT_ENABLED:'true',NOVA_PRIVACY_REQUESTS_ENABLED:'true',NOVA_LEGAL_DRAFT_PREVIEW:'false',NOVA_QUEUE_SECRET:randomBytes(48).toString('hex'),NOVA_RECOVERY_ENABLED:'true',NOVA_RECOVERY_SECRET:randomBytes(48).toString('hex'),NEXT_PUBLIC_NOVA_RECOVERY_ENABLED:'true',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let appReady=false
 for(let i=0;i<40;i++){try{if((await fetch(appOrigin+'/api/nova-queue')).status===405){appReady=true;break}}catch{}await new Promise(r=>setTimeout(r,250))}
 eq(appReady,true)
 async function post(path,body,cookie='',extraHeaders={}){
   const response=await fetch(appOrigin+path,{method:'POST',headers:{origin:appOrigin,'Content-Type':'application/json',cookie,...extraHeaders},body:JSON.stringify(body)})
   return {status:response.status,data:await response.json(),headers:response.headers}
 }
 const slot=await post('/api/nova-queue',{})
 eq(slot.status,200);eq(slot.data.state,'admitted');eq('token' in slot.data,false)
 const jar=slot.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 const signupInput={username:'qa_route_auth',displayName:'QA route',email:'qa-route-auth@example.invalid',password:pwd,acceptedTerms:true,termsVersion:'qa-only'}
 eq((await post('/api/nova-signup',{...signupInput,acceptedTerms:false},jar)).status,400)
 const completed=await post('/api/nova-signup',signupInput,jar)
 eq(completed.status,201);eq(completed.data.state,'created');eq(Object.keys(completed.data).length,1)
 const routeLogin=await call('/token?grant_type=password',{email:signupInput.email,password:pwd})
 eq(routeLogin.status,200);eq(!!routeLogin.data.access_token,true)
 const realUser=routeLogin.data.user.id
 const routeProfile=(await c.query('select role,username from public.profiles where id=$1',[realUser])).rows[0]
 eq(routeProfile.role,'USER');eq(routeProfile.username,'qa_route_auth')
 const persisted=(await c.query('select raw_app_meta_data from auth.users where id=$1',[realUser])).rows[0].raw_app_meta_data
 eq(persisted.nova_legal.terms_version,'qa-only');eq('nova_queue_claim' in persisted,false)
 eq(Number.isFinite(Date.parse(persisted.nova_legal.accepted_at)),true)
 eq(persisted.nova_legal.email_ownership_verified,false)
 const used=(await c.query('select signup_used_at is not null as used,finished_at is not null as finished from nova_queue.tickets where auth_user_id=$1',[realUser])).rows[0]
 eq(used.used,true);eq(used.finished,true)
 eq((await post('/api/nova-signup',signupInput,jar)).status,409)
 eq((await c.query('select count(*)::int n from auth.users')).rows[0].n,3)
 // Real duplicate e-mail and username attempts, each using a fresh reservation.
 let again=await post('/api/nova-queue',{}),againJar=again.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq(again.data.state,'admitted')
 const duplicate=await post('/api/nova-signup',{...signupInput,username:'qa_duplicate_email'},againJar)
 eq(duplicate.status,400);eq(duplicate.data.state,'signup_failed')
 again=await post('/api/nova-queue',{});againJar=again.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq(again.data.state,'admitted')
 const duplicateName=await post('/api/nova-signup',{...signupInput,email:'qa-unused@example.invalid'},againJar)
 eq(duplicateName.status,409);eq(duplicateName.data.state,'username_unavailable')
 eq((await c.query('select count(*)::int n from auth.users')).rows[0].n,3)
 // Real GoTrue sends a recovery email only to local sink. No external SMTP configured.
 const mailCount=capturedMail.length
 const recover=await call('/recover',{email:signupInput.email})
 eq(recover.status,200)
 for(let i=0;i<30&&capturedMail.length===mailCount;i++)await new Promise(r=>setTimeout(r,100))
 eq(capturedMail.length,mailCount+1)
 const message=capturedMail.at(-1).replace(/=\r\n/g,'').replace(/=3D/gi,'=')
 const hash=message.match(/token_hash=([a-zA-Z0-9_-]+)/)?.[1]
 eq(typeof hash,'string')
 const confirm=await fetch(appOrigin+'/auth/confirm?type=recovery&token_hash='+encodeURIComponent(hash),{redirect:'manual'})
 eq(confirm.status,307)
 eq(new URL(confirm.headers.get('location'),appOrigin).pathname,'/auth/update-password')
 const recoveryJar=confirm.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 eq(confirm.headers.getSetCookie().some(x=>x.startsWith('nova_recovery_proof=')),true)
 // Existing account, authenticated by GoTrue, must explicitly accept current terms again.
 await c.query("update nova_legal.settings set enabled=true,version='qa-only' where singleton")
 const legalGet=async(cookie='')=>{const r=await fetch(appOrigin+'/api/nova-legal',{headers:{cookie}});return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')}}
 eq((await legalGet()).status,401)
 eq((await legalGet(recoveryJar)).data.state,'accepted')
 await c.query("update auth.users set raw_app_meta_data=jsonb_set(raw_app_meta_data,'{nova_legal,terms_version}',to_jsonb('qa-previous'::text)) where id=$1",[realUser])
 eq((await legalGet(recoveryJar)).data.state,'required')
 eq(/(?:^|,\s*)private(?:,|$)/.test((await legalGet(recoveryJar)).cache) && /(?:^|,\s*)no-store(?:,|$)/.test((await legalGet(recoveryJar)).cache),true)
 eq((await post('/api/nova-legal',{acceptedTerms:true,termsVersion:'qa-old'},recoveryJar)).status,409)
 eq((await post('/api/nova-legal',{acceptedTerms:false,termsVersion:'qa-only'},recoveryJar)).status,400)
 eq((await post('/api/nova-legal',{acceptedTerms:true,termsVersion:'qa-only',account_id:id},recoveryJar)).status,400)
 eq((await post('/api/nova-legal',{acceptedTerms:true,termsVersion:'qa-only'})).status,401)
 const cross=await fetch(appOrigin+'/api/nova-legal',{method:'POST',headers:{origin:'http://other.example.invalid','Content-Type':'application/json',cookie:recoveryJar},body:JSON.stringify({acceptedTerms:true,termsVersion:'qa-only'})})
 eq(cross.status,403)
 eq((await post('/api/nova-legal',{acceptedTerms:true,termsVersion:'qa-only'},recoveryJar)).data.state,'accepted')
 const first=(await c.query('select accepted_at::text t from nova_legal.acceptances where user_id=$1',[realUser])).rows[0].t
 eq((await post('/api/nova-legal',{acceptedTerms:true,termsVersion:'qa-only'},recoveryJar)).status,200)
 eq((await c.query('select accepted_at::text t from nova_legal.acceptances where user_id=$1',[realUser])).rows[0].t,first)
 eq((await c.query('select count(*)::int n from nova_legal.acceptances')).rows[0].n,1)
 eq((await legalGet(recoveryJar)).data.state,'accepted')
 await c.query('update nova_legal.settings set enabled=false where singleton')
 eq((await legalGet(recoveryJar)).status,503)
 // Account deletion request is non-destructive and bound to the verified session.
 await c.query('update nova_legal.settings set deletion_requests_enabled=true where singleton')
 const reqState=async(cookie='',expected=realUser)=>{const r=await fetch(appOrigin+'/api/nova-account-request',{headers:{cookie,'X-Nova-Viewer':expected}});return {status:r.status,data:await r.json()}}
 eq((await reqState()).status,401)
 eq((await reqState(recoveryJar)).data.state,'none')
 eq((await reqState(recoveryJar,id)).status,409)
 eq((await post('/api/nova-account-request',{action:'request',confirmed:true},recoveryJar,{'X-Nova-Viewer':id})).status,409)
 eq((await post('/api/nova-account-request',{action:'request',confirmed:false},recoveryJar)).status,400)
 eq((await post('/api/nova-account-request',{action:'request',confirmed:true,account_id:id},recoveryJar)).status,400)
 eq((await post('/api/nova-account-request',{action:'request',confirmed:true},recoveryJar,{'X-Nova-Viewer':realUser})).data.state,'requested')
 eq((await reqState(recoveryJar)).data.state,'requested')
 eq((await c.query('select count(*)::int n from nova_legal.account_deletion_requests where user_id=$1',[realUser])).rows[0].n,1)
 eq((await post('/api/nova-account-request',{action:'request',confirmed:true},recoveryJar,{'X-Nova-Viewer':realUser})).data.state,'requested')
 eq((await post('/api/nova-account-request',{action:'cancel',confirmed:true},recoveryJar,{'X-Nova-Viewer':realUser})).data.state,'canceled')
 eq((await reqState(recoveryJar)).data.state,'canceled')
 eq((await c.query('select count(*)::int n from auth.users where id=$1',[realUser])).rows[0].n,1)
 await c.query('update nova_legal.settings set deletion_requests_enabled=false where singleton')
 eq((await reqState(recoveryJar)).status,503)
 const newPassword='qa-recovered-'+randomBytes(18).toString('hex')
 const reset=await post('/api/nova-recovery/complete',{password:newPassword},recoveryJar)
 eq(reset.status,200);eq(reset.data.state,'changed');eq(reset.data.signedOut,true)
 const previous=await call('/token?grant_type=password',{email:signupInput.email,password:pwd})
 eq(previous.status>=400,true)
 const refreshed=await call('/token?grant_type=password',{email:signupInput.email,password:newPassword})
 eq(refreshed.status,200);eq(refreshed.data.user.id,realUser)
 const tokenReuse=await fetch(appOrigin+'/auth/confirm?type=recovery&token_hash='+encodeURIComponent(hash),{redirect:'manual'})
 eq(new URL(tokenReuse.headers.get('location'),appOrigin).pathname,'/auth/error')

 // Bounded defensive rate-limit regression: one already-known invalid fixture password;
 // no credential guessing or target configurable by caller. No requests to hosted services.
 async function loginLimit(email,password,fixtureClient){
  const r=await fetch(base+'/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json','X-Nova-QA-Client':fixtureClient},body:JSON.stringify({email,password})})
  const data=await r.json();return {status:r.status,code:data.error_code,authenticated:!!data.access_token,userId:data.user?.id}
 }
 const fixtureClient='192.0.2.10',knownWrong='synthetic-invalid-not-a-password-guess'
 const unknown=await loginLimit('qa-nonexistent@example.invalid',knownWrong,fixtureClient)
 const known=await loginLimit(signupInput.email,knownWrong,fixtureClient)
 eq(unknown.status,known.status);eq(unknown.code,known.code);eq(known.authenticated,false);eq(unknown.authenticated,false)
 let deniedRate=false,attempted=2
 for(let i=0;i<32;i++){
  const result=await loginLimit(signupInput.email,knownWrong,fixtureClient);attempted++
  eq(result.authenticated,false)
  if(result.status===429){deniedRate=true;break}
  eq(result.status<500,true)
 }
 eq(deniedRate,true);eq(attempted<=34,true)
 const legitimate=await loginLimit(signupInput.email,newPassword,'192.0.2.11')
 eq(legitimate.status,200);eq(legitimate.authenticated,true)
 console.log('Local Auth throttling: fixed wrong fixture; requests before 429:',attempted,'; separate legitimate fixture allowed')
 // Optional bounded actual Auth integration load. Hardcoded loopback, fresh data,
 // Up to 300 fresh synthetic accounts, eight concurrent actions, no external e-mail.
 if(process.argv.includes('--signup-ramp') || process.argv.includes('--signup-ramp-300') || process.argv.includes('--login-ramp-3000') || process.argv.includes('--login-ramp-100') || process.argv.includes('--login-ramp-64')){
  const largerLoginRamp=process.argv.includes('--login-ramp-100')
  const mediumLoginRamp=process.argv.includes('--login-ramp-64')
  const loginRamp=process.argv.includes('--login-ramp-3000') || largerLoginRamp || mediumLoginRamp
  const size=loginRamp||process.argv.includes('--signup-ramp-300')?300:100,parallel=8,startChecks=checks
  // Synthetic credentials stay solely in memory for optional positive-login testing.
  const rampAccounts=[]
  await c.query('update nova_queue.settings set capacity=8')
  const before=(await c.query('select count(*)::int n from auth.users')).rows[0].n
  const initialMailCount=capturedMail.length,signupTimes=[],loginTimes=[],navigationTimes=[],started=performance.now()
  const active=async()=>(await c.query("select count(*)::int n from nova_queue.tickets where finished_at is null and (claimed_at is not null or admitted_until>clock_timestamp())")).rows[0].n
  let maxSampled=0, rateLimitedTickets=0, rateWaitMs=0
  for(let offset=0;offset<size;offset+=parallel){
   const indices=Array.from({length:Math.min(parallel,size-offset)},(_,i)=>offset+i)
   // The batch demand is released together, but each batch is bounded to eight.
   const slots=await Promise.all(indices.map(()=>post('/api/nova-queue',{})))
   // Respect the actual per-network identity quota. Do not disable it or impersonate
   // a new network. When the local shared-network fixture reaches the cap, honor
   // the server's retry delay once; existing reservations remain valid.
   const delayed=[]
   for(const [j,slot] of slots.entries()){
    if(slot.status===429){
     eq(slot.data.state,'rate_limited')
     eq(slot.headers.getSetCookie().length,0)
     eq(Number(slot.headers.get('retry-after')),60)
     eq(slot.data.retryAfter,60)
     delayed.push(j)
    }
   }
   if(delayed.length){
    rateLimitedTickets+=delayed.length
    const waitStart=performance.now()
    await new Promise(resolve=>setTimeout(resolve,60000))
    rateWaitMs+=Math.round(performance.now()-waitStart)
    const retried=await Promise.all(delayed.map(()=>post('/api/nova-queue',{})))
    delayed.forEach((j,k)=>{slots[j]=retried[k]})
   }
   for(const slot of slots){if(slot.status!==200)console.error('Bounded ramp slot failed at offset',offset,'status',slot.status,'state',slot.data.state);eq(slot.status,200);eq(slot.data.state,'admitted')}
   const sampled=await active();eq(sampled,indices.length);maxSampled=Math.max(maxSampled,sampled)
   const submissions=Promise.all(indices.map(async(i,j)=>{
    const username='qa_ramp_'+i,email=username+'@example.invalid',password='qa-'+randomBytes(18).toString('hex')
    const cookie=slots[j].headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
    const t=performance.now()
    const created=await post('/api/nova-signup',{username,displayName:'QA fixture',email,password,acceptedTerms:true,termsVersion:'qa-only'},cookie)
    signupTimes.push(performance.now()-t)
    eq(created.status,201);eq(created.data.state,'created')
    const loginStart=performance.now()
    const fixtureClient=i<254?'198.51.100.'+(i+1):'203.0.113.'+(i-253)
    const login=await loginLimit(email,password,fixtureClient)
    loginTimes.push(performance.now()-loginStart)
    eq(login.status,200);eq(login.authenticated,true)
    if(loginRamp)rampAccounts[i]={email,password,fixtureClient,userId:login.userId}
    return username
   }))
   // Public routes are requested while the same batch is processing, never gated.
   const publicReads=Promise.all(['/','/explore'].map(async path=>{
    const t=performance.now()
    const response=await fetch(appOrigin+path,{signal:AbortSignal.timeout(5000),redirect:'manual'})
    await response.arrayBuffer();navigationTimes.push(performance.now()-t)
    eq(response.status,200);eq(response.headers.getSetCookie().some(x=>x.startsWith('nova_queue_')),false)
   }))
   const [results]=await Promise.all([submissions,publicReads])
   eq(results.length,indices.length);eq(await active(),0)
   // A rejected action or 5xx stops the fixture; no more batches start.
  }
  eq((await c.query('select count(*)::int n from auth.users')).rows[0].n,before+size)
  eq((await c.query("select count(*)::int n from public.profiles where username ~ '^qa_ramp_[0-9]+$' and role='USER'")).rows[0].n,size)
  eq(capturedMail.length,initialMailCount)
  const p95=xs=>Math.round(xs.sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1])
  console.log(JSON.stringify({fixture:'actual local GoTrue signup ramp',accounts:size,maxConcurrentBatch:parallel,maxSampledReservations:maxSampled,rateLimitedTickets,rateWaitMs,signupP95Ms:p95(signupTimes),loginP95Ms:p95(loginTimes),publicReads:navigationTimes.length,publicReadP95Ms:p95(navigationTimes),elapsedMs:Math.round(performance.now()-started),assertions:checks-startChecks,externalMail:0,hosted:false,production:false}))

  if(loginRamp){
   // Ten successful logins per each of the 300 created test accounts.
   // Strict loopback, positive known credentials, progressively bounded batches, no
   // changing provider limits, no live user data and no external traffic.
   const startChecks=checks,started=performance.now(),latencies=[],publicTimes=[],rounds=[]
   const levels=largerLoginRamp?[16,32,32,64,64,100,100,100,100,100]:mediumLoginRamp?[16,32,32,64,64,64,64,64,64,64]:Array(10).fill(16)
   const userCount=(await c.query('select count(*)::int n from auth.users')).rows[0].n
   const ticketCount=(await c.query('select count(*)::int n from nova_queue.tickets')).rows[0].n
   const sessionCount=(await c.query("select count(*)::int n from auth.sessions s join public.profiles p on p.id=s.user_id where p.username ~ '^qa_ramp_[0-9]+$'")).rows[0].n
   for(let round=0;round<levels.length;round++){
    const loginParallel=levels[round],roundStart=latencies.length,roundTime=performance.now()
    for(let offset=0;offset<rampAccounts.length;offset+=loginParallel){
     const batch=rampAccounts.slice(offset,offset+loginParallel)
     const statuses={}
     const jobs=batch.map(async member=>{
      const t=performance.now(),result=await loginLimit(member.email,member.password,member.fixtureClient)
      latencies.push(performance.now()-t)
      statuses[result.status]=(statuses[result.status]||0)+1
      eq(result.status,200);eq(result.authenticated,true);eq(result.userId,member.userId)
     })
     // Keep ordinary navigation active during bounded login traffic.
     if(offset===0)jobs.push((async()=>{
      const t=performance.now();const response=await fetch(appOrigin+'/explore',{signal:AbortSignal.timeout(5000),redirect:'manual'})
      await response.arrayBuffer();publicTimes.push(performance.now()-t)
      eq(response.status,200);eq(response.headers.getSetCookie().some(x=>x.startsWith('nova_queue_')),false)
     })())
     const settled=await Promise.allSettled(jobs)
     const failed=settled.filter(x=>x.status==='rejected')
     if(failed.length){
      console.log(JSON.stringify({fixture:'local positive login ramp stopped',parallel:loginParallel,round:round+1,offset,completedPriorRounds:rounds,statuses,failed:failed.length,hosted:false,production:false}))
      throw failed[0].reason
     }
    }
    rounds.push({parallel:loginParallel,requests:latencies.length-roundStart,p95Ms:p95(latencies.slice(roundStart)),elapsedMs:Math.round(performance.now()-roundTime)})
    console.log(JSON.stringify({fixture:'local positive login round',round:round+1,...rounds.at(-1)}))
   }
   eq(latencies.length,3000)
   eq((await c.query('select count(*)::int n from auth.users')).rows[0].n,userCount)
   eq((await c.query('select count(*)::int n from nova_queue.tickets')).rows[0].n,ticketCount)
   eq((await c.query("select count(*)::int n from auth.sessions s join public.profiles p on p.id=s.user_id where p.username ~ '^qa_ramp_[0-9]+$'")).rows[0].n,sessionCount+3000)
   eq(capturedMail.length,initialMailCount)
   const elapsed=Math.round(performance.now()-started)
   console.log(JSON.stringify({fixture:'actual local GoTrue positive login ramp',accounts:size,loginRequests:latencies.length,maxConcurrentBatch:Math.max(...levels),rounds,publicReads:publicTimes.length,loginP95Ms:p95(latencies),publicReadP95Ms:p95(publicTimes),elapsedMs:elapsed,assertions:checks-startChecks,externalMail:0,hosted:false,production:false}))
   rampAccounts.length=0
  }

 }
 console.log('Real local GoTrue v2.200.0 assertions:',checks,'; actual Next signup + recovery, local SMTP sink only, no hosted Auth credentials')

}catch(e){console.error('REAL_AUTH_TEST_FAILED at checks',checks,e.message,e.stack?.split('\n').slice(1,3).join('\n'));process.exitCode=1}
finally{nextApp?.kill();gateway?.close();smtp?.close();await rpcPool?.end();auth?.kill();await c?.end();await pg.stop()}
