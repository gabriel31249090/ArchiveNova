// Local fictional provider responses only. No real registrations or credentials.
const axe=require('axe-core'),engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const db='http://127.0.0.1:3119',port=3108,marker='QA_FICTIONAL_PROVIDER_DETAIL',legacy=process.env.NOVA_QA_EXPECT_LEGACY==='1',queued=process.env.NOVA_QA_QUEUED==='1'
const stub=createServer((req,res)=>{res.setHeader('content-type','application/json');res.end('[]')})
const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++};let checks=0
async function main(){let browser,app,fixture
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const theme of legacy?['light']:['light','dark'])for(const width of legacy?[390]:[320,1366]){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:850},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
   await engine.isolateMockNetwork(ctx)
   await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme)
   let scenario='duplicate',signupCalls=0,polls=0,queuedCalls=0,providerLogs=[],pageErrors=[]
   await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url()),headers={'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS','content-type':'application/json'}
    const send=(status,value)=>route.fulfill({status,headers,body:JSON.stringify(value)})
    if(u.hostname==='127.0.0.1'&&u.port==='3119'){
     if(route.request().method()==='OPTIONS')return send(200,{})
     if(u.pathname.endsWith('/is_username_available'))return scenario==='availability_error'?send(400,{message:marker,details:marker,code:'XX000'}):send(200,scenario!=='taken')
     if(u.pathname.endsWith('/auth/v1/signup')){signupCalls++;const code=scenario==='weak'?'weak_password':scenario==='limit'?'over_request_rate_limit':scenario==='server'?'unexpected_failure':'user_already_exists';return send(scenario==='limit'?429:scenario==='server'?503:400,{code,error_code:code,msg:marker,message:marker,details:marker})}
     if(u.pathname.endsWith('/auth/v1/user'))return send(401,{message:'No fictional account'})
     return send(200,[])
    }
    if(u.origin===fixture.origin&&u.pathname==='/api/nova-queue'&&queued){
     // Resume requests are observational; no credentials or real reservation.
     if(route.request().postData()?.includes('"resume"'))return send(200,{state:'none'})
     polls++
     if(scenario==='queue_malformed')return route.fulfill({status:502,contentType:'text/plain',body:marker})
     if(scenario==='queue_processing')return send(200,{state:'processing',detail:marker})
     if(scenario==='queue_disabled')return send(503,{state:'disabled',detail:marker})
     return send(200,{state:'admitted'})
    }
    if(u.origin===fixture.origin&&u.pathname==='/api/nova-signup'&&queued){queuedCalls++;if(scenario==='signup_malformed')return route.fulfill({status:502,contentType:'text/plain',body:marker});return send(409,{state:'username_unavailable',detail:marker})}
    if(u.origin===fixture.origin)return route.continue()
    return route.abort()
   })
   const page=await ctx.newPage();page.on('console',m=>providerLogs.push(m.text()));page.on('pageerror',e=>pageErrors.push(e.message))
   await page.goto(fixture.origin+'/explore?auth=register',{waitUntil:'domcontentloaded'})
   const dialog=page.locator('dialog.auth-dialog');await dialog.waitFor({state:'visible'});const submit=dialog.locator('button[type=submit]'),error=dialog.locator('.form-error')
   await dialog.locator('input[name=username]').fill('qa_fictional_member');await dialog.locator('input[name=email]').fill('qa@example.invalid');await dialog.locator('input[name=password]').fill('qa-only-fictional-password')
   if(queued)await dialog.getByRole('checkbox',{name:/Li a política de privacidade/}).check()
   const cases=queued?[
    ['queue_malformed','O cadastro está temporariamente indisponível. Você pode continuar navegando.'],
    ['queue_processing','Um cadastro anterior ainda está sendo processado. Aguarde e tente entrar.'],
    ['queue_disabled','O cadastro está temporariamente indisponível. Você pode continuar navegando.'],
    ['signup_malformed','Não foi possível confirmar o cadastro. Tente entrar antes de repetir.'],
    ['signup_taken','Esse nome de usuário já está em uso.'],
   ]:[['availability_error','Não foi possível verificar o nome de usuário. Tente novamente.'],['taken','Esse nome de usuário já está em uso.'],['duplicate','Não foi possível criar sua conta. Confira os dados ou tente entrar se você já possui uma conta.'],['weak','Escolha uma senha mais forte e tente novamente.'],['limit','Muitas tentativas de cadastro. Aguarde um pouco e tente novamente.'],['server','O cadastro está temporariamente indisponível. Tente novamente mais tarde.']]
   if(legacy){scenario='duplicate';await submit.click();await page.waitForFunction(()=>document.querySelector('dialog.auth-dialog .form-error')?.textContent?.includes('QA_FICTIONAL_PROVIDER_DETAIL'));eq((await error.innerText()).includes(marker),true);eq(providerLogs.some(s=>s.includes(marker)),true);eq(signupCalls,1);await ctx.close();continue}
   for(const [kind,expected] of cases){scenario=kind;await submit.click();try{await page.waitForFunction(msg=>document.querySelector('dialog.auth-dialog .form-error')?.textContent===msg,expected,{timeout:12000})}catch(e){console.error('Synthetic signup case failed',JSON.stringify({kind,actual:await error.innerText(),signupCalls,polls,queuedCalls}));throw e};eq(await error.innerText(),expected,kind);eq(await dialog.getByText(marker,{exact:false}).count(),0,kind);eq(providerLogs.some(s=>s.includes(marker)),false,kind);eq(await submit.isEnabled(),true);eq(await dialog.locator('input[name=password]').inputValue(),'qa-only-fictional-password')}
   eq(pageErrors.length,0);eq(queued?signupCalls:polls,0);eq(queued?queuedCalls:signupCalls,queued?2:4);if(!queued)eq(providerLogs.some(s=>s==='[Archive Nova] UI operation failed: signup-provider'),true)
   await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);await page.evaluate(axe.source);const audit=await page.evaluate(async()=>{const r=await window.axe.run(document.querySelector('dialog.auth-dialog'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});console.log(JSON.stringify({engine:engine.name,theme,width,audit}));eq(audit.violations.length,0,theme+'/'+width+' accessibility')
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,engine.name+'-'+theme+'-'+width+'-'+(queued?'queue':'legacy')+'.png')})
   await ctx.close()
  }
  console.log('Signup public-message and diagnostic UI assertions:',checks,'; engine',engine.name,'; queued',queued,'; baseline',legacy)
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
