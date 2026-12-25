const engine=require('./browser-engine.cjs')
const {spawn}=require('child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3104'
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3104'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_LEGAL_DRAFT_PREVIEW:'true',NOVA_LEGAL_CONTACT_EMAIL:'qa@example.invalid'},stdio:'ignore'})
let checks=0;const check=(x,label)=>{assert.ok(x,label);checks++}
;(async()=>{
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3104)
  browser=await engine.launch()
  for(const theme of ['light','dark'])for(const viewport of [{width:320,height:640},{width:768,height:1024},{width:1366,height:768}]){
   const ctx=await browser.newContext({...fixture.context,viewport,colorScheme:theme,reducedMotion:'reduce'})
   await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme)
   // All network calls in the test are local or explicitly mocked/blocked.
   await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===fixture.origin)return route.continue()
    if(url.hostname==='example.supabase.co'||(url.hostname==='127.0.0.1'&&url.port===(process.env.NOVA_QA_DB_PORT||'3119')))return route.fulfill({status:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:'[]'})
    return route.abort()
   })
   let polls=0
   await ctx.route('**/api/nova-queue',route=>{polls++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:7})})})
   await engine.isolateMockNetwork(ctx)
   const page=await ctx.newPage()
   page.on('requestfailed',r=>{if(r.url().startsWith(fixture.origin))console.error('Local request failed',r.url(),r.failure())})
   page.on('pageerror',e=>console.error('Page error',e.message))
   await page.goto(fixture.origin+'/explore?auth=register',{waitUntil:'domcontentloaded'})
   const dialog=page.locator('dialog.auth-dialog')
   await dialog.waitFor({state:'visible'})
   await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme)
   check(await page.getByRole('dialog',{name:'Criar conta'}).count()===1,'accessible dialog name')
   check(await dialog.getByRole('button',{name:'Criar conta',pressed:true}).count()===1,'active auth tab')
   const box=await dialog.boundingBox()
   check(box.x>=0&&box.x+box.width<=viewport.width+1,'modal horizontal fit')
   check(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'dialog no horizontal scroll')
   const ratio=await dialog.locator('button[type=submit]').evaluate(button=>{
    const style=getComputedStyle(button),canvas=document.createElement('canvas');canvas.width=canvas.height=1
    const g=canvas.getContext('2d')
    const rgb=color=>{g.clearRect(0,0,1,1);g.fillStyle=color;g.fillRect(0,0,1,1);return [...g.getImageData(0,0,1,1).data].slice(0,3)}
    const light=color=>rgb(color).map(v=>{const x=v/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    const a=light(style.color),b=light(style.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
   })
   check(ratio>=4.5,'submit contrast ratio '+ratio.toFixed(2))

   for(const name of ['Nome de usuário','E-mail','Senha']){
    const input=dialog.getByLabel(name,{exact:true})
    check(await input.count()===1,'field name: '+name)
    await input.focus()
    await page.waitForTimeout(250)
    const focused=await input.evaluate(x=>{const c=getComputedStyle(x),probe=document.createElement('span');probe.style.color='var(--accent)';probe.hidden=true;x.parentElement.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return {outline:c.outlineStyle,width:c.outlineWidth,shadow:c.boxShadow,border:c.borderColor,outlineColor:c.outlineColor,accent,focus:x.matches(':focus'),focusVisible:x.matches(':focus-visible'),active:document.activeElement===x,activeTag:document.activeElement?.tagName,activeName:document.activeElement?.getAttribute('name')}})
    const outline=focused.outline!=='none'&&parseFloat(focused.width)>=2
    // A coincident, opaque 2px spread shadow is a second visible focus paint, not a waiver.
    const shadow=focused.shadow!=='none'&&/0px 0px 0px 2px/.test(focused.shadow)&&focused.border===focused.accent&&focused.shadow.includes(focused.accent)
    check(focused.focus&&focused.active&&(outline||shadow),'keyboard focus ring '+name+' '+JSON.stringify(focused))
   }
   const fixtureMode=process.env.NEXT_PUBLIC_NOVA_LEGAL_VERSION==='qa-registration-v1'
   const consent=dialog.getByRole('checkbox',{name:fixtureMode?/documento fictício de teste/:/Li a política de privacidade/})
   if(fixtureMode)check(await dialog.getByText('Ambiente de teste:',{exact:false}).isVisible(),'clear QA-only warning')
   check(await consent.count()===1,'named checkbox')
   check(await dialog.getByRole('link',{name:'Termos de uso e política de privacidade',exact:true}).count()===1,'separate legal link')
   await consent.focus();await page.keyboard.press('Space')
   check(await consent.isChecked(),'checkbox keyboard activation')
   await dialog.getByLabel('Nome de usuário',{exact:true}).fill(fixtureMode?'nova_qa_member':'qa_member')
   await dialog.getByLabel('E-mail',{exact:true}).fill('qa@example.invalid')
   await dialog.getByLabel('Senha',{exact:true}).fill('qa-only-password')
   await dialog.locator('button[type=submit]').click()
   try{await dialog.getByRole('status').filter({hasText:'Posição na fila'}).waitFor({timeout:8000})}catch(e){
    console.error('queue UI did not advance; polls',polls,'dialog',await dialog.innerText())
    if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'failed-'+engine.name+'.png')})
    throw e
   }
   check(polls===1,'one queue poll on submit')
   check(await dialog.getByRole('status').filter({hasText:'Posição na fila'}).getAttribute('aria-live')==='polite','announced queue state')
   const cancel=dialog.getByRole('button',{name:'Cancelar espera'})
   await cancel.focus();await page.keyboard.press('Enter')
   await page.waitForFunction(()=>!document.querySelector('dialog.auth-dialog button[type=submit]').disabled)
   check(await dialog.locator('button[type=submit]').isEnabled(),'keyboard cancels waiting')
   await dialog.evaluate(d=>d.scrollTop=0)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,engine.name+'-signup-'+theme+'-'+viewport.width+'.png')})
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'})
   check(!(await dialog.isVisible()),'escape closes modal')
   await ctx.close()
  }
  console.log('Signup accessibility and viewport checks:',checks,'; '+engine.name+'; no screen-reader certification')
 }finally{await browser?.close();await fixture?.close();app.kill()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
