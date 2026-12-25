const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
;(async()=>{
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3102)
  browser=await engine.launch()
  for(const width of [390,1280]){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx)
   const page=await ctx.newPage()
   await page.clock.install()
   let polls=0,signups=0,mode='retry'
   await page.route('**/*',r=>[fixture.origin,'https://example.supabase.co'].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await page.route(url=>url.hostname==='example.supabase.co'||(url.hostname==='127.0.0.1'&&url.port===(process.env.NOVA_QA_DB_PORT||'3119')),r=>r.fulfill({status:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:'[]'}))
   await page.route('**/api/nova-queue',async r=>{
    eq(r.request().postData(),'{}')
    polls++
    if(polls===1||mode==='cancel')return r.fulfill({status:429,headers:{'retry-after':'60'},contentType:'application/json',body:JSON.stringify({state:'rate_limited',retryAfter:60})})
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:9,etaSeconds:20})})
   })
   await page.route('**/api/nova-signup',r=>{signups++;return r.fulfill({status:500,body:'{}'})})
   await page.goto(fixture.origin+'/explore?auth=register')
   const dialog=page.locator('dialog.auth-dialog')
   const fill=async()=>{
    await dialog.locator('input[name=username]').fill('qa_retry_user');await dialog.locator('input[name=email]').fill('qa-retry@example.invalid');await dialog.locator('input[name=password]').fill('synthetic-test-password');await dialog.locator('input[name=acceptedTerms]').check();await dialog.locator('button[type=submit]').click()
   }
   await dialog.waitFor();await fill()
   await dialog.getByText('Muitos cadastros neste momento. Tentaremos novamente automaticamente.').waitFor()
   eq(polls,1);eq(signups,0)
   // Timer advancement is browser-only; production retry delay is not modified.
   await page.clock.fastForward(59000);eq(polls,1)
   await page.clock.fastForward(4000)
   await dialog.getByText('Posição na fila de cadastro: 9.',{exact:false}).waitFor();eq(polls,2);eq(signups,0)
   eq(await page.evaluate(()=>Object.values(sessionStorage).every(x=>!x.includes('qa-retry@example.invalid')&&!x.includes('synthetic-test-password'))),true)
   await dialog.getByRole('button',{name:'Cancelar espera'}).click()
   await page.waitForFunction(()=>!document.querySelector('dialog.auth-dialog button[type=submit]').disabled)
   mode='cancel';await fill()
   await dialog.getByText('Muitos cadastros neste momento. Tentaremos novamente automaticamente.').waitFor();eq(polls,3)
   await dialog.getByRole('button',{name:'Cancelar espera'}).click()
   await page.clock.fastForward(65000);eq(polls,3);eq(signups,0)
   eq(await page.evaluate(()=>sessionStorage.getItem('nova-queue-resume')),null)
   await ctx.close()
  }
  console.log(engine.name+' queue shared-network retry browser assertions:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
