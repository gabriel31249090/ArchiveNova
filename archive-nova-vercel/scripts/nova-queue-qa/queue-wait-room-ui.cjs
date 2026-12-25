/** Visual/keyboard signup waiting room, local fake responses only. */
const engine=require('./browser-engine.cjs'),{auditModal}=require('./modal-accessibility.cjs'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),path=require('node:path'),root=path.resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102';let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
;(async()=>{
 let browser,fixture
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3102);browser=await engine.launch()
  for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:width===320?680:844},reducedMotion:'reduce',serviceWorkers:'block',colorScheme:theme});await engine.isolateMockNetwork(ctx);await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   const page=await ctx.newPage();await page.clock.install();let calls=0,submits=0,mode='waiting',release;const bodies=[]
   await page.route('**/*',r=>new URL(r.request().url()).origin===fixture.origin?r.continue():r.abort())
   await page.route(url=>url.hostname==='example.supabase.co'||(url.hostname==='127.0.0.1'&&url.port==='3119'),r=>r.fulfill({status:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:'[]'}))
   await page.route('**/api/nova-queue',r=>{calls++;bodies.push(r.request().postData());return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(mode==='admit'?{state:'admitted'}:mode==='paused'?{state:'waiting',position:23,paused:true}:mode==='updated'?{state:'waiting',position:18,etaSeconds:55}:{state:'waiting',position:23,etaSeconds:125})})})
   await page.route('**/api/nova-signup',async r=>{submits++;const x=JSON.parse(r.request().postData());eq(x.email,'qa-wait-room@example.invalid');eq(x.password,'fictional-test-only');await new Promise(ok=>{release=ok});await r.fulfill({status:409,contentType:'application/json',body:JSON.stringify({state:'username_unavailable'})})})
   await page.goto(fixture.origin+'/explore?auth=register');const dialog=page.locator('dialog.auth-dialog'),fields=dialog.locator('.nova-queue-registration-fields'),card=dialog.getByRole('group',{name:'Acompanhamento do cadastro'}),submit=dialog.locator('button[type=submit]'),cancel=dialog.getByRole('button',{name:'Cancelar espera'})
   await dialog.waitFor();await dialog.locator('input[name=username]').fill('qa_wait_room');await dialog.locator('input[name=email]').fill('qa-wait-room@example.invalid');await dialog.locator('input[name=password]').fill('fictional-test-only');await dialog.locator('input[name=acceptedTerms]').check();await submit.press('Enter')
   await card.getByText('Posição na fila de cadastro: 23.',{exact:false}).waitFor();eq(await card.getAttribute('data-phase'),'waiting');eq(await fields.isVisible(),false);eq(await card.getByRole('status').getAttribute('aria-live'),'polite');eq(await card.getByText('#23',{exact:true}).isVisible(),true);eq(await card.getByText('Estimativa aproximada: 3 min.',{exact:false}).isVisible(),true);eq(await submit.isDisabled(),true);eq(calls,1);eq(submits,0)
   await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Cancelar espera');eq(await cancel.evaluate(el=>el===document.activeElement),true);eq(await page.evaluate(()=>Object.values(sessionStorage).every(x=>!x.includes('qa-wait-room@example.invalid')&&!x.includes('fictional-test-only'))),true)
   const box=await dialog.boundingBox(),cancelBox=await cancel.boundingBox();eq(box.x>=0&&box.x+box.width<=width+1,true);eq(cancelBox.y>=0&&cancelBox.y+cancelBox.height<=page.viewportSize().height+1,true);eq(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
   eq(await auditModal(page,dialog,'queue-waiting-'+theme),0)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+`/queue-room-${engine.name}-${width}-${theme}.png`})
   mode='paused';await page.clock.fastForward(15000);await card.getByText('Novos cadastros estão temporariamente pausados.',{exact:false}).waitFor();eq(await card.getAttribute('data-phase'),'paused');eq(await card.getByText('#23',{exact:true}).isVisible(),true);eq(calls,2);eq(submits,0)
   mode='updated';await page.clock.fastForward(21000);await card.getByText('Posição na fila de cadastro: 18.',{exact:false}).waitFor();eq(await card.getByText('#18',{exact:true}).isVisible(),true);eq(await card.getByText('menos de um minuto',{exact:false}).isVisible(),true);eq(calls,3)
   await cancel.press('Enter');await card.waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement?.getAttribute('name')==='username');eq(await fields.isVisible(),true);eq(await dialog.locator('input[name=username]').inputValue(),'qa_wait_room');eq(await submit.isEnabled(),true);eq(await page.evaluate(()=>sessionStorage.getItem('nova-queue-resume')),null);eq(submits,0)
   mode='admit';await submit.press('Enter');await card.getByText('Criando a sua conta…',{exact:true}).waitFor();eq(await card.getAttribute('data-phase'),'creating');eq(await fields.isVisible(),false);eq(await cancel.count(),0);eq(await dialog.getByRole('button',{name:'Fechar',exact:true}).isDisabled(),true);await page.keyboard.press('Escape');eq(await dialog.isVisible(),true);for(let i=0;i<50&&!release;i++)await page.waitForTimeout(20);assert(release);eq(submits,1);eq(bodies.every(x=>x==='{}'),true);release();await card.waitFor({state:'hidden'});await dialog.getByText('Esse nome de usuário já está em uso.',{exact:true}).waitFor();eq(await fields.isVisible(),true);eq(await submit.isEnabled(),true);eq(submits,1)
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});eq(await page.locator('main').first().isVisible(),true);await ctx.close()
  }
  console.log('Queue waiting-room visual/keyboard assertions:',checks,engine.name)
 }finally{await browser?.close();await fixture?.close();app.kill()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
