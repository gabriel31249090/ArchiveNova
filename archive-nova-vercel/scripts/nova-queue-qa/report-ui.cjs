const {auditModal}=require('./modal-accessibility.cjs')
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3104',db='http://127.0.0.1:3119',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',chapter='cccccccc-cccc-4ccc-accc-cccccccccccc',author='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const work={id,creator_id:author,title:'QA story',summary:'QA story summary',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa_author',author_display_name:'QA Author',fandoms:[],tags:[],series:[]}
const payload={work,chapters:[{id:chapter,work_id:id,chapter_number:1,title:'QA chapter',content:'<p>Fictional QA text</p>',status:'PUBLISHED',word_count:3}]}
let mode='rate',checks=0,requests=[]
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/get_work_detail'){res.end(JSON.stringify(payload));return}
 if(path==='/rest/v1/rpc/submit_report'){
  let raw='';for await (const chunk of req)raw+=chunk
  requests.push(JSON.parse(raw));await new Promise(r=>setTimeout(r,300))
  if(mode==='rate'){res.statusCode=400;res.end(JSON.stringify({message:'RATE_LIMITED',code:'P0001'}));return}
  res.end(JSON.stringify('eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'));return
 }
 if(path==='/rest/v1/comments'){res.end(JSON.stringify([{id:'ffffffff-ffff-4fff-afff-ffffffffffff',chapter_id:chapter,user_id:author,parent_id:null,body:'Fictional QA comment',status:'VISIBLE',created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',profile:{username:'qa_author',display_name:'QA Author'}}]));return}
 if(path==='/rest/v1/profiles'){res.end(JSON.stringify({username:'qa',display_name:'QA',role:'USER'}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3104'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3104);browser=await engine.launch()
  if(process.env.NOVA_QA_MODAL_FOCUS==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
   for(const [width,theme] of baseline?[[390,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
    mode='rate';requests=[];const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')},theme)
    await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'))
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage();await p.goto(fixture.origin+'/works/'+id)
    const trigger=p.locator('.public-work-hero').getByRole('button',{name:'Denunciar',exact:true}),dialog=p.getByRole('dialog',{name:'Denunciar QA story'}),close=dialog.getByRole('button',{name:'Fechar denúncia'}),send=dialog.getByRole('button',{name:'Enviar denúncia'})
    const inside=()=>dialog.evaluate(el=>el.contains(document.activeElement))
    const open=async()=>{await trigger.focus();await trigger.press('Enter');await dialog.waitFor()}
    await open();if(baseline){console.log({width,initialFocusInside:await inside()});await p.keyboard.press('Tab');console.log({width,afterTabInside:await inside()});await p.keyboard.press('Escape');console.log({width,escapeClosed:await dialog.count()===0});await ctx.close();continue}
    eq(await inside(),true);eq(await dialog.evaluate(el=>el.getAttribute('aria-modal')),'true');eq(await trigger.evaluate(el=>!!el.closest('[inert]')),true)
    await close.focus();await p.keyboard.press('Shift+Tab');eq(await send.evaluate(el=>document.activeElement===el),true);await p.keyboard.press('Tab');eq(await close.evaluate(el=>document.activeElement===el),true)
    await p.keyboard.press('Tab');eq(await dialog.getByLabel('Motivo').evaluate(el=>document.activeElement===el),true);await p.keyboard.press('Tab');eq(await dialog.getByLabel('Detalhes').evaluate(el=>document.activeElement===el),true)
    await p.keyboard.insertText('Rascunho fictício cancelado');await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await p.waitForFunction(el=>document.activeElement===el,await trigger.elementHandle());eq(requests.length,0);eq(await trigger.evaluate(el=>!!el.closest('[inert]')),false)
    await open();eq(await dialog.getByLabel('Detalhes').inputValue(),'');await dialog.getByLabel('Detalhes').fill('Relato fictício');await send.click();const sending=dialog.getByRole('button',{name:'Enviando…'});await sending.waitFor();eq(await sending.isDisabled(),true);await p.keyboard.press('Escape');eq(await dialog.isVisible(),true);await dialog.getByRole('alert').waitFor();eq(requests.length,1);eq(await dialog.getByLabel('Detalhes').inputValue(),'Relato fictício')
    await p.waitForTimeout(180);eq(await dialog.evaluate(el=>{const h=el.querySelector('h2'),r=h.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true)
    eq(await auditModal(p,dialog,'report-error-'+theme),0)
    if(process.env.QA_REPORT_SCREENSHOTS)await p.screenshot({path:process.env.QA_REPORT_SCREENSHOTS+`/report-modal-${engine.name}-${width}-${theme}.png`})
    mode='success';await send.click();await dialog.waitFor({state:'hidden'});await p.waitForFunction(el=>document.activeElement===el,await trigger.elementHandle());eq(requests.length,2);eq(await trigger.evaluate(el=>!!el.closest('[inert]')),false);await ctx.close()
   }
   console.log('Report modal focus assertions:',checks,'baseline',baseline);return
  }
  for(const width of [390,1280]){
   mode='rate';requests=[]
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block'})
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'))
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
   const page=await ctx.newPage();await page.goto(fixture.origin+'/works/'+id)
   const report=page.locator('.public-work-hero').getByRole('button',{name:'Denunciar',exact:true}), dialog=page.getByRole('dialog',{name:'Denunciar QA story'})
   await report.click();await dialog.waitFor()
   await dialog.getByLabel('Motivo').selectOption('SPAM');await dialog.getByLabel('Detalhes').fill('QA canceled draft')
   await dialog.getByRole('button',{name:'Cancelar'}).click();await dialog.waitFor({state:'hidden'});eq(requests.length,0)
   await report.click();await dialog.waitFor();eq(await dialog.getByLabel('Motivo').inputValue(),'HARASSMENT');eq(await dialog.getByLabel('Detalhes').inputValue(),'')
   await dialog.getByLabel('Motivo').selectOption('PLAGIARISM');await dialog.getByLabel('Detalhes').fill(' Fictional report ')
   await dialog.getByRole('button',{name:'Enviar denúncia'}).click()
   eq(await dialog.getByRole('button',{name:'Enviando…'}).isDisabled(),true)
   await dialog.getByRole('alert').waitFor();eq(await dialog.getByRole('alert').innerText(),'Limite de denúncias atingido. Tente novamente mais tarde.')
   eq(await dialog.getByLabel('Detalhes').inputValue(),' Fictional report ');eq(await dialog.locator('#nova-report-guidance').innerText(),'Identifique a obra original e descreva a possível cópia. Não reproduza textos integrais.');eq(await dialog.locator('#nova-report-privacy').isVisible(),true)
   eq(requests,[{target_work:id,target_comment:null,report_reason:'PLAGIARISM',report_details:'Fictional report'}])
   eq(await dialog.getByText('Relate apenas o necessário.',{exact:false}).isVisible(),true)
   if(process.env.QA_REPORT_SCREENSHOTS)await page.screenshot({path:process.env.QA_REPORT_SCREENSHOTS+'/report-'+width+'.png'})
   mode='success';await dialog.getByRole('button',{name:'Enviar denúncia'}).click();await dialog.waitFor({state:'hidden'})
   eq(requests.length,2);eq(requests[0],requests[1])
   await report.click();await dialog.waitFor();eq(await dialog.getByLabel('Detalhes').inputValue(),'');eq(await dialog.getByRole('alert').count(),0)
   await ctx.close()
  }
  for(const [width,theme] of [[320,'dark'],[1366,'light']]){
   mode='success';requests=[];const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
   const p=await ctx.newPage();await p.goto(fixture.origin+'/works/'+id);const trigger=p.locator('.public-comment-item').getByRole('button',{name:'Report',exact:true});await trigger.click();const modal=p.getByRole('dialog',{name:'Report comment by @qa_author'});await modal.waitFor()
   eq(await modal.locator('.nova-report-kind').innerText(),'Comment');eq(await modal.locator('.nova-report-optional').innerText(),'Optional');await modal.getByLabel('Reason').selectOption('SPAM');eq(await modal.locator('#nova-report-guidance').innerText(),'Identify the unwanted or repetitive activity and its location.');eq(await modal.getByLabel('Details').inputValue(),'')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);eq(await modal.evaluate(el=>el.getBoundingClientRect().height<=innerHeight),true);if(process.env.QA_REPORT_SCREENSHOTS)await p.screenshot({path:process.env.QA_REPORT_SCREENSHOTS+'/report-comment-en-'+width+'-'+theme+'.png'})
   await modal.getByRole('button',{name:'Cancel'}).click();eq(await modal.count(),0);eq(requests.length,0);await trigger.click();await modal.waitFor();await modal.getByLabel('Reason').selectOption('SPAM');await modal.getByLabel('Details').fill('Synthetic comment report');await modal.getByRole('button',{name:'Submit report',exact:true}).click();await modal.waitFor({state:'hidden'});eq(requests.length,1);eq(requests[0],{target_work:null,target_comment:'ffffffff-ffff-4fff-afff-ffffffffffff',report_reason:'SPAM',report_details:'Synthetic comment report'});await ctx.close()
  }
  console.log('Report UI assertions:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
