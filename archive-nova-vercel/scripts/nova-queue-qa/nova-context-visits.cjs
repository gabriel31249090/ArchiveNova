/** Local synthetic QA for actual logo, feed-ad and reader surfaces. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const {auditAccessibilityState}=require('./accessibility-state.cjs')
const origin='http://127.0.0.1:3157',dbPort=Number(process.env.NOVA_TEST_FIXTURE_PORT||3119),db='http://127.0.0.1:'+dbPort
const workId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',chapterId='cccccccc-cccc-4ccc-accc-cccccccccccc'
const work={id:workId,creator_id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',title:'A biblioteca das luas',summary:'Uma história completamente fictícia de teste.',visibility:'PUBLIC',status:'COMPLETE',rating:'GENERAL',published_at:'2026-01-01',author_username:'autorqa',author_display_name:'Autor QA',fandoms:[],tags:[],chapter_count:1,word_count:1000,allow_comments:false}
const payload={work,chapters:[{id:chapterId,work_id:workId,chapter_number:1,title:'O jardim silencioso',content:Array.from({length:28},(_,i)=>'<p>Ficção de teste '+(i+1)+'. Havia estrelas sobre as páginas antigas e um silêncio cheio de histórias.</p>').join(''),status:'PUBLISHED',word_count:1000}]}
const feed=Array.from({length:6},(_,i)=>({work:{...work,id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:['O jardim de papel','Cartas à lua','A estrela perdida','Um arquivo secreto','Noites na biblioteca','Diário de viagem'][i]},reason:'História fictícia em destaque no QA'}))
let adMode='real',checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/get_work_detail')){res.end(JSON.stringify(payload));return}
 if(p.endsWith('/discovery_feed')){res.end(JSON.stringify(feed));return}
 if(p.endsWith('/get_active_ad')){res.end(JSON.stringify(adMode==='none'?null:{id:'dddddddd-dddd-4ddd-addd-dddddddddddd',advertiser_name:'Editora fictícia QA',title:'Um novo universo de leitura',body:'Campanha fictícia para verificar o cartão patrocinado.',target_url:'https://example.invalid/campanha',placement:'FEED',status:'ACTIVE'}));return}
 if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:6,fandoms:3,users:14,words:6000}));return}
 if(p.endsWith('/personalized_home')){res.end(JSON.stringify({stats:{works:6,fandoms:3,users:14,words:6000},recent:feed,viewer:{authenticated:false}}));return}
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags')){res.end('{}');return}
 res.end('[]')
})
async function open(browser,{route='/',width=1366,random=.22,pref={},motion='no-preference',last=null,saveData=false,readerOptIn=false,theme='light'}={}){
 const ctx=await browser.newContext({viewport:{width,height:width<500?850:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:motion})
 await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 const metrics=[]
 await ctx.route('**/api/ads/*/event',r=>{metrics.push(r.request().postDataJSON());return r.fulfill({status:204,body:''})})
 await ctx.route('**/hit',r=>r.fulfill({status:204,body:''}))
 await ctx.addInitScript(({random,pref,last,saveData,readerOptIn,theme})=>{
  Math.random=()=>random
  const timer=window.setTimeout.bind(window)
  window.setTimeout=(fn,ms,...args)=>timer(fn,ms===12000?1200:ms,...args)
  if(localStorage.getItem('archiveNovaAppearance:v1')===null)localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',background:'default',effects:'full',frame:'archive',surprises:true,...pref}))
  localStorage.setItem('archiveNovaTheme',theme)
  if(last!==null)localStorage.setItem('archiveNovaSurprise:last:v1',String(last))
  if(readerOptIn&&localStorage.getItem('archiveNovaReaderMascot:v1')===null)localStorage.setItem('archiveNovaReaderMascot:v1','true')
  if(saveData)Object.defineProperty(navigator,'connection',{value:Object.assign(new EventTarget(),{saveData:true}),configurable:true})
 },{random,pref,last,saveData,readerOptIn,theme})
 const page=await ctx.newPage(),requests=[],errors=[]
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message))
 await page.goto(origin+route)
 return{ctx,page,requests,errors,metrics}
}
const relevant=requests=>requests.filter(url=>/\/nova-mascot\/visit-(?:sit-perch|walk)\.webp$/.test(url))
const slot=(page,kind)=>page.locator('.nova-context-'+kind)
async function waitActive(page,kind){
 try{await page.waitForFunction(kind=>document.querySelector('.nova-context-'+kind)?.dataset.ready==='true',kind,{timeout:8000})}
 catch(error){
  console.error('Context slot not active:',kind,await page.locator('.nova-context-visitor').evaluateAll(els=>els.map(el=>({kind:el.dataset.contextVisit,state:el.dataset.active,ready:el.dataset.ready,bounds:el.getBoundingClientRect().toJSON(),parent:el.parentElement?.getBoundingClientRect().toJSON()}))),await page.evaluate(()=>localStorage.getItem('archiveNovaSurprise:last:v1')))
  throw error
 }
}
async function scrollTo(locator){
 await locator.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
}
async function imageReady(locator){
 return locator.evaluate(img=>img.complete?img.naturalWidth:new Promise(resolve=>{img.addEventListener('load',()=>resolve(img.naturalWidth),{once:true});img.addEventListener('error',()=>resolve(0),{once:true})}))
}
async function verifySlot(page,kind){
 const el=slot(page,kind)
 eq(await el.getAttribute('aria-hidden'),'true')
 eq(await el.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
 eq(await imageReady(el.locator('img')),224)
 eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
}
async function measure(locator){return locator.evaluate(el=>[el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight])}
async function verifyLogo(page,requests,screenshots,route,name){
 const brand=page.locator(route==='/'?'header .landing-brand':route==='/home'?'.sidebar .brand-link':'.nova-header-brand').first()
 await brand.waitFor()
 const el=brand.locator('.nova-context-logo'),letter=brand.locator('.nova-brand-letter')
 await el.waitFor()
 const before=await measure(brand)
 eq(relevant(requests).length,0)
 const bounds=await el.boundingBox(),letterBounds=await letter.boundingBox()
 eq(bounds.y+bounds.height<=letterBounds.y+8.5,true)
 eq(bounds.y>=0&&bounds.height>=40,true)
 eq(await brand.evaluate(b=>b.getBoundingClientRect().bottom<=b.closest("header,.sidebar").getBoundingClientRect().bottom),true)
 eq(await brand.locator('strong').textContent(),'Archive Nova')
 await waitActive(page,'logo')
 await verifySlot(page,'logo')
 eq(await el.locator('img').getAttribute('src'),'/nova-mascot/visit-sit-perch.webp')
 eq(await measure(brand),before)
 eq(relevant(requests).length,1)
 if(screenshots){
  // Actual visible header/card screenshot at its native capture resolution.
  await page.screenshot({path:screenshots+'/logo-'+name+'.png'})
  // Letter/actor close-up from the same screenshot-worthy rendered node.
  const b=await brand.boundingBox(),v=await el.boundingBox()
  const x=Math.max(0,Math.floor(Math.min(b.x,v.x)-8)),y=Math.max(0,Math.floor(Math.min(b.y,v.y)-6))
  await page.screenshot({path:screenshots+'/logo-detail-'+name+'.png',clip:{x,y,width:Math.ceil(b.x+b.width-x+7),height:Math.ceil(b.y+b.height-y+5)}})
 }
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.waitForFunction(()=>document.querySelector('.nova-context-logo')?.dataset.active==='false')
 eq(await el.locator('img').count(),0)
}
;(async()=>{
 await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3157'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const shots=process.env.NOVA_QA_SCREENSHOTS
  if(shots)mkdirSync(shots,{recursive:true})
  if(process.env.NOVA_QA_FLAG_OFF==='1'){
   for(const route of ['/','/home','/feed','/works/'+workId]){
    const {ctx,page,requests}=await open(browser,{route,readerOptIn:true})
    if(route.startsWith('/works/')){await page.getByRole('heading',{name:'O jardim silencioso'}).waitFor();await page.getByRole('button',{name:'Preferências de leitura',exact:true}).click()}
    eq(await page.locator('.nova-context-visitor,.nova-brand-letter,.nova-reader-visit-toggle').count(),0)
    eq(relevant(requests).length,0);await ctx.close()
   }
   return
  }
  for(const [route,width,name] of [['/',1366,'landing-desktop'],['/',390,'landing-mobile'],['/',320,'landing-mobile-320'],['/faq',1366,'header'],['/faq',768,'header-tablet'],['/home',1366,'workspace']]){
   const {ctx,page,requests,errors}=await open(browser,{route,width,random:.22})
   await verifyLogo(page,requests,shots,route,name)
   eq(errors.length,0);await ctx.close()
  }
  if(process.env.NOVA_QA_LOGO_ONLY==='1')return
  // Real feed ad only, unchanged disclosure and click target. No simulated
  // sponsor is inserted into production; the ad response here is a fixture.
  for(const width of [320,390,1366]){
   adMode='real'
   const {ctx,page,requests,metrics,errors}=await open(browser,{route:'/feed',width,random:.30,theme:width===390?'dark':'light'})
   const card=page.locator('.sponsored-card'),el=slot(page,'sponsor')
   await card.waitFor()
   const before=await measure(card)
   eq(await card.locator('.sponsored-label>span').first().textContent(),'Patrocinado')
   eq(await card.locator('.sponsored-label>small').textContent(),'Publicidade')
   eq(await card.locator(':scope>a').getAttribute('href'),'https://example.invalid/campanha')
   eq(relevant(requests).length,0)
   await scrollTo(el)
   await waitActive(page,'sponsor')
   await verifySlot(page,'sponsor')
   eq(await el.locator('img').getAttribute('src'),'/nova-mascot/visit-sit-perch.webp')
   eq((await el.boundingBox()).height>=50,true)
   eq(await measure(card),before)
   eq(await el.evaluate(el=>{
    const a=el.getBoundingClientRect(),overlap=b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top
    return [...el.parentElement.children].filter(e=>e!==el).every(e=>!overlap(e.getBoundingClientRect()))&&!overlap(el.closest('.sponsored-card').querySelector(':scope>a').getBoundingClientRect())
   }),true)
   eq(metrics.filter(x=>x.event==='CLICK').length,0)
   eq(metrics.filter(x=>x.event==='IMPRESSION').length<=1,true)
   if(shots)await page.screenshot({path:shots+'/ad-'+width+'.png'})
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
   await page.waitForFunction(()=>document.querySelector('.nova-context-sponsor')?.dataset.active==='false')
   eq(await el.locator('img').count(),0);eq(errors.length,0)
   await ctx.close()
  }
  adMode='none'
  {
   const {ctx,page,requests}=await open(browser,{route:'/feed',width:1366,random:.30})
   await page.locator('.discovery-item').last().waitFor()
   await page.waitForTimeout(1600)
   eq(await page.locator('.sponsored-card,.nova-context-sponsor').count(),0);eq(relevant(requests).length,0)
   await ctx.close()
  }
  for(const width of [320,390,1366]){
   const {ctx,page,requests,errors}=await open(browser,{route:'/works/'+workId,width,random:.22,theme:width===390?'dark':'light'})
   const paper=page.locator('.public-chapter-paper'),menu=page.getByRole('button',{name:'Preferências de leitura',exact:true})
   await paper.waitFor();eq(await slot(page,'reader').count(),0);eq(await slot(page,'logo').count(),0);eq(await paper.evaluate(el=>el.classList.contains('nova-reader-visit-reserved')),false)
   await menu.click()
   const consent=page.getByRole('checkbox',{name:/Visitas do mascote na margem/})
   await consent.waitFor();eq(await consent.isChecked(),false)
   await consent.check();eq(await page.evaluate(()=>localStorage.getItem('archiveNovaReaderMascot:v1')),'true')
   eq(await slot(page,'reader').count(),0) // settings open
   await menu.click()
   const el=slot(page,'reader')
   await el.waitFor()
   await scrollTo(el)
   const header=paper.locator(':scope>header'),before=await measure(header),bodyBefore=await measure(paper.locator('.public-reader-rich'))
   await waitActive(page,'reader')
   await verifySlot(page,'reader')
   eq(await el.locator('img').getAttribute('src'),'/nova-mascot/visit-walk.webp')
   eq(await measure(header),before);eq(await measure(paper.locator('.public-reader-rich')),bodyBefore)
   const margin=await el.boundingBox(),text=await header.boundingBox()
   eq(margin.y+margin.height<=text.y,true)
   eq(margin.height>=50,true);eq(await paper.evaluate(el=>el.classList.contains('nova-reader-visit-reserved')),true)
   const image=el.locator('img'),a=await image.boundingBox()
   await page.waitForTimeout(280)
   const b=await image.boundingBox()
   eq(b.x>a.x,true)
   eq(b.x>=margin.x&&b.x+b.width<=margin.x+margin.width+1,true);eq(b.height>=50,true)
   if(shots)await page.screenshot({path:shots+'/reader-walk-'+width+'.png'})
   await menu.click()
   eq(await slot(page,'reader').count(),0)
   await page.getByRole('checkbox',{name:'Modo foco',exact:true}).check()
   await menu.click();eq(await slot(page,'reader').count(),0)
   await menu.click();eq(await consent.isChecked(),true)
   await page.getByRole('checkbox',{name:'Modo foco',exact:true}).uncheck()
   await auditAccessibilityState(page,'reader-mascot-preference-'+width)
   if(shots){await scrollTo(consent);await page.screenshot({path:shots+'/reader-opt-in-'+width+'.png'})}
   await page.reload();await paper.waitFor();await menu.click()
   eq(await consent.isChecked(),true)
   await consent.uncheck();eq(await page.evaluate(()=>localStorage.getItem('archiveNovaReaderMascot:v1')),'false')
   await menu.click();eq(await slot(page,'reader').count(),0);eq(errors.length,0)
   await ctx.close()
  }
  // Reader visits are offscreen/visibility/motion/data/cooldown gated even
  // if this browser's reader-specific switch is enabled.
  for(const opt of [{motion:'reduce'},{pref:{surprises:false}},{pref:{effects:'off'}},{pref:{palette:'contrast'}},{saveData:true},{last:Date.now()}]){
   const {ctx,page,requests}=await open(browser,{route:'/works/'+workId,width:390,random:.22,readerOptIn:true,...opt})
   const el=slot(page,'reader');await el.waitFor({state:'attached'})
   await scrollTo(el);await page.waitForTimeout(1600)
   eq(relevant(requests).length,0);eq(await el.getAttribute('data-active'),'false')
   await ctx.close()
  }
  {
   const {ctx,page,requests}=await open(browser,{route:'/works/'+workId,width:390,random:.22,readerOptIn:true})
   const el=slot(page,'reader');await el.waitFor()
   await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));await page.waitForTimeout(1600)
   eq(await el.evaluate(el=>el.getBoundingClientRect().bottom<0),true)
   eq(relevant(requests).length,0)
   await scrollTo(el);await waitActive(page,'reader')
   await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))})
   await page.waitForFunction(()=>document.querySelector('.nova-context-reader')?.dataset.active==='false')
   eq(await el.locator('img').count(),0)
   await ctx.close()
  }
  {
   const {ctx,page,requests}=await open(browser,{route:'/write',random:.22})
   await page.waitForTimeout(1600)
   eq(await page.locator('.nova-context-visitor').count(),0);eq(relevant(requests).length,0);await ctx.close()
  }
 }finally{await browser?.close();app.kill();stub.close();console.log('Context visitor browser assertions:',checks)}
})().catch(error=>{console.error(error.stack);process.exitCode=1})
