/** Isolated synthetic browser test. Never contacts production/third parties. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..'),origin='http://127.0.0.1:3129',db='http://127.0.0.1:3139',enabled=process.env.NOVA_EXPECT_AD==='on'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer((req,res)=>{
 const path=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end('{}');return}
 if(path==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(path.endsWith('/platform_stats')){res.end('{"works":4,"fandoms":2,"users":3,"words":250}');return}
 if(path.includes('/rpc/')){res.end('{}');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3139,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3129'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const output=process.env.NOVA_QA_SCREENSHOTS;if(output)mkdirSync(output,{recursive:true})
  for(const [width,theme,motion,saveData] of [[320,'light','reduce',false],[390,'dark','no-preference',true],[768,'light','reduce',false],[1366,'dark','no-preference',false]]){
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:motion})
   await ctx.addInitScript(({theme,saveData})=>{
    localStorage.setItem('archiveNovaTheme',theme)
    if(saveData)Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:true,effectiveType:'4g',addEventListener(){},removeEventListener(){}}})
   },{theme,saveData})
   const external=[],adRequests=[],errors=[]
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('/api/ads/')||u.pathname.includes('/get_active_ad'))adRequests.push(u.pathname);if([origin,db].includes(u.origin))return r.continue();external.push(u.origin);return r.abort()})
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message))
   await page.goto(origin);await page.locator('.landing-hero').waitFor()
   const zone=page.locator('.nova-ad-preview-zone'),belt=zone.locator('.nova-ad-preview-belt'),notice=zone.locator('.nova-ad-preview-notice')
   eq(await zone.count(),Number(enabled));eq(await page.locator('.landing-nav-actions a[href*="auth=login"]').count(),1)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(enabled){
    eq(await belt.locator('article').count(),3);eq(await notice.count(),1)
    eq(await belt.getByRole('link',{name:/Comunidade no Root/}).getAttribute('href'),'https://rootapp.gg/ADNQAZLMigqxWBVOItKl-g')
    eq(await belt.getByRole('link',{name:/Abrir Writer/}).getAttribute('href'),'/write')
    eq(await belt.getByRole('link',{name:/Conhecer o guardião/}).getAttribute('href'),'/mascot')
    eq(await zone.getByText(/não está disponível para venda/i).count(),1)
    eq(await zone.getByRole('link',{name:/comprar|reservar|encomendar/i}).count(),0)
    eq(await zone.locator('form,input,video,iframe,model-viewer').count(),0)
    eq(await zone.locator('img[src="/nova-mascot/nova-plush-concept-preview.webp"]').count(),2)
    eq(await zone.locator('img[loading="lazy"]').count(),2)
    eq(await zone.locator('button').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
    eq(await zone.evaluate(el=>getComputedStyle(el).position!=='fixed'),true)
    await belt.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const full=motion==='no-preference'&&!saveData
    await page.waitForFunction(full=>document.querySelector('.nova-ad-preview-strip')?.getAttribute('data-motion')===(full?'full':'off'),full)
    await page.waitForTimeout(500);const before=await belt.evaluate(el=>el.scrollLeft)
    await page.waitForTimeout(700);const after=await belt.evaluate(el=>el.scrollLeft)
    eq(full?after>before:after===before,true)
    if(full){
     await belt.hover();await page.waitForTimeout(150);const h=await belt.evaluate(el=>el.scrollLeft);await page.waitForTimeout(550);eq(await belt.evaluate(el=>el.scrollLeft),h)
     await page.mouse.move(0,0)
     await zone.getByRole('button',{name:'Pausar banners'}).click();await page.mouse.move(0,0)
     const p=await belt.evaluate(el=>el.scrollLeft);await page.waitForTimeout(500);eq(await belt.evaluate(el=>el.scrollLeft),p)
    }else eq(await zone.getByRole('button',{name:'Reproduzir banners'}).isDisabled(),true)
    await zone.getByRole('button',{name:'Próximo banner'}).click();await page.waitForTimeout(600)
    eq(await belt.evaluate(el=>el.scrollLeft>0),true)
    if(output){await zone.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));await page.screenshot({path:`${output}/esteira-${width}-${theme}.png`})}
    await zone.getByRole('button',{name:'Modo: esteira'}).click()
    eq(await belt.getAttribute('class'),'nova-ad-preview-belt slider')
    await zone.getByRole('button',{name:'Mostrar Pelúcia'}).click();await page.waitForTimeout(650)
    eq(await zone.getByRole('button',{name:'Mostrar Pelúcia'}).getAttribute('aria-pressed'),'true')
    const x=await belt.evaluate(el=>el.scrollLeft);eq(x>0,true)
    if(output)await page.screenshot({path:`${output}/banner-plush-${width}-${theme}.png`})
    await notice.getByRole('button',{name:'Dispensar anúncio da pelúcia'}).click();eq(await notice.count(),0)
    await page.reload();await zone.waitFor();await page.waitForTimeout(150);eq(await notice.count(),0)
    eq(await page.evaluate(()=>sessionStorage.getItem('archive-nova:qa-plush-dismissed:v1')),'1')
    await page.goto(origin+'/home');await page.locator('.home-v47').waitFor({state:'attached'});eq(await page.locator('.nova-ad-preview-notice.home').count(),0)
    await page.evaluate(()=>sessionStorage.removeItem('archive-nova:qa-plush-dismissed:v1'));await page.reload()
    await page.locator('.nova-ad-preview-notice.home').waitFor();eq(await page.locator('.nova-ad-preview-notice.home').count(),1)
    if(output){await page.locator('.nova-ad-preview-notice.home').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await page.screenshot({path:`${output}/aviso-home-${width}-${theme}.png`})}
   }
   await page.goto(origin+'/write');eq(await page.locator('.nova-ad-preview-zone,.nova-ad-preview-notice').count(),0)
   await page.goto(origin+'/faq');eq(await page.locator('.nova-ad-preview-zone,.nova-ad-preview-notice').count(),0)
   eq(adRequests.length,0);eq(external.length,0);eq(errors.length,0)
   await ctx.close();console.log(width,theme,'OK')
  }
  console.log('PASS',checks,'ad preview checks',enabled?'ON':'OFF')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
