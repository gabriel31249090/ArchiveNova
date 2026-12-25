/** Functional and visual local-only admin queue panel fixture. Every account,
 * metric and control response is synthetic; never contacts hosted services. */
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),{join,resolve}=require('node:path'),axe=require('axe-core')
const root=resolve(__dirname,'../..'),port=3102,base='http://127.0.0.1:'+port,db='http://127.0.0.1:3119',out=process.env.NOVA_QA_SCREENSHOTS,baseline=process.env.NOVA_QA_BASELINE==='1'
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',user={id,email:'qa-panel@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'fictional-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'fictional-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const initial=()=>({gateEnabled:true,admissionsPaused:false,capacity:300,adaptiveEnabled:true,effectiveCapacity:128,adaptiveReason:'fictional-fixture',waiting:3000,admitted:100,processing:28,completedFiveMinutes:120,staleClaims:2,available:0,sampledAt:new Date().toISOString()})
let role='ADMIN',metrics=initial(),failRead=false,failWrite=false,reads=0,writes=0
let checks=0,failures=0,audits=0,incomplete=0
const check=(v,label)=>{checks++;if(!v){failures++;if(!baseline)throw Error(label);console.log('Baseline:',label)}}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',req.headers.origin||base);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p==='/auth/v1/user')return send(200,user)
 if(p==='/rest/v1/profiles')return send(200,{id,role,username:'qa_panel',status:'ACTIVE',display_name:'Conta fictícia QA'})
 if(p==='/rest/v1/rpc/nova_queue_admin_metrics'){reads++;return failRead?send(503,{message:'QA simulated read failure'}):send(200,metrics)}
 if(p==='/rest/v1/rpc/nova_queue_admin_controls'){
  writes++;let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw)
  // This is only a local stub response representing a change on the synthetic
  // panel, with no actual database or service connected.
  metrics={...metrics,capacity:b.next_capacity,effectiveCapacity:Math.min(metrics.effectiveCapacity,b.next_capacity),admissionsPaused:b.next_pause,sampledAt:new Date().toISOString()}
  return failWrite?send(503,{message:'QA simulated ambiguous response'}):send(200,metrics)
 }
 return send(200,[])
})
;(async()=>{
 let fixture,browser,app
 try{
  if(out)mkdirSync(out,{recursive:true})
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<40;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const [theme,width,height] of [['light',320,720],['dark',390,844],['light',1366,900],['dark',1366,900]]){
   role='ADMIN';metrics=initial();failRead=false;failWrite=false;const writeBase=writes
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx);await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme);await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db))
   const p=await ctx.newPage();await p.goto(fixture.origin+'/admin/queue')
   const heading=p.getByRole('heading',{name:'Nova Queue · cadastro'}),panel=heading.locator('xpath=../..').locator('xpath=..'),refresh=p.getByRole('button',{name:'Atualizar métricas'}),cap=p.getByRole('spinbutton',{name:'Limite de vagas'}),pause=p.getByRole('checkbox',{name:'Pausar novas admissões'}),apply=p.getByRole('button',{name:'Aplicar alterações'})
   await heading.waitFor({timeout:15000});await cap.waitFor()
   check(await cap.inputValue()==='300',width+' initial capacity')
   check(await p.getByText('Teto efetivo',{exact:true}).count()===1,width+' effective capacity displayed')
   check(await p.getByText('3.000',{exact:true}).count()===1,width+' waiting number formatted')
   check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' no page overflow')
   check(await pause.evaluate(e=>e.getBoundingClientRect().width<=32&&e.getBoundingClientRect().height<=32),width+' reasonable checkbox size')
   if(out){
    await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-queue-admin.png'),fullPage:true,animations:'disabled'})
    if(!baseline&&width<800){await p.locator('.nova-queue-admin-metrics').scrollIntoViewIfNeeded();await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-queue-metrics-viewport.png')})}
   }
   if(!baseline){await p.evaluate(axe.source);const a=await p.evaluate(async()=>{const target=document.querySelector('.nova-queue-admin');const r=await window.axe.run(target,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return{violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});audits++;incomplete+=a.incomplete;check(a.violations.length===0,width+' axe '+JSON.stringify(a))}
   failRead=true;await refresh.click();await p.getByText('Não foi possível consultar os dados da fila.',{exact:false}).waitFor()
   check(await cap.isDisabled()&&await pause.isDisabled(),width+' stale controls disabled after read failure')
   check(await apply.isDisabled(),width+' stale save unavailable')
   if(baseline){console.log('baseline',width,theme,'read failure retained sample; control disabled?',await cap.isDisabled());await ctx.close();continue}
   check(await panel.getByText('Amostra desatualizada',{exact:false}).isVisible(),width+' stale sample clearly identified')
   if(out){
    await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-queue-admin-stale.png'),fullPage:true,animations:'disabled'})
    if(width<800){await p.locator('.nova-queue-admin-stale').scrollIntoViewIfNeeded();await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-queue-stale-viewport.png')})}
   }
   failRead=false;await refresh.click();await p.waitForFunction(()=>!document.querySelector('.nova-queue-admin input[type=number]').disabled)
   check(await cap.inputValue()==='300',width+' authoritative sample restored')
   if(width===320){
    const valid=metrics;metrics={...metrics,effectiveCapacity:301}
    await refresh.click();await p.getByText('Não foi possível consultar os dados da fila.',{exact:false}).waitFor()
    check(await cap.isDisabled()&&await apply.isDisabled(),'semantically invalid fictional sample cannot enable controls')
    metrics=valid;await refresh.click();await p.waitForFunction(()=>!document.querySelector('.nova-queue-admin input[type=number]').disabled)
    check(await cap.inputValue()==='300','valid sample restores controls')
   }
   await cap.fill('301');check(await apply.isDisabled(),width+' configured ceiling enforced in UI')
   await cap.fill('120');await pause.check();await apply.click();const confirm=p.locator('dialog.nova-confirm-dialog[open]');await confirm.waitFor();check(await confirm.getByText('Teto configurado: 120.',{exact:false}).isVisible(),width+' confirmation states requested capacity');await confirm.getByRole('button',{name:'Cancelar',exact:true}).click();check(writes===writeBase,width+' confirmation cancelled without mock mutation')
   failWrite=true;await apply.click();await confirm.waitFor();await confirm.getByRole('button',{name:'Aplicar',exact:true}).click();await p.getByText('Não foi possível atualizar a fila.',{exact:false}).waitFor()
   check(writes===writeBase+1,width+' one fictional operation attempted')
   check(await cap.isDisabled()&&await pause.isDisabled()&&await apply.isDisabled(),width+' ambiguous response requires refresh')
   failWrite=false;await refresh.click();await p.waitForFunction(()=>!document.querySelector('.nova-queue-admin input[type=number]').disabled)
   check(await cap.inputValue()==='120'&&await pause.isChecked(),width+' refresh shows actual synthetic state')
   await cap.fill('180');await pause.uncheck();await apply.focus();await apply.press('Enter');await confirm.waitFor()
   if(!baseline){
    const cancel=confirm.getByRole('button',{name:'Cancelar',exact:true}),beforeCancel=writes
    check(await cancel.evaluate(e=>e===document.activeElement),width+' non-danger confirmation starts on cancel')
    await p.keyboard.press('Enter');await confirm.waitFor({state:'hidden'})
    check(writes===beforeCancel,width+' repeated Enter cancels ordinary settings confirmation')
    check(await apply.evaluate(e=>e===document.activeElement),width+' focus returns to apply')
    await apply.click();await confirm.waitFor()
   }
   await confirm.getByRole('button',{name:'Aplicar',exact:true}).click();await p.getByText('Configuração registrada.',{exact:true}).waitFor()
   check(writes===writeBase+2&&metrics.capacity===180&&metrics.admissionsPaused===false,width+' confirmed local update')
   check(await p.getByText('Proteção de cadastro:',{exact:false}).isVisible()&&metrics.gateEnabled===true,width+' gate unchanged')
   await ctx.close()
  }
  role='MODERATOR';const readBase=reads,writeBase=writes,ctx=await browser.newContext({...fixture.context,viewport:{width:390,height:844},serviceWorkers:'block'})
  await engine.isolateMockNetwork(ctx);await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));const p=await ctx.newPage();await p.goto(fixture.origin+'/admin/queue');await p.getByRole('heading',{name:'Acesso negado'}).waitFor()
  check(reads===readBase&&writes===writeBase,'moderator gate without synthetic metrics request');await ctx.close()
  if(!baseline){
   role='ADMIN';failRead=true;failWrite=false;metrics={...initial(),gateEnabled:false,adaptiveEnabled:false,effectiveCapacity:300,waiting:0,admitted:0,processing:0,completedFiveMinutes:0,staleClaims:0,available:0}
   const empty=await browser.newContext({...fixture.context,viewport:{width:390,height:844},serviceWorkers:'block'})
   await engine.isolateMockNetwork(empty);await empty.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await empty.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));const q=await empty.newPage();await q.goto(fixture.origin+'/admin/queue')
   await q.getByText('Não foi possível consultar os dados da fila.',{exact:false}).waitFor();await q.getByText('Nenhum dado disponível.',{exact:true}).waitFor()
   check(await q.getByRole('spinbutton',{name:'Limite de vagas'}).count()===0,'initial read failure has no controls')
   failRead=false;await q.getByRole('button',{name:'Atualizar métricas'}).click();await q.getByRole('spinbutton',{name:'Limite de vagas'}).waitFor()
   check(await q.locator('.nova-queue-admin-metrics article').count()===7,'empty-but-valid aggregate sample renders all metrics')
   check(await q.getByText('Desativada',{exact:true}).count()===2,'empty sandbox shows disabled protection and adaptation')
   await empty.close()
  }
  console.log('Admin queue panel checks:',checks,engine.name,'baseline',baseline,'failed',failures,'axe views',audits,'incomplete',incomplete)
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
