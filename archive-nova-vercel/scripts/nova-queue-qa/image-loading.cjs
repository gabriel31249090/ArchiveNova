const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',db='https://example.supabase.co',media='https://images.example.invalid'
const observe=process.argv.includes('--observe'),mosaic=process.argv.includes('--mosaic')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')
const posts=Array.from({length:30},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),author_id:'00000000-0000-4000-8000-000000000099',author_username:'qa',author_display_name:'QA',body:'QA foto '+(i+1),image_urls:[media+'/'+i+'.png'],visibility:'PUBLIC',created_at:new Date().toISOString()}))
if(mosaic)for(let i=0;i<3;i++)posts[i].image_urls=Array.from({length:i+2},(_,j)=>media+'/mosaic-'+i+'-'+j+'.png')
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
let checks=0;function eq(a,b){if(!observe){assert.equal(a,b);checks++}}
;(async()=>{let browser
 try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'})
  let requested=[]
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin===origin)return r.continue()
   if(u.origin===media){requested.push({path:u.pathname,referrer:r.request().headers().referer||''});return r.fulfill({status:200,contentType:'image/png',body:png})}
   if(u.origin===db)return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(u.pathname.endsWith('/community_post_feed')?posts:[])})
   return r.abort()
  })
  const page=await ctx.newPage();await page.goto(origin+'/posts')
  const images=page.locator('.post-image-grid img');await images.last().waitFor()
  await page.waitForTimeout(800)
  const initial=requested.length;eq(await images.count(),mosaic?36:30);eq(initial>0,true);eq(initial<(mosaic?36:30),true)
  const first=images.first(),last=images.last()
  eq(await first.getAttribute('loading'),'lazy');eq(await first.getAttribute('decoding'),'async');eq(await first.getAttribute('referrerpolicy'),'no-referrer')
  eq(await last.evaluate(el=>el.complete&&el.naturalWidth>0),false)
  const rect=await first.boundingBox();eq(rect.height>=120,true)
  await first.evaluate(el=>el.scrollIntoView());await first.evaluate(el=>el.decode());eq(await first.evaluate(el=>el.naturalWidth>0),true)
  await last.evaluate(el=>el.scrollIntoView());await last.evaluate(el=>el.decode());eq(await last.evaluate(el=>el.naturalWidth>0),true)
  eq(requested.every(r=>r.referrer===''),true)
  const anchor=last.locator('..');eq(await anchor.getAttribute('href'),posts[29].image_urls[0])
  if(mosaic){for(let n=2;n<=4;n++){const grid=page.locator('.post-image-grid.count-'+n);eq(await grid.locator('img').count(),n);const sizes=await grid.locator('img').evaluateAll(els=>els.map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})));eq(sizes.every(s=>s.w>90&&s.h>90),true);eq(await grid.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)}}
  if(process.env.NOVA_IMAGE_QA_SHOTS){await page.locator('.post-image-grid').first().screenshot({path:process.env.NOVA_IMAGE_QA_SHOTS+'/feed-'+width+(mosaic?'-mosaic':'')+'.png'})}
  console.log(JSON.stringify({width,initial,afterScroll:requested.length,checks,mode:observe?'baseline':'verification'}))
  await ctx.close()
 }
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
