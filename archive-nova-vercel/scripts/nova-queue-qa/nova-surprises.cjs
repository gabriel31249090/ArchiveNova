const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),{mkdirSync}=require('node:fs')
const origin='http://127.0.0.1:3169',db='http://127.0.0.1:3129',disabled=process.env.NOVA_QA_FLAG_OFF==='1'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json');if(req.method==='OPTIONS'){res.end();return}if(req.url.includes('/auth/v1/user')){res.statusCode=401;res.end('{}');return}if(req.url.includes('/platform_stats')){res.end(JSON.stringify({works:23,fandoms:3,users:14,words:45321}));return}if(req.url.includes('/personalized_home')){res.end(JSON.stringify({stats:{works:23,fandoms:3,users:14,words:45321},viewer:{authenticated:false}}));return}if(req.url.includes('/platform_public_settings')){res.end('{}');return}res.end('[]')})
async function pageFor(browser,{width=390,route='/',random=0,motion='no-preference',pref={},last=null,saveData=false}={}){
 const ctx=await browser.newContext({viewport:{width,height:width<500?844:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:motion})
 await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 await ctx.addInitScript(({random,pref,last,saveData})=>{
  Math.random=()=>random
  const timer=window.setTimeout.bind(window)
  window.setTimeout=(fn,ms,...args)=>timer(fn,ms===12000?1000:ms===3200?2500:ms,...args)
  localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',background:'default',effects:'full',frame:'archive',surprises:true,...pref}))
  if(last!==null)localStorage.setItem('archiveNovaSurprise:last:v1',String(last))
  if(saveData)Object.defineProperty(navigator,'connection',{value:Object.assign(new EventTarget(),{saveData:true}),configurable:true})
 },{random,pref,last,saveData})
 const page=await ctx.newPage(),errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>network.push(r.url()))
 await page.goto(origin+route);return {ctx,page,errors,network}
}
;(async()=>{
 await new Promise(ok=>stub.listen(3129,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3169'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  if(disabled){
   for(const route of ['/','/home','/settings/appearance']){const {ctx,page}=await pageFor(browser,{route});eq(await page.locator('.nova-surprise-slot,.nova-surprise-setting').count(),0);await ctx.close()}
   return
  }
  for(const [width,route,random,name] of [[320,'/',.09,'cat'],[390,'/home',.13,'book'],[1366,'/',.02,'comet']]){
   const {ctx,page,errors,network}=await pageFor(browser,{width,route,random});const slot=page.locator('.nova-surprise-slot')
   await slot.scrollIntoViewIfNeeded();const measure=()=>page.locator('h1').evaluate(el=>{let x=0,y=0;for(let e=el;e;e=e.offsetParent){x+=e.offsetLeft;y+=e.offsetTop}return [x,y,el.offsetWidth,el.offsetHeight]});const before=await measure()
   await page.waitForFunction(name=>document.querySelector('.nova-surprise-slot')?.dataset.surprise===name,name,{timeout:12000})
   if(route==='/home'){const box=await slot.boundingBox();const action=await page.locator('.home-v47-actions').boundingBox();eq(box.y>=action.y+action.height,true)}
   eq(await slot.getAttribute('aria-hidden'),'true');eq(await slot.evaluate(el=>getComputedStyle(el).pointerEvents),'none');eq(await slot.locator('svg').count(),1)
   const after=await measure();eq(JSON.stringify(before),JSON.stringify(after));eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(await page.evaluate(()=>Boolean(localStorage.getItem('archiveNovaSurprise:last:v1'))),true)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await page.waitForTimeout(650);await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/'+name+'-'+width+'.png'})}
   await page.waitForFunction(()=>document.querySelector('.nova-surprise-slot')?.dataset.surprise==='none',null,{timeout:9000})
   eq(await slot.locator('svg').count(),0)
   await page.reload();await slot.scrollIntoViewIfNeeded();await page.waitForTimeout(1700);eq(await slot.getAttribute('data-surprise'),'none')
   eq(network.some(u=>u.includes('/surprise')||u.endsWith('.glb')),false);eq(errors.length,0)
   await ctx.close()
  }
  for(const options of [{motion:'reduce'},{pref:{surprises:false}},{pref:{effects:'off'}},{pref:{effects:'reduced'}},{pref:{palette:'contrast'}},{saveData:true},{last:Date.now()},{random:.9}]){
   const {ctx,page,errors}=await pageFor(browser,options);const slot=page.locator('.nova-surprise-slot');await slot.scrollIntoViewIfNeeded();await page.waitForTimeout(1700);eq(await slot.getAttribute('data-surprise'),'none');eq(errors.length,0);await ctx.close()
  }
  const {ctx,page}=await pageFor(browser,{route:'/settings/appearance'})
  const checkbox=page.getByRole('checkbox',{name:/Pequenas surpresas/})
  await checkbox.waitFor();eq(await checkbox.isChecked(),true);await checkbox.uncheck();eq(await page.evaluate(()=>JSON.parse(localStorage.getItem('archiveNovaAppearance:v1')).surprises),false)
  await checkbox.check();eq(await page.evaluate(()=>JSON.parse(localStorage.getItem('archiveNovaAppearance:v1')).surprises),true)
  if(process.env.NOVA_QA_SCREENSHOTS){await checkbox.scrollIntoViewIfNeeded();await page.locator('.nova-surprise-setting').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/settings.png'})}
  for(const route of ['/write','/explore','/library']){await page.goto(origin+route);eq(await page.locator('.nova-surprise-slot').count(),0)}
  await ctx.close()
  const active=await pageFor(browser,{random:.09,width:1366});await active.page.locator('.nova-surprise-slot').scrollIntoViewIfNeeded();await active.page.waitForFunction(()=>document.querySelector('.nova-surprise-slot')?.dataset.surprise==='cat')
  await active.page.emulateMedia({reducedMotion:'reduce'});await active.page.waitForFunction(()=>document.querySelector('.nova-surprise-slot')?.dataset.surprise==='none');eq(await active.page.locator('.nova-surprise-slot svg').count(),0)
  await active.ctx.close()
 }finally{await browser?.close();app.kill();stub.close();console.log('Quiet surprise browser assertions:',checks)}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
