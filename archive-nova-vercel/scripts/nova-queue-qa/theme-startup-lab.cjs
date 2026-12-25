// Isolated guest theme startup + request diagnostic, not real browser/profile data.
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync,writeFileSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),engine=require('./browser-engine.cjs')
const root=path.resolve(__dirname,'../..'),db='http://127.0.0.1:3119',port=3108,out=process.env.NOVA_QA_SCREENSHOTS
if(!out)throw Error('Set local output directory')
const stub=createServer((req,res)=>{res.setHeader('content-type','application/json');if(req.url?.includes('/auth/v1/user')){res.statusCode=401;res.end('{}')}else res.end('[]')})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const routes=['/cover-studio','/settings/appearance','/explore','/explore?auth=login','/explore?auth=register','/admin/users']
async function main(){
 let browser,app,fixture;const rows=[]
 try{
  mkdirSync(out,{recursive:true});await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'qa-public-only'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port)).ok)break}catch{}await sleep(250)}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const width of [390,1366])for(const route of routes){
   // Fresh context for each route, unlike the reusable inventory.
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:900},colorScheme:'dark',reducedMotion:'reduce',serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx)
   await ctx.addInitScript(()=>{
    localStorage.setItem('archiveNovaTheme','dark');localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',background:'default',effects:'reduced',frame:'archive'}))
    window.__themeTrace=[]
    let last=''
    const capture=source=>{
     if(!document.documentElement||!document.body)return
     const root=getComputedStyle(document.documentElement),body=getComputedStyle(document.body),heading=document.querySelector('main h1'),h2=document.querySelector('.nova-cover-workspace h2,.nova-appearance-preview h2'),li=document.querySelector('.nova-cover-measures li'),select=document.querySelector('.nova-cover-workspace select,.filters-panel-v4 select'),admin=document.querySelector('.admin-shell')
     const state={t:performance.now(),source,theme:document.documentElement.dataset.theme??null,rootText:root.getPropertyValue('--text').trim(),rootBg:root.getPropertyValue('--bg').trim(),bodyColor:body.color,bodyBg:body.backgroundColor,heading:heading?getComputedStyle(heading).color:null,h2:h2?getComputedStyle(h2).color:null,li:li?getComputedStyle(li).color:null,selectColor:select?getComputedStyle(select).color:null,selectBg:select?getComputedStyle(select).backgroundColor:null,adminBg:admin?getComputedStyle(admin).backgroundColor:null,adminFg:admin?getComputedStyle(admin).color:null}
     const key=JSON.stringify({...state,t:0,source:''});if(key!==last){last=key;window.__themeTrace.push(state)}
    }
    const loop=()=>{capture('raf');if(performance.now()<3500)requestAnimationFrame(loop)}
    requestAnimationFrame(loop);document.addEventListener('DOMContentLoaded',()=>capture('DOMContentLoaded'))
    try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.name==='first-contentful-paint')window.__themeTrace.push({source:'FCP',t:e.startTime})}).observe({type:'paint',buffered:true})}catch{}
   })
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===fixture.origin)return r.continue();if(u.hostname==='127.0.0.1'&&u.port==='3119')return r.fulfill({status:u.pathname.endsWith('/auth/v1/user')?401:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},contentType:'application/json',body:u.pathname.endsWith('/auth/v1/user')?'{}':'[]'});return r.abort()})
   const p=await ctx.newPage(),fail=[],errors=[],redirects=[]
   p.on('requestfailed',r=>fail.push({url:r.url().split('?')[0],error:r.failure()?.errorText??'',isNavigation:r.isNavigationRequest()}))
   p.on('pageerror',e=>errors.push(e.message.slice(0,240)))
   p.on('response',r=>{if(r.status()>=300&&r.status()<400)redirects.push({path:new URL(r.url()).pathname,status:r.status(),location:r.headers()['location']??null})})
   await p.goto(fixture.origin+route,{waitUntil:'domcontentloaded'});await p.waitForTimeout(2000)
   const trace=await p.evaluate(()=>window.__themeTrace)
   const file=engine.name+'-'+width+'-'+route.slice(1).replaceAll('/','--').replace(/[^a-zA-Z0-9-]/g,'-')+'.png'
   await p.screenshot({path:path.join(out,file),animations:'disabled'})
   rows.push({route,width,trace,fail,errors,redirects,file});console.log(JSON.stringify({route,width,first:trace.find(x=>x.source!=='FCP'),last:trace.filter(x=>x.source!=='FCP').at(-1),errors:errors.length,failed:fail.length}))
   await ctx.close()
  }
  if(process.env.NOVA_QA_EXPECT_FIRST_THEME==='1')for(const row of rows){
   const states=row.trace.filter(x=>x.source!=='FCP'),first=states[0],paint=row.trace.find(x=>x.source==='FCP')
   assert.equal(first.theme,'dark',row.route+' initial appearance')
   if(paint)assert(first.t<=paint.t||states.some(x=>x.theme==='dark'&&x.t<=paint.t),row.route+' first paint before theme')
   assert(states.every(x=>x.theme==='dark'),row.route+' theme changed after startup')
   assert(states.every(x=>!x.rootText||x.rootText==='#f4eef0'),row.route+' stale palette')
   assert.equal(row.fail.length,0,row.route+' failed requests')
   assert.equal(row.errors.length,0,row.route+' page errors')
   if(row.route==='/admin/users'){const last=states.at(-1);assert.equal(last.adminBg,'rgb(19, 17, 20)','admin shell still light');assert.equal(last.adminFg,'rgb(244, 238, 240)','admin shell text mismatch');assert.equal(last.heading,'rgb(244, 238, 240)','admin gate heading mismatch')}
  }
  writeFileSync(path.join(out,'theme-startup.json'),JSON.stringify({engine:engine.name,scope:'fresh guest contexts, mock localhost, dark, no external network',rows},null,2))
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
