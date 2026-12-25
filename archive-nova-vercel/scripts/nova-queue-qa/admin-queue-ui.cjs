const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',dbPort=Number(process.env.NOVA_QA_DB_PORT||3101),db='http://127.0.0.1:'+dbPort,id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let role='ADMIN',metricsCalls=0,changes=0,checks=0
const initial=()=>({gateEnabled:false,admissionsPaused:false,capacity:300,adaptiveEnabled:false,effectiveCapacity:300,adaptiveReason:'disabled',waiting:12,admitted:0,processing:0,completedFiveMinutes:0,staleClaims:0,available:0,sampledAt:new Date().toISOString()})
let metrics=initial()
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{const p=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json');if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p==='/rest/v1/profiles'){res.end(JSON.stringify({id,role,username:'qa',status:'ACTIVE',display_name:'QA'}));return}
 if(p==='/rest/v1/rpc/nova_queue_admin_metrics'){metricsCalls++;res.end(JSON.stringify(metrics));return}
 if(p==='/rest/v1/rpc/nova_queue_admin_controls'){changes++;let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw);eq(Object.keys(b).sort().join(','),'next_capacity,next_pause');metrics={...metrics,capacity:b.next_capacity,effectiveCapacity:b.next_capacity,admissionsPaused:b.next_pause};res.end(JSON.stringify(metrics));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok));const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'ignore'});let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   role='ADMIN';metrics=initial();const base=changes
   const ctx=await browser.newContext({viewport:{width,height:844}});await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const page=await ctx.newPage();await page.goto(origin+'/admin/queue')
   await page.getByRole('heading',{name:'Nova Queue · cadastro'}).waitFor({timeout:15000});await page.getByText('Na espera',{exact:true}).waitFor()
   const cap=page.getByRole('spinbutton',{name:'Limite de vagas'});eq(await cap.inputValue(),'300');eq(await page.getByText('Desativada',{exact:true}).count(),2);eq(await page.getByText('Teto efetivo',{exact:true}).count(),1)
   await cap.fill('301');eq(await page.getByRole('button',{name:'Aplicar alterações'}).isDisabled(),true);await cap.fill('120');await page.getByRole('checkbox',{name:'Pausar novas admissões'}).check()
   await page.getByRole('button',{name:'Aplicar alterações'}).click();await page.getByRole('button',{name:'Aplicar',exact:true}).click();await page.getByText('Configuração registrada.').waitFor()
   eq(changes,base+1);eq(await cap.inputValue(),'120');eq(metrics.gateEnabled,false);eq(metrics.admissionsPaused,true);eq(await page.getByText('Novas admissões pausadas',{exact:false}).count()>0,true)
   await ctx.close()
  }
  role='MODERATOR';const base=metricsCalls;const ctx=await browser.newContext();await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const page=await ctx.newPage();await page.goto(origin+'/admin/queue');await page.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(metricsCalls,base);await ctx.close()
  console.log('Queue admin simulated UI assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
