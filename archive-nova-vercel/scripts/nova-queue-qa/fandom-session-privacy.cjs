/** Local simulated session changes; every account/fandom is fictitious. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const old={id:'cccccccc-cccc-4ccc-accc-cccccccccccc',name:'Fandom Alfa QA',slug:'alfa-qa',work_count:4,total_words:800}
const next={id:'dddddddd-dddd-4ddd-addd-dddddddddddd',name:'Fandom Beta QA',slug:'beta-qa',work_count:1,total_words:100}
const guest={id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',name:'Fandom Visitante QA',slug:'guest-qa',work_count:2,total_words:200}
let waitOld=false,requests=[],checks=0,saveMode=false,oldListStarted=false,deleteStarted=false
const saved=(name,id)=>({id,name,query:'synthetic',filters:{},updated_at:new Date(0).toISOString()})
const oldSaved=saved('Busca Alfa QA','aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'),newSaved=saved('Busca Beta QA','bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb'),delayedSaved=saved('Busca tardia Alfa QA','cccccccc-3333-4333-8333-cccccccccccc')
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c)
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/active_fandoms')){requests.push(actor);if(waitOld&&actor===a)await new Promise(r=>setTimeout(r,1200));return send(200,[actor===a?old:actor===b?next:guest])}
 if(p.endsWith('/saved_searches_list')){
  if(actor===a&&saveMode){oldListStarted=true;await new Promise(r=>setTimeout(r,1200));return send(200,[delayedSaved])}
  return send(200,actor===a?[oldSaved]:actor===b?[newSaved]:[])
 }
 if(p.endsWith('/saved_search_upsert')){saveMode=true;return send(200,'cccccccc-3333-4333-8333-cccccccccccc')}
 if(p.endsWith('/saved_search_delete')){deleteStarted=true;await new Promise(r=>setTimeout(r,1200));return send(503,{message:'synthetic failure'})}
 if(p.endsWith('/platform_stats'))return send(200,{works:7,fandoms:3,users:3,words:1100})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function run(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const surfaces=[{route:'/explore',selector:'a.mini-link',width:390},{route:'/',selector:'.landing-fandom-list a',width:390},{route:'/explore?auth=login',selector:'.dynamic-links .mini-link',width:1366}]
  async function open(surface,id=a,theme=null){
   const ctx=await browser.newContext({viewport:{width:surface.width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   if(theme)await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme);const p=await ctx.newPage();await p.goto(origin+surface.route)
   if(surface.route.includes('auth=login'))await p.getByRole('button',{name:'Fechar',exact:true}).click()
   return {ctx,p,sel:surface.selector}
  }
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  async function shown(t,name){await t.p.locator(t.sel).filter({hasText:name}).first().waitFor({state:'attached'})}
  const count=(t,name)=>t.p.locator(t.sel).filter({hasText:name}).count()
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('fandom-session-privacy',surfaces.map((s,i)=>({name:'fandom-'+i,open:(w,t)=>open({...s,width:w},a,t),ready:t=>shown(t,old.name)})));return}
  if(process.env.NOVA_QA_LEGACY==='1'){
   for(const s of surfaces){const t=await open(s);await shown(t,old.name);await change(t,b);await t.p.waitForTimeout(1500);eq(await count(t,old.name)>0,true);await t.ctx.close()}
   return
  }
  for(const s of surfaces){
   const t=await open(s);await shown(t,old.name);eq(await count(t,old.name)>0,true)
   await change(t,b);await shown(t,next.name);eq(await count(t,old.name),0)
   await change(t,null);await shown(t,guest.name);eq(await count(t,next.name),0);await t.ctx.close()
   waitOld=true;const before=requests.length,d=await open(s)
   for(let i=0;i<50&&!requests.slice(before).includes(a);i++)await new Promise(r=>setTimeout(r,25))
   eq(requests.slice(before).includes(a),true);await change(d,b);await shown(d,next.name);await d.p.waitForTimeout(1400);eq(await count(d,old.name),0);eq(await count(d,next.name)>0,true);await d.ctx.close();waitOld=false
  }
  const t=await open(surfaces[0]);await t.p.getByRole('button',{name:oldSaved.name,exact:true}).waitFor()
  t.p.once('dialog',dialog=>dialog.accept('Busca fictícia'))
  await t.p.getByRole('button',{name:'Salvar busca'}).click()
  for(let i=0;i<50&&!oldListStarted;i++)await new Promise(r=>setTimeout(r,25))
  eq(oldListStarted,true);await change(t,b);await t.p.getByRole('button',{name:newSaved.name,exact:true}).waitFor()
  await t.p.waitForTimeout(1400);eq(await t.p.getByRole('button',{name:delayedSaved.name,exact:true}).count(),0)
  eq(await t.p.getByRole('button',{name:newSaved.name,exact:true}).count(),1)
  await t.p.getByRole('button',{name:'Excluir '+newSaved.name}).click()
  for(let i=0;i<50&&!deleteStarted;i++)await new Promise(r=>setTimeout(r,25))
  eq(deleteStarted,true);await change(t,null);await shown(t,guest.name);await t.p.waitForTimeout(1400)
  eq(await t.p.getByText('Não foi possível excluir essa busca.',{exact:true}).count(),0)
  eq(await t.p.getByRole('button',{name:newSaved.name,exact:true}).count(),0);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Fandom viewer lifecycle assertions:',checks,'requests:',requests)}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
