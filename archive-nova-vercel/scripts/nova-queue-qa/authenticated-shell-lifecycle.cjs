/** Regression for account transitions and delayed responses in shared navigation/home. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbbb'.slice(0,36)
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[owner]:tok(owner),[other]:tok(other)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const books={
 [owner]:{id:'00000000-0000-4000-8000-000000000001',creator_id:owner,title:'Leitura privada QA alfa',author_username:'autorficticio',author_display_name:'Autor fictício',summary:'Fictícia',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:[],tags:[],word_count:800,chapter_count:1,progress:20,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0},
 [other]:{id:'00000000-0000-4000-8000-000000000002',creator_id:other,title:'Leitura privada QA beta',author_username:'autorficticio',author_display_name:'Autor fictício',summary:'Fictícia',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:[],tags:[],word_count:800,chapter_count:1,progress:40,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0}
}
let checks=0,delay=false,reads=0,homeRequests=0,authRequests=0,bookmarkRequests=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('access-control-expose-headers','Content-Range');res.setHeader('content-type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user')){authRequests++;return actor?send(200,user(actor)):send(401,{message:'No test account'})}
 if(p.endsWith('/profiles')){
  reads++;if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1400))
  return actor?send(200,{username:actor===owner?'qa_alfa':'qa_beta',display_name:actor===owner?'Alfa QA':'Beta QA',role:actor===owner?'ADMIN':'USER'}):send(200,null)
 }
 if(p.endsWith('/notifications')){if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1400));res.setHeader('Content-Range','0-0/'+(actor===owner?7:1));return send(200,[])}
 if(p.endsWith('/personalized_home')){
  homeRequests++;const result={viewer:{authenticated:!!actor,library_count:actor?5:0,unread_notifications:actor===owner?7:1},stats:{works:2,users:2,fandoms:1,words:1600},continue_reading:actor?[books[actor]]:[],recommended:[],following:[],recent:[],fandoms:[]}
  if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1400));return send(200,result)
 }
 if(p.endsWith('/toggle_bookmark')){bookmarkRequests++;return send(200,true)}
 if(p.endsWith('/search_works'))return send(200,[])
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(route,width=1366){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(owner),url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage(),net=[];p.on('request',r=>net.push(r.url()));await p.goto(origin+route);return {ctx,p,net}
  }
  async function change(t,id){
   await t.ctx.clearCookies()
   if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)
  }
  const legacy=process.env.NOVA_QA_LEGACY==='1'
  if(legacy){
   const t=await open('/home');await t.p.getByText('Leitura privada QA alfa',{exact:true}).waitFor();await t.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).waitFor()
   await change(t,null);await t.p.waitForTimeout(400)
   eq(await t.p.getByText('Leitura privada QA alfa',{exact:true}).count()>0,true)
   eq(await t.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).count()>0,true)
   await t.ctx.close()
   console.log('Legacy home and sidebar stale identity reproduced')
   return
  }
  for(const width of [390,1366]){
   const t=await open('/home',width);await t.p.getByText('Leitura privada QA alfa',{exact:true}).waitFor()
   if(width===1366)await t.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).waitFor()
   await change(t,null);await t.p.getByText('Leitura privada QA alfa',{exact:true}).waitFor({state:'detached'})
   await t.p.getByRole('heading',{name:'Encontre sua próxima história.'}).waitFor();eq(await t.p.getByText('Leitura privada QA alfa',{exact:true}).count(),0)
   eq(await t.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).count(),0)
   await change(t,other);await t.p.getByText('Leitura privada QA beta',{exact:true}).waitFor();eq(await t.p.getByText('Leitura privada QA alfa',{exact:true}).count(),0)
   if(width===1366)await t.p.locator('.profile-mini').getByText('Beta QA',{exact:true}).waitFor()
   eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await t.ctx.close()
  }
  delay=true
  const earlyReads=reads,earlyHome=homeRequests,t=await open('/home')
  await t.p.waitForFunction(()=>document.querySelector('.home-v47-pulse'));for(let i=0;i<40&&!(reads>earlyReads&&homeRequests>earlyHome);i++)await new Promise(r=>setTimeout(r,25))
  eq(reads>earlyReads&&homeRequests>earlyHome,true)
  await change(t,other);await t.p.getByText('Leitura privada QA beta',{exact:true}).waitFor();await t.p.waitForTimeout(1600)
  eq(await t.p.getByText('Leitura privada QA alfa',{exact:true}).count(),0);eq(await t.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).count(),0)
  await t.ctx.close()
  const before=reads,h=await open('/classics')
  for(let i=0;i<40&&reads<=before;i++)await new Promise(r=>setTimeout(r,25))
  eq(reads>before,true);await change(h,null);await h.p.waitForTimeout(1600)
  eq(await h.p.locator('.nova-header').getAttribute('data-signed-in'),'false')
  eq(await h.p.locator('.nova-header').getByRole('link',{name:'Admin Center'}).count(),0)
  eq(await h.p.locator('.nova-header').getByRole('link',{name:'Moderação'}).count(),0)
  await h.ctx.close()
  delay=false
  const a0=authRequests,x=await open('/explore')
  await x.p.locator('.profile-mini').getByText('Alfa QA',{exact:true}).waitFor()
  await x.p.waitForTimeout(1000);const direct=x.net.filter(url=>url===db+'/auth/v1/user').length;const upstream=authRequests-a0;console.log('Explore direct browser Auth requests:',direct,'all fixture:',upstream);eq(direct,1);assert(upstream<15,'unexpected background route verification');checks++
  await x.p.locator('.nav-stack').getByRole('link',{name:'Início',exact:true}).click();await x.p.waitForURL('**/home');await x.p.getByText('Leitura privada QA alfa',{exact:true}).waitFor();checks++
  await x.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Shared identity lifecycle browser assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
