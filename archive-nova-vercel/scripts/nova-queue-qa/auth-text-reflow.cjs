// Text-only stress simulation, not device or native browser zoom certification.
// Uses normal anonymous account dialogs with every non-local request blocked.
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{mkdirSync,writeFileSync}=require('node:fs'),{resolve,join}=require('node:path'),axe=require('axe-core')
const root=resolve(__dirname,'../..'),base='http://127.0.0.1:3104',out=process.env.NOVA_QA_RESULTS||'/tmp/nova-auth-text-'+engine.name,baseline=process.env.NOVA_QA_BASELINE==='1'
let checks=0,failures=0,rows=[]
const check=(ok,label)=>{checks++;if(!ok){failures++;console.log('Failure:',label);if(!baseline)throw Error(label)}}
async function amplify(dialog,mode){
 // Snapshot computed values before modifying any parent, so no compounding.
 // A stylesheet survives React hydration replacing nodes; inline fixtures may not.
 const result=await dialog.evaluate((d,mode)=>{
  const heading=d.querySelector('h2'),originalHeading=parseFloat(getComputedStyle(heading).fontSize)
  const els=[...d.querySelectorAll('*')].filter(el=>el instanceof HTMLElement&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden')
  const rules=[]
  for(const e of els){
   const parts=[];for(let n=e;n!==d;n=n.parentElement)parts.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n)+1})`)
   const selector='dialog.auth-dialog > '+parts.join(' > '),c=getComputedStyle(e)
   if(mode==='double'){const size=parseFloat(c.fontSize),line=c.lineHeight==='normal'?null:parseFloat(c.lineHeight);rules.push(`${selector}{font-size:${size*2}px!important;${line===null?'':`line-height:${line*2}px!important;`}}`)}
   else rules.push(`${selector}{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important;${e.tagName==='P'?'margin-bottom:2em!important;':''}}`)
  }
  return {originalHeading,override:mode==='double'?originalHeading*2:null,css:rules.join('\n')}
 },mode)
 await dialog.page().addStyleTag({content:result.css})
 return {originalHeading:result.originalHeading,override:result.override}
}
async function metrics(dialog){return dialog.evaluate(d=>{
 const rect=d.getBoundingClientRect(),clip=[]
 for(const e of d.querySelectorAll('*')){
  if(!(e instanceof HTMLElement)||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')continue
  const style=getComputedStyle(e),box=e.getBoundingClientRect()
  for(const n of e.childNodes){if(n.nodeType!==Node.TEXT_NODE||!n.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(n);for(const r of range.getClientRects())if(r.width>0&&(r.left<rect.left-1||r.right>rect.right+1||(['hidden','clip'].includes(style.overflowY)&&r.bottom>box.bottom+1)))clip.push({tag:e.tagName,cls:e.className,text:n.textContent.trim().slice(0,60),left:Math.round(r.left),right:Math.round(r.right),bottom:Math.round(r.bottom)})}
 }
 return {width:innerWidth,dialogWidth:rect.width,dialogLeft:rect.left,dialogRight:rect.right,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,clientHeight:d.clientHeight,scrollHeight:d.scrollHeight,doc:document.documentElement.scrollWidth,clip}
})}
async function main(){let app,browser,tls
 try{
  mkdirSync(out,{recursive:true});app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3104'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_LEGAL_DRAFT_PREVIEW:'true',NOVA_LEGAL_CONTACT_EMAIL:'qa@example.invalid'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  tls=await engine.fixture(3104);browser=await engine.launch()
  for(const theme of ['light','dark'])for(const [width,height] of [[320,640],[390,844],[768,1024],[1366,768]])for(const auth of (process.env.NOVA_QA_REQUIRE_TERMS==='1'?['register']:['login','register']))for(const mode of ['double','spacing']){
   const ctx=await browser.newContext({...tls.context,viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});await engine.isolateMockNetwork(ctx);await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme)
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===tls.origin)return r.continue();if(u.hostname==='127.0.0.1'&&u.port==='3119')return r.fulfill({status:200,headers:{'access-control-allow-origin':tls.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:'[]'});return r.abort()})
   const p=await ctx.newPage(),d=p.locator('dialog.auth-dialog'),prefix=`${auth}-${mode}-${theme}-${width}`
   try{
    await p.goto(tls.origin+'/explore?auth='+auth);await d.waitFor({state:'visible'});await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500)
    if(process.env.NOVA_QA_REQUIRE_TERMS==='1'){check(await d.getByRole('checkbox',{name:/Li a política/}).count()===1,prefix+' consent present');check(await d.getByRole('link',{name:'Termos de uso e política de privacidade',exact:true}).count()===1,prefix+' legal link present')}
    const before=await metrics(d),applied=await amplify(d,mode),beforeSize=applied.originalHeading;await d.evaluate(e=>e.scrollTop=0);if(mode==='double')await p.waitForFunction(size=>parseFloat(getComputedStyle(document.querySelector('dialog.auth-dialog h2')).fontSize)>=size*1.8,beforeSize);await p.waitForTimeout(300)
    const after=await metrics(d),afterSize=await d.locator('h2').evaluate(e=>parseFloat(getComputedStyle(e).fontSize));await p.screenshot({path:join(out,prefix+'-top.png')})
    check(mode!=='double'||(Math.abs(applied.override-beforeSize*2)<.5&&afterSize>=beforeSize*1.8),prefix+' scaling actually applied '+JSON.stringify({beforeSize,afterSize,applied}))
    check(after.dialogLeft>=0&&after.dialogRight<=width+1,prefix+' dialog bounds')
    check(after.scrollWidth<=after.clientWidth+1,prefix+' horizontal overflow '+JSON.stringify(after))
    check(after.clip.length===0,prefix+' clipped text '+JSON.stringify(after.clip))
    const controls=d.locator('button:not([disabled]), input:not([disabled]), a[href]'),focus=[]
    for(let i=0;i<await controls.count();i++){
     const el=controls.nth(i);if(!await el.isVisible())continue;await el.focus();await p.waitForTimeout(80)
     const state=await el.evaluate(e=>{const r=e.getBoundingClientRect(),d=e.closest('dialog'),dr=d.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);return{tag:e.tagName,name:e.getAttribute('aria-label')||e.getAttribute('name')||e.textContent.trim(),focus:e===document.activeElement,visible:x>=dr.left&&x<=dr.right&&y>=dr.top&&y<=dr.bottom&&y>=0&&y<=innerHeight&&!!hit&&e.contains(hit)}});focus.push(state);check(state.focus&&state.visible,prefix+' control unreachable '+JSON.stringify(state))
    }
    await d.locator('button[type=submit]').focus();await p.waitForTimeout(100);await p.screenshot({path:join(out,prefix+'-submit.png')})
    let audit=null;if(!baseline){await p.evaluate(axe.source);audit=await d.evaluate(async e=>{const a=await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return{violations:a.violations.map(v=>v.id),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});check(!audit.violations.length,prefix+' axe '+audit.violations.join(','))}
    await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});check(!await d.isVisible(),prefix+' Escape')
    rows.push({theme,width,height,auth,mode,before,after,beforeSize,afterSize,applied,focus,audit})
   }finally{await ctx.close()}
  }
 }finally{writeFileSync(join(out,'results.json'),JSON.stringify({engine:engine.name,scope:'local text-only style override; no actual browser zoom or physical device',checks,failures,rows},null,2));await browser?.close();await tls?.close();app?.kill();console.log(engine.name,'checks',checks,'failures',failures,'rows',rows.length)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
