/* Completely local visual fixture for the conditional registration widget.
 * The provider response and queue are fictional; no Cloudflare challenge or
 * real account is contacted or solved. */
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{mkdirSync}=require('node:fs'),{join,resolve}=require('node:path'),assert=require('node:assert/strict'),axe=require('axe-core')
const root=resolve(__dirname,'../..'),port=3102,base='http://127.0.0.1:'+port,out=process.env.NOVA_QA_SCREENSHOTS,baseline=process.env.NOVA_QA_BASELINE==='1',scriptFailure=process.env.NOVA_QA_SCRIPT_FAILURE==='1',unconfigured=process.env.NOVA_QA_EXPECT_UNCONFIGURED==='1',switchContext=process.env.NOVA_QA_SWITCH_CONTEXT==='1'
const widgetJs=`(()=>{let seq=0;const widgets=new Map();window.__qaWidgetState={renders:[],removals:[],active:0};window.__qaWidgetTrigger=event=>{for(const {opt} of widgets.values()){if(event==='expired')opt['expired-callback']?.();if(event==='error')opt['error-callback']?.();}};window.turnstile={render(el,opt){const id='qa-'+(++seq);const size=opt.size||'normal',node=document.createElement('div');node.className='qa-fictional-widget';node.dataset.size=size;node.dataset.theme=opt.theme||'auto';node.style.cssText='box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:'+(size==='compact'?150:300)+'px;height:'+(size==='compact'?140:65)+'px;border:1px solid #555;border-radius:4px;background:'+(opt.theme==='dark'?'#252529':'#f3f3f3')+';color:'+(opt.theme==='dark'?'#fff':'#222');const b=document.createElement('button');b.type='button';b.textContent='Verificação fictícia QA';b.style.cssText='max-width:100%;min-height:44px;white-space:normal;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:4px';b.onclick=()=>opt.callback('qa-fictional-response');node.append(b);el.append(node);widgets.set(id,{node,opt});window.__qaWidgetState.renders.push({id,size,theme:opt.theme});window.__qaWidgetState.active=widgets.size;return id},remove(id){widgets.get(id)?.node.remove();widgets.delete(id);window.__qaWidgetState.removals.push(id);window.__qaWidgetState.active=widgets.size}}})()`
let checks=0,failures=0,incomplete=0,audits=0
const check=(value,label)=>{checks++;if(!value){failures++;if(!baseline)throw Error(label);console.log('Baseline:',label)}}
const state=p=>p.evaluate(()=>window.__qaWidgetState)
;(async()=>{
 let fixture,browser,app
 try{
  if(out)mkdirSync(out,{recursive:true})
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<40;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const [theme,width,height] of (switchContext?[['dark',390,844]]:scriptFailure||unconfigured?[['light',320,720],['dark',1366,900]]:[['light',320,720],['dark',390,844],['dark',1366,900],['light',1366,900]])){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height},colorScheme:theme==='dark'?'light':'dark',reducedMotion:'reduce',serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx);await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   let scripts=0,polls=0,submits=0,verified=0,pollBodies=[]
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.hostname==='challenges.cloudflare.com'&&u.pathname==='/turnstile/v0/api.js'){scripts++;if(scriptFailure&&scripts===1)return r.abort('failed');return r.fulfill({status:200,contentType:'application/javascript',body:widgetJs})}
    if(u.origin===fixture.origin&&u.pathname==='/api/nova-queue'){
     polls++;const body=r.request().postDataJSON()||{};pollBodies.push(body)
     if(body.resume===true)return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'none'})})
     if(body.challenge==='qa-fictional-response'){verified++;return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:7,etaSeconds:65})})}
     return r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({state:'challenge_required'})})
    }
    if(u.origin===fixture.origin&&u.pathname==='/api/nova-signup'){submits++;return r.fulfill({status:409,contentType:'application/json',body:'{"state":"username_unavailable"}'})}
    if(u.origin===fixture.origin)return r.continue()
    if(u.hostname==='127.0.0.1'&&u.port==='3119')return r.fulfill({status:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},contentType:'application/json',body:'[]'})
    return r.abort()
   })
   const p=await ctx.newPage();await p.goto(fixture.origin+'/explore?auth=register')
   const d=p.locator('dialog.auth-dialog'),submit=d.locator('button[type=submit]'),challenge=d.getByRole('region',{name:'Verificação de segurança'}),fake=d.getByRole('button',{name:'Verificação fictícia QA'})
   await d.waitFor();check(scripts===0&&polls===0,'no challenge before requested')
   await d.locator('input[name=username]').fill('qa_controlled');await d.locator('input[name=email]').fill('qa-challenge@example.invalid');await d.locator('input[name=password]').fill('fictional-password-only');await d.locator('input[name=acceptedTerms]').check();await submit.click()
   if(unconfigured){
    await challenge.getByText('A verificação não foi configurada.',{exact:false}).waitFor()
    check(await submit.isDisabled(),'unconfigured verification does not enable submission')
    check(scripts===0&&polls===1&&submits===0,'no provider contact, no account submission')
    check(await challenge.getByRole('button',{name:'Tentar novamente'}).count()===0,'no pointless retry with no configuration')
    if(out)await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-unconfigured.png')})
    await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});check(await p.locator('main').first().isVisible(),'can leave unconfigured verification and browse');await ctx.close();continue
   }
   if(scriptFailure){
    await challenge.getByText('Não foi possível carregar a verificação.',{exact:false}).waitFor()
    check(scripts===1&&polls===1&&await submit.isDisabled(),'simulated script failure keeps form blocked')
    check(await fake.count()===0,'no fictional widget after failed script')
    if(out)await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-script-failure.png')})
    await challenge.getByRole('button',{name:'Tentar novamente'}).click()
   }
   await fake.waitFor({timeout:12000});check(scripts===(scriptFailure?2:1)&&polls===1,'script fetched only as requested')
   const measured=await d.evaluate(el=>{const widget=el.querySelector('.qa-fictional-widget'),host=widget.parentElement,w=widget.getBoundingClientRect(),h=host.getBoundingClientRect(),dialog=el.getBoundingClientRect();return {widget:widget.dataset.size,theme:widget.dataset.theme,hostWidth:h.width,widgetWidth:w.width,overflow:Math.max(0,w.right-h.right,h.left-w.left),dialogScroll:el.scrollWidth,dialogClient:el.clientWidth,dialogWidth:dialog.width,focus:document.activeElement?.outerHTML.slice(0,130)}})
   check(measured.overflow<=1&&measured.dialogScroll<=measured.dialogClient+1,width+' widget fits '+JSON.stringify(measured))
   check(measured.widget===(measured.hostWidth<300?'compact':'normal'),width+' responsive widget size '+JSON.stringify(measured))
   check(measured.theme===theme,width+' widget matches site theme');if(!baseline)check(await p.evaluate(()=>document.documentElement.dataset.theme)===theme,width+' actual site theme')
   check(await submit.isDisabled(),'submit disabled until fictional verification')
   if(out){await fake.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,engine.name+'-'+width+'-'+theme+'-challenge.png')})}
   if(baseline){console.log('baseline measurement',width,theme,JSON.stringify(measured));await ctx.close();continue}
   check(await challenge.evaluate(el=>el===document.activeElement),width+' challenge region focused')
   if(switchContext){
    await fake.click();await p.waitForFunction(()=>!document.querySelector('dialog button[type=submit]').disabled)
    await d.getByRole('button',{name:'Entrar',exact:true}).click()
    await challenge.waitFor({state:'hidden'});check((await state(p)).active===0,'switching to login removes registration widget')
    check(await d.locator('input[name=password]').getAttribute('autocomplete')==='current-password','normal login form')
    await d.getByRole('button',{name:'Criar conta',exact:true}).click()
    check(await d.locator('input[name=username]').inputValue()==='','fresh registration form after changing access mode')
    check(await challenge.count()===0,'no stale verification before the queue asks again')
    await d.locator('input[name=username]').fill('qa_controlled');await d.locator('input[name=email]').fill('qa-challenge@example.invalid');await d.locator('input[name=password]').fill('fictional-password-only');await d.locator('input[name=acceptedTerms]').check();await submit.click()
    await fake.waitFor();check(await submit.isDisabled(),'fresh verification required by fictional queue')
    check(scripts===1&&pollBodies.filter(b=>b.resume!==true).length===2&&verified===0&&(await state(p)).active===1,'single loaded script, one fresh widget after optional resume check')
   }
   const fields=d.locator('#nova-registration-fields'),edit=d.getByRole('button',{name:'Editar dados do cadastro'})
   check(!await fields.isVisible(),width+' details collapsed by default')
   check(await submit.isVisible(),width+' submit remains visible')
   await edit.click();check(await fields.isVisible(),width+' details can be edited')
   check(await fields.locator('input[name=username]').inputValue()==='qa_controlled',width+' original username retained')
   if(width===320){await fields.locator('input[name=username]').fill('x');await d.getByRole('button',{name:'Ocultar dados do cadastro'}).click();check(await fields.isVisible(),'invalid edited details cannot be collapsed');await fields.locator('input[name=username]').fill('qa_controlled')}
   await d.getByRole('button',{name:'Ocultar dados do cadastro'}).click();check(!await fields.isVisible(),width+' details collapse')
   const whole=await d.boundingBox(),submitBox=await submit.boundingBox()
   check(whole.y>=-1&&whole.y+whole.height<=height+1&&submitBox.y>=0&&submitBox.y+submitBox.height<=height+1,width+' full challenge and submit fit viewport')
   await p.evaluate(axe.source);const a=await p.evaluate(async()=>{const r=await window.axe.run(document.querySelector('dialog.auth-dialog'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return{violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});audits++;incomplete+=a.incomplete;check(a.violations.length===0,width+' axe '+JSON.stringify(a))
   await fake.click();await p.waitForFunction(()=>!document.querySelector('dialog button[type=submit]').disabled);check((await state(p)).active===1,'one active widget after verification')
   if(width===320){
    const before=polls
    // Local simulation of an autofill or form reset while the fields are collapsed.
    await fields.locator('input[name=username]').evaluate(e=>{e.value=''})
    await submit.click();await fields.waitFor({state:'visible'})
    check(polls===before,'native validation reveals invalid hidden field without polling')
    await fields.locator('input[name=username]').fill('qa_controlled')
    await d.getByRole('button',{name:'Ocultar dados do cadastro'}).click();check(!await fields.isVisible(),'corrected details can be collapsed')
   }
   await p.evaluate(()=>window.__qaWidgetTrigger('expired'));await challenge.getByText('A verificação expirou.',{exact:false}).waitFor();check(await submit.isDisabled(),'expiry invalidates fictional UI token')
   await challenge.getByRole('button',{name:'Tentar novamente'}).click();await fake.waitFor();check((await state(p)).active===1,'one widget after manual refresh');check(await submit.isDisabled(),'fresh widget needs new user verification')
   await p.evaluate(()=>window.__qaWidgetTrigger('error'));await challenge.getByText('Não foi possível concluir a verificação.',{exact:false}).waitFor();check(await submit.isDisabled(),'error keeps submit disabled')
   await challenge.getByRole('button',{name:'Tentar novamente'}).click();await fake.waitFor();await fake.click();await p.waitForFunction(()=>!document.querySelector('dialog button[type=submit]').disabled)
   if(width===320){await p.setViewportSize({width:1366,height:900});await p.waitForFunction(()=>document.querySelector('.qa-fictional-widget')?.dataset.size==='normal');check(await submit.isDisabled(),'wider layout refreshes widget verification');check((await state(p)).active===1,'only one responsive widget');await fake.click();await p.waitForFunction(()=>!document.querySelector('dialog button[type=submit]').disabled)}
   await submit.click();const room=d.getByRole('group',{name:'Acompanhamento do cadastro'});await room.getByText('#7',{exact:true}).waitFor();check((await state(p)).active===0,'widget removed during waiting');check(submits===0&&verified===1,'only fictional queue verification; no account submission');check(pollBodies.every(b=>Object.keys(b).every(k=>['challenge','resume'].includes(k))),'no credential fields in queue polls')
   await d.getByRole('button',{name:'Cancelar espera'}).click();await room.waitFor({state:'hidden'});check(await challenge.count()===0,'cancel leaves no widget');check(await d.locator('input[name=username]').inputValue()==='qa_controlled','credentials remain in memory only');check(await p.evaluate(()=>[...Object.values(sessionStorage),...Object.values(localStorage)].every(x=>!String(x).includes('fictional-password-only')&&!String(x).includes('qa-fictional-response')&&!String(x).includes('qa-challenge@example.invalid'))),'no fictional credentials/response in storage')
   await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});check(await p.locator('main').first().isVisible(),'normal navigation after closing');check(scripts===(scriptFailure?2:1),'no repeated script fetch after successful load');await ctx.close()
  }
  console.log('Challenge responsive checks:',checks,engine.name,'baseline',baseline,'failed',failures,'axe views',audits,'incomplete',incomplete,'script failure',scriptFailure,'unconfigured',unconfigured,'context switch',switchContext)
 }finally{await browser?.close();await fixture?.close();app?.kill()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
