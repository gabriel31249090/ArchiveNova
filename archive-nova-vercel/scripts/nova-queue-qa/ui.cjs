const engine=require('./browser-engine.cjs')
const {spawn}=require('child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
;(async()=>{
 let browser,fixture
 let checks=0
 function check(x){assert.ok(x);checks++}
 try{
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:3102')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3102)
  browser=await engine.launch()
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({...fixture.context,viewport})
   await engine.isolateMockNetwork(ctx)
   const page=await ctx.newPage()
   await page.route('**/*',r=>new URL(r.request().url()).origin===fixture.origin?r.continue():r.abort())
   await page.route(url=>url.hostname==='example.supabase.co'||(url.hostname==='127.0.0.1'&&url.port===(process.env.NOVA_QA_DB_PORT||'3119')),async route=>route.fulfill({status:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:'[]'}))
   let polls=0,signups=0,resumes=0,paused=false
   await page.route('**/api/nova-queue',async route=>{
    if(route.request().postData()==='{"resume":true}'){resumes++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:23})})}
    polls++
    check(route.request().postData()==='{}')
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:23,etaSeconds:125,paused})})
   })
   await page.route('**/api/nova-signup',async route=>{signups++;await route.fulfill({status:500,body:'{}'})})
   await page.goto(fixture.origin+'/explore?auth=register',{waitUntil:'domcontentloaded'})
   const dialog=page.locator('dialog.auth-dialog')
   await dialog.waitFor({state:'visible',timeout:12000})
   check(await dialog.locator('input[name=acceptedTerms]').isVisible())
   await dialog.locator('input[name=username]').fill('test_user')
   await dialog.locator('input[name=email]').fill('test@example.invalid')
   await dialog.locator('input[name=password]').fill('test-only-password')
   await dialog.locator('button[type=submit]').click()
   check(polls===0)
   await dialog.locator('input[name=acceptedTerms]').check()
   await dialog.locator('button[type=submit]').click()
   await dialog.getByText('Posição na fila de cadastro: 23.',{exact:false}).waitFor()
   check(await dialog.getByText('Estimativa aproximada: 3 min.',{exact:false}).isVisible())
   check(polls===1);check(signups===0)
   check(await dialog.locator('button[type=submit]').isDisabled())
   const box=await dialog.boundingBox()
   check(box.x>=0&&box.x+box.width<=viewport.width+1)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,engine.name+'-nova-queue-'+viewport.width+'.png')})
   check(await page.evaluate(()=>sessionStorage.getItem('nova-queue-resume'))==='1')
   await page.reload()
   await dialog.getByText('Sua posição foi preservada: 23.',{exact:false}).waitFor()
   check(resumes===1);check(polls===1);check(await dialog.locator('input[name=password]').inputValue()==='');check(await dialog.locator('input[name=email]').inputValue()==='');
   check(await page.evaluate(()=>Object.values(sessionStorage).every(x=>!x.includes('test-only-password')&&!x.includes('test@example.invalid'))))
   paused=true
   await dialog.locator('input[name=username]').fill('test_user');await dialog.locator('input[name=email]').fill('test@example.invalid');await dialog.locator('input[name=password]').fill('test-only-password');await dialog.locator('input[name=acceptedTerms]').check();await dialog.locator('button[type=submit]').click();await dialog.getByText('Novos cadastros estão temporariamente pausados.',{exact:false}).waitFor();check(polls===2)
   await dialog.getByRole('button',{name:'Cancelar espera'}).click()
   check(await page.evaluate(()=>sessionStorage.getItem('nova-queue-resume'))===null)
   await dialog.locator('button[type=submit]').waitFor({state:'visible'})
   await page.waitForFunction(()=>!document.querySelector('dialog.auth-dialog button[type=submit]').disabled)
   check(signups===0)
   await ctx.close()
  }
  console.log(engine.name+' UI checks desktop + mobile:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
