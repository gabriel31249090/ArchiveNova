/** Synthetic local QA for the user-initiated teaser. No production/third parties. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',enabled=process.env.NOVA_EXPECT_AD==='on'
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
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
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
   const external=[],adRequests=[],videoRequests=[],errors=[]
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('/api/ads/')||u.pathname.includes('/get_active_ad'))adRequests.push(u.pathname);if(u.pathname.endsWith('/nova-plush-teaser.mp4'))videoRequests.push(u.pathname);if([origin,db].includes(u.origin))return r.continue();external.push(u.origin);return r.abort()})
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message))
   await page.goto(origin);await page.locator('.landing-hero').waitFor()
   const zone=page.locator('.nova-ad-preview-zone'),belt=zone.locator('.nova-ad-preview-belt'),notice=zone.locator('.nova-ad-preview-notice')
   eq(await zone.count(),Number(enabled));eq(await page.locator('.landing-nav-actions a[href*="auth=login"]').count(),1)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(videoRequests.length,0);eq(await page.locator('.nova-plush-teaser-dialog,.nova-plush-teaser-dialog video').count(),0)
   if(enabled){
    eq(await belt.locator('article').count(),3);eq(await notice.count(),1)
    eq(await zone.getByRole('button',{name:'Ver teaser',exact:false}).count(),2)
    eq(await zone.locator('button').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
    await belt.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const full=motion==='no-preference'&&!saveData
    await page.waitForFunction(full=>document.querySelector('.nova-ad-preview-strip')?.getAttribute('data-motion')===(full?'full':'off'),full)
    await page.waitForTimeout(500);const before=await belt.evaluate(el=>el.scrollLeft)
    await page.waitForTimeout(700);const after=await belt.evaluate(el=>el.scrollLeft)
    eq(full?after>before:after===before,true);eq(videoRequests.length,0)
    await zone.getByRole('button',{name:'Modo: esteira'}).click()
    await zone.getByRole('button',{name:'Mostrar Pelúcia'}).click();await page.waitForTimeout(650)
    const bannerTrigger=belt.getByRole('button',{name:'Ver teaser',exact:false})
    const round=async(trigger,name,keyboard)=>{
     const n=videoRequests.length
     eq(await page.locator('.nova-plush-teaser-dialog').count(),0)
     if(keyboard){await trigger.focus();await trigger.press('Enter')}else await trigger.click()
     const modal=page.getByRole('dialog',{name:'Nova em pelúcia'})
     await modal.waitFor()
     const close=modal.getByRole('button',{name:'Fechar teaser'}),video=modal.locator('video')
     eq(await modal.evaluate(el=>el.matches(':modal')),true)
     eq(await close.evaluate(el=>document.activeElement===el),true)
     eq(await video.evaluate(el=>el.controls&&el.muted&&el.playsInline&&!el.autoplay&&el.paused),true)
     eq(await modal.getByText(/sem áudio, do conceito de pelúcia/).count(),1)
     await page.waitForFunction(()=>{const el=document.querySelector('.nova-plush-teaser-dialog video');return el?.readyState>=1&&el.duration>0})
     eq(await video.evaluate(el=>el.paused),true)
     eq(videoRequests.length>=n,true)
     const box=await modal.boundingBox();eq(Boolean(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=900+1),true)
     // Native media functionality following the user's explicit activation.
     await video.evaluate(el=>el.play())
     await page.waitForFunction(()=>document.querySelector('.nova-plush-teaser-dialog video')?.currentTime>.15)
     eq(await video.evaluate(el=>!el.paused&&el.currentTime>0),true)
     if(output)await page.screenshot({path:`${output}/teaser-${name}-${width}-${theme}.png`})
     if(keyboard)await page.keyboard.press('Escape');else await close.click()
     await modal.waitFor({state:'detached'})
     await page.waitForFunction(()=>document.activeElement?.classList.contains('nova-plush-teaser-trigger'))
     eq(await trigger.evaluate(el=>document.activeElement===el),true)
     eq(await trigger.getAttribute('aria-expanded'),'false')
     eq(await page.locator('.nova-plush-teaser-dialog video').count(),0)
    }
    await round(bannerTrigger,'banner',true)
    eq(videoRequests.length>0,true)
    await round(notice.getByRole('button',{name:'Ver teaser',exact:false}),'lateral',false)
    const requested=videoRequests.length
    await page.goto(origin+'/home');await page.locator('.nova-ad-preview-notice.home').waitFor()
    eq(videoRequests.length,requested);eq(await page.locator('.nova-plush-teaser-dialog video').count(),0)
    await round(page.locator('.nova-ad-preview-notice.home').getByRole('button',{name:'Ver teaser',exact:false}),'home',true)
    eq(await page.evaluate(()=>Object.keys(localStorage).some(k=>/teaser|payment|purchase/i.test(k))),false)
   }
   await page.goto(origin+'/write');eq(await page.locator('.nova-ad-preview-zone,.nova-ad-preview-notice,.nova-plush-teaser-trigger').count(),0)
   await page.goto(origin+'/faq');eq(await page.locator('.nova-ad-preview-zone,.nova-ad-preview-notice,.nova-plush-teaser-trigger').count(),0)
   if(!enabled)eq(videoRequests.length,0)
   eq(adRequests.length,0);eq(external.length,0);eq(errors.length,0)
   await ctx.close();console.log(width,theme,'OK')
  }
  console.log('PASS',checks,'teaser checks',enabled?'ON':'OFF')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
