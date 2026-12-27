// Isolated fictional account-status workflow; no real deletion or data.
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let calls=[],checks=0,delay=false;const states={[a]:'requested',[b]:'none'},sleep=ms=>new Promise(r=>setTimeout(r,ms)),eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,actor=Object.keys(tokens).find(id=>(req.headers.authorization||'').includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/nova_account_deletion_request')){
   if(req.headers.authorization!=='Bearer qa-admin-key')return send(403,{})
   const {account_id:id,request_action:action}=body;calls.push({id,action})
   if(!(id in states))return send(403,{})
   if(action==='request')states[id]='requested';if(action==='cancel')states[id]='canceled'
   const state=states[id];if(delay&&id===a)await sleep(1200)
   return send(200,state)
 }
 return send(200,[])
})
async function start(enabled){
 const p=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NOVA_PRIVACY_REQUESTS_ENABLED:String(enabled),NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'qa-public-only',SUPABASE_URL:db,SUPABASE_SECRET_KEY:'qa-admin-key',NEXT_TELEMETRY_DISABLED:'1',NOVA_LEGAL_CONTACT_EMAIL:'privacy-qa@example.invalid'},stdio:'ignore'})
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)return p}catch{}await sleep(250)}p.kill();throw Error('start timeout')
}
async function stop(p){p.kill();await new Promise(r=>p.once('exit',r))}
;(async()=>{
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok));app=await start(false);eq((await fetch(origin+'/settings/privacy')).status,404)
  await stop(app);app=await start(true)
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a){const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await ctx.addInitScript(()=>{if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await ctx.newPage();await p.goto(origin+'/settings/privacy');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const requested='Solicitação registrada, aguardando análise.',none='Nenhuma solicitação ativa.'
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open();await t.p.getByText(requested,{exact:true}).waitFor();await t.p.getByRole('checkbox').check();await change(t,b);await sleep(700);eq(await t.p.getByText(requested,{exact:true}).count(),1);eq(await t.p.getByRole('checkbox').isChecked(),true);await t.ctx.close();return
  }
  for(const width of [320,390,1366]){
   states[a]='requested';states[b]='none';const t=await open(width,a);await t.p.getByText(requested,{exact:true}).waitFor();eq(await t.p.locator('.nova-account-privacy .settings-card').first().evaluate(e=>getComputedStyle(e).flexDirection),'column');if(process.env.NOVA_QA_SCREENSHOTS){await t.p.evaluate(()=>scrollTo(0,0));await t.p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'privacy-request-pt-'+width+'.png')})};await t.p.getByRole('checkbox').check()
   await change(t,b);await t.p.getByText(none,{exact:true}).waitFor();eq(await t.p.getByRole('checkbox').isChecked(),false);eq(await t.p.getByRole('button',{name:'Enviar solicitação'}).isDisabled(),true)
   await t.p.getByRole('checkbox').check();await t.p.getByRole('button',{name:'Enviar solicitação'}).click();await t.p.getByText(requested,{exact:true}).waitFor();eq(states[a],'requested');eq(states[b],'requested')
   await t.p.getByRole('checkbox').check();await t.p.getByRole('button',{name:'Cancelar solicitação'}).click();await t.p.getByText('Solicitação cancelada.',{exact:true}).waitFor();eq(states[b],'canceled')
   await change(t,null);await t.p.getByText('Entre na sua conta para consultar a solicitação.',{exact:true}).waitFor();eq(await t.p.getByRole('checkbox').count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.p.getByRole('button',{name:'English',exact:true}).click();await t.p.getByText('Sign in to check the request.',{exact:true}).waitFor();eq(await t.p.getByRole('heading',{name:'Your data and account'}).count(),1);eq(await t.p.locator('a[href="mailto:privacy-qa@example.invalid"]').count(),1);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(process.env.NOVA_QA_SCREENSHOTS){await t.p.evaluate(()=>scrollTo(0,0));await t.p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'privacy-request-en-'+width+'.png')})};await t.ctx.close()
  }
  states[a]='requested';states[b]='none';delay=true;const offset=calls.length,t=await open(390,a)
  for(let i=0;i<80&&!calls.slice(offset).some(x=>x.id===a&&x.action==='status');i++)await sleep(25)
  eq(calls.slice(offset).some(x=>x.id===a&&x.action==='status'),true);await change(t,b);await t.p.getByText(none,{exact:true}).waitFor();await sleep(1400);eq(await t.p.getByText(requested,{exact:true}).count(),0);await t.ctx.close();delay=false
  const req=(verb,account,expected)=>fetch(origin+'/api/nova-account-request',{method:verb,headers:{cookie:'sb-127-auth-token='+cookie(account),origin,'Content-Type':'application/json',...(expected?{'X-Nova-Viewer':expected}:{})},...(verb==='POST'?{body:JSON.stringify({action:'cancel',confirmed:true})}:{})})
  const before=calls.length
  eq((await req('GET',b,a)).status,409);eq((await req('POST',b,a)).status,409);eq((await req('POST',b,null)).status,409);eq(calls.length,before)
  eq((await req('GET',a,a)).status,200);eq(states[a],'requested');eq(states[b],'none')
 }finally{await browser?.close();app?.kill();stub.close();console.log('Privacy request UI assertions:',checks)}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
