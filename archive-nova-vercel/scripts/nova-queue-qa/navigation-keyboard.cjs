/* Local-only keyboard and responsive navigation fixture. No live data or requests. */
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{join,resolve}=require('node:path'),{mkdirSync,readdirSync,readFileSync}=require('node:fs'),assert=require('node:assert/strict')
const axe=require('axe-core')
const root=resolve(__dirname,'../..'),port=3108,db='http://127.0.0.1:3119',out=process.env.NOVA_QA_SCREENSHOTS,baseline=process.env.NOVA_QA_BASELINE==='1'
const all=process.env.NOVA_QA_ALL_ROUTES==='1',normal=process.env.NOVA_QA_NORMAL_MOTION==='1',compact=process.env.NOVA_QA_COMPACT_ONLY==='1'
function listRoutes(){
 const app=join(root,'app')
 function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):e.name==='page.tsx'?[join(dir,e.name)]:[])}
 const {relative,dirname,sep}=require('node:path')
 const admin=readFileSync(join(root,'components/admin/admin-center.tsx'),'utf8').split('const NAV:')[1].split('function fmt')[0]
 const tabs=[...admin.matchAll(/key: '([a-z]+)'/g)].map(x=>x[1])
 return [...new Set(walk(app).map(f=>'/'+relative(app,dirname(f)).split(sep).filter(s=>!s.startsWith('(')&&s!=='.').join('/')).flatMap(r=>r.includes('[[...section]]')?['/admin',...tabs.map(x=>'/admin/'+x)]:[r.replace(/\[(id|draftId)\]/g,'00000000-0000-4000-8000-000000000001').replace(/\[(slug|username|token)\]/g,'qa-fictional-missing')])),'/qa-fictional-missing','/explore?auth=login']
}
const routes=all?listRoutes():['/','/home','/explore','/explore?auth=login','/posts','/feed','/classics','/library','/dashboard','/faq','/settings/appearance','/cover-studio','/write','/trust','/queue','/offline','/qa-fictional-missing']
const response=url=>url.pathname.includes('/auth/v1/user')?{status:401,data:{code:'session_not_found'}}:url.pathname.endsWith('/platform_stats')?{status:200,data:{works:0,users:0,fandoms:0,words:0}}:{status:200,data:[]}
const stub=createServer((req,res)=>{const r=response(new URL(req.url,db));res.writeHead(r.status,{'content-type':'application/json'});res.end(JSON.stringify(r.data))})
let checks=0,axeViews=0,incomplete=0; const verify=(value,label)=>{checks++;if(!value){if(!baseline)throw new Error(label);console.log('Baseline:',label)}}
const active=page=>page.evaluate(()=>{let e=document.activeElement,r=e.getBoundingClientRect();return {tag:e.tagName,text:(e.textContent||'').trim().slice(0,70),cls:String(e.className),ancestor:e.closest('.sidebar,.nova-header-nav')?.className||'',x:r.x,y:r.y,w:r.width,h:r.height,inside:r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}})
async function panelAudit(p,selector,label){
 await p.evaluate(axe.source)
 const a=await p.evaluate(async selector=>{const panel=document.querySelector(selector);const r=await window.axe.run(panel,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.reduce((s,v)=>s+v.nodes.length,0)}},selector)
 axeViews++;incomplete+=a.incomplete
 verify(a.violations.length===0,label+' axe panel '+JSON.stringify(a))
}
;(async()=>{
 let fixture,browser,app
 try{
  if(out)mkdirSync(out,{recursive:true})
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:'+port)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const [theme,width,height] of (normal?[['dark',390,844]]:all?(compact?[['light',320,720]]:[['light',320,720],['dark',1366,900]]):[['light',320,720],['dark',390,844],['dark',1366,900]])){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height},colorScheme:theme,reducedMotion:normal?'no-preference':'reduce',serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx);await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===fixture.origin)return r.continue();if(u.hostname==='127.0.0.1'&&u.port==='3119'){const a=response(u);return r.fulfill({status:r.request().method()==='OPTIONS'?200:a.status,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:JSON.stringify(a.data)})}return r.abort()})
   for(const route of routes){
    const p=await ctx.newPage();await p.goto(fixture.origin+route,{waitUntil:'domcontentloaded'});await p.waitForTimeout(300)
    // A native login dialog owns focus, so do not try to bypass a modal.
    if(route.includes('auth=')||await p.locator('dialog[open]').count()){
     const d=p.locator('dialog[open]');await d.waitFor({state:'visible'});await p.keyboard.press('Tab');verify(await d.evaluate(x=>x.contains(document.activeElement)),width+route+' modal owns focus')
     await p.keyboard.press('Escape');await d.waitFor({state:'hidden'})
     if(!baseline&&width<800&&route==='/explore?auth=login'){
      verify(await p.locator('.sidebar').evaluate(e=>getComputedStyle(e).visibility)==='hidden',width+route+' hidden legacy drawer')
      const trigger=p.getByRole('button',{name:'Abrir menu',exact:true});await trigger.focus();await p.keyboard.press('Enter');await p.waitForTimeout(450)
      verify((await active(p)).ancestor.includes('sidebar'),width+route+' legacy drawer focus')
      await panelAudit(p,'.sidebar.open',width+route)
      if(out)await p.screenshot({path:join(out,engine.name+'-'+width+'-legacy-drawer.png')})
      await p.keyboard.press('Escape');verify((await active(p)).cls.includes('menu-button'),width+route+' legacy focus returned')
      verify(await p.locator('.menu-button').getAttribute('aria-expanded')==='false',width+route+' legacy drawer closed')
     }
     await p.close();continue
    }
    const skip=p.getByRole('link',{name:'Pular para o conteúdo',exact:true})
    verify(await skip.count()===1,width+route+' exactly one skip link')
    if(await skip.count()===1){
     await p.keyboard.press('Tab');await p.waitForTimeout(100);const first=await active(p);verify(first.text==='Pular para o conteúdo',width+route+' first tab is skip: '+JSON.stringify(first))
     if(first.text==='Pular para o conteúdo'){
      verify(first.inside,width+route+' skip visible on focus '+JSON.stringify(first))
      await p.keyboard.press('Enter');await p.waitForTimeout(100);if(!baseline)await p.waitForFunction(()=>['MAIN','H1'].includes(document.activeElement?.tagName||''),{},{timeout:2500});await p.waitForTimeout(250);const focused=await active(p)
      verify(['MAIN','H1'].includes(focused.tag),width+route+' skip focuses content: '+JSON.stringify(focused))
      verify(focused.inside,width+route+' content visible')
      if(!baseline&&route==='/faq'){
       const originalUrl=p.url()
       // Replace a fictional loading heading as a lazy route may do. Verify
       // follow-up focus only until a subsequent user keyboard action.
       await p.evaluate(()=>{const e=document.activeElement,clone=e.cloneNode(true);clone.id='qa-skip-replacement';clone.removeAttribute('tabindex');delete clone.dataset.novaSkipTarget;e.replaceWith(clone)})
       await p.waitForFunction(()=>document.activeElement?.id==='qa-skip-replacement')
       verify(p.url()===originalUrl,width+route+' replacement focus does not alter URL')
       await p.keyboard.press('Tab')
       const before=await p.evaluate(()=>({tag:document.activeElement?.tagName,html:document.activeElement?.outerHTML.slice(0,250)}))
       await p.evaluate(()=>{const e=document.getElementById('qa-skip-replacement'),clone=e.cloneNode(true);clone.id='qa-skip-after-user';e.replaceWith(clone)})
       await p.waitForTimeout(150)
       verify(JSON.stringify(await p.evaluate(()=>({tag:document.activeElement?.tagName,html:document.activeElement?.outerHTML.slice(0,250)})))===JSON.stringify(before),width+route+' later user focus never hijacked')
      }
      if(out&&['/','/faq','/settings/appearance'].includes(route))await p.screenshot({path:join(out,engine.name+'-'+width+'-'+route.replaceAll('/','_')+'-skip.png')})
     }
    }
    if(width<800&&['/home','/explore'].includes(route)){
      // Open menu via keyboard, not a click; closed offscreen controls must never receive Tab.
      await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(300)
      const trigger=p.getByRole('button',{name:'Abrir menu',exact:true}).first()
      await p.keyboard.press('Tab');await p.keyboard.press('Tab')
      let f=await active(p);verify(!f.ancestor.includes('sidebar'),width+route+' no hidden sidebar tab: '+JSON.stringify(f))
      await trigger.focus();await p.keyboard.press('Enter');await p.waitForTimeout(450)
      f=await active(p);if(!f.ancestor.includes('sidebar'))console.log('drawer diagnostic',await p.locator('.sidebar').evaluate(e=>({class:e.className,visibility:getComputedStyle(e).visibility,left:getComputedStyle(e).left,animation:getComputedStyle(e).animationName,focused:document.activeElement?.outerHTML.slice(0,180),first:e.querySelector('a')?.getBoundingClientRect().toJSON()})));verify(f.ancestor.includes('sidebar')&&f.inside,width+route+' focus moves into opened drawer: '+JSON.stringify(f))
      verify(await p.locator('.menu-button').first().getAttribute('aria-expanded')==='true',width+route+' expanded announced')
      if(!baseline){const close=p.getByRole('button',{name:'Fechar navegação',exact:true});verify(await close.isVisible(),width+route+' drawer close visible');verify(await close.evaluate(e=>{const r=e.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===top||e.contains(top)}),width+route+' drawer close not obscured');verify(await p.locator('.sidebar').evaluate(e=>getComputedStyle(e).backgroundColor===getComputedStyle(e).getPropertyValue('--surface').trim()||getComputedStyle(e).backgroundColor.startsWith('rgb(')),width+route+' drawer opaque surface')}
      if(!baseline){
       await panelAudit(p,'.sidebar.open',width+route)
       if(out)await p.screenshot({path:join(out,engine.name+'-'+width+'-'+route.slice(1)+'-drawer-before-tab.png')})
       await p.keyboard.press('Tab');const next=await active(p);verify(next.ancestor.includes('sidebar')&&next.inside,width+route+' next Tab stays inside accessible menu '+JSON.stringify(next))
       await p.keyboard.press('Shift+Tab');verify((await active(p)).ancestor.includes('sidebar'),width+route+' reverse Tab stays in menu')
      }
      if(out){await p.waitForTimeout(200);await p.screenshot({path:join(out,engine.name+'-'+width+'-'+route.slice(1)+'-drawer.png')})}
      await p.keyboard.press('Escape');await p.waitForTimeout(250)
      verify(!(await p.locator('.sidebar').getAttribute('class')).includes('open'),width+route+' Escape closes sidebar')
      verify((await active(p)).cls.includes('menu-button'),width+route+' focus returned to trigger')
      if(normal){
       await p.getByRole('button',{name:'Abrir menu',exact:true}).first().click()
       await p.getByRole('button',{name:'Fechar navegação',exact:true}).click()
       verify(await p.locator('.menu-button').first().getAttribute('aria-expanded')==='false',width+route+' pointer close button')
       verify((await active(p)).cls.includes('menu-button'),width+route+' pointer close returns focus')
      }
    }
    if(width<800&&['/posts','/faq','/classics'].includes(route)){
      const trigger=p.getByRole('button',{name:'Abrir menu',exact:true}).first()
      await trigger.focus();await p.keyboard.press('Enter');await p.waitForTimeout(450)
      const f=await active(p);verify(f.ancestor.includes('nova-header-nav')&&f.inside,width+route+' header menu focuses first entry')
      verify(await trigger.count()===0,width+route+' label changes')
      if(!baseline){
       verify(await p.locator('.nova-header-nav.open a').first().evaluate(e=>{const r=e.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===top||e.contains(top)}),width+route+' dropdown entry not obscured')
       await panelAudit(p,'.nova-header-nav.open',width+route)
       await p.keyboard.press('Tab');const next=await active(p);verify(next.ancestor.includes('nova-header-nav')&&next.inside,width+route+' next Tab enters dropdown '+JSON.stringify(next))
      }
      if(out)await p.screenshot({path:join(out,engine.name+'-'+width+'-'+route.slice(1)+'-header.png'),animations:'disabled'})
      await p.keyboard.press('Escape');await p.waitForTimeout(250)
      verify(await p.getByRole('button',{name:'Abrir menu',exact:true}).count()===1,width+route+' Escape closes header')
      verify((await active(p)).cls.includes('nova-menu-button'),width+route+' focus returned')
      if(normal){
       await p.getByRole('button',{name:'Abrir menu',exact:true}).click()
       await p.getByRole('button',{name:'Fechar menu',exact:true}).click()
       verify(await p.getByRole('button',{name:'Abrir menu',exact:true}).count()===1,width+route+' pointer toggle closes')
      }
    }
    await p.close()
   }await ctx.close()
  }
  console.log('Navigation keyboard checks:',checks,engine.name,'routes',routes.length,'baseline',baseline,'axe views',axeViews,'incomplete',incomplete,'normal motion',normal)
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
