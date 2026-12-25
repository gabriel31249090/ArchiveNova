// Local synthetic slow-device media lab. No remote requests, audio or personal data.
const {chromium}=require('playwright'),{spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict'),{mkdirSync,mkdtempSync,rmSync,writeFileSync,statSync}=require('node:fs'),{tmpdir}=require('node:os'),path=require('node:path'),{createServer}=require('node:http')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',out=process.env.NOVA_QA_SCREENSHOTS
if(!out)throw Error('Specify local output folder')
const fixture=mkdtempSync(path.join(tmpdir(),'nova-media-perf-')),video=path.join(fixture,'silent-fixture.webm')
execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc2=size=1280x720:rate=24','-t','8','-an','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-b:v','1000k',video])
const mediaBytes=statSync(video).size
assert(mediaBytes<8*1024*1024)
const stub=createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Content-Type','application/json');if(req.url?.includes('/auth/v1/user')){res.statusCode=401;return res.end('{}')}res.end(req.url?.includes('platform_stats')?'{"works":0,"users":0,"words":0}':'[]')})
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),rows=[],uploadReads=[]
async function main(){
 let browser,app
 try{
  mkdirSync(out,{recursive:true});await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'no-preference'})
   let external=0,uploads=0
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||u.origin===db||u.protocol==='blob:'){if(r.request().method()==='POST'&&u.origin===origin&&u.pathname.includes('upload'))uploads++;return r.continue()}external++;return r.abort()})
   // Upload through the actual local settings UI, never seed an arbitrary storage record.
   const p=await ctx.newPage();await p.goto(origin+'/settings/appearance');const panel=p.locator('.nova-wallpaper-settings');await panel.waitFor();await p.evaluate(()=>{const original=Blob.prototype.arrayBuffer;window.__novaUploadReads=[];Blob.prototype.arrayBuffer=function(){window.__novaUploadReads.push({size:this.size,type:this.type});return original.call(this)}});await panel.getByLabel('Escolher imagem ou vídeo').setInputFiles(video)
   await panel.getByRole('status').filter({hasText:'Nenhum arquivo foi enviado'}).waitFor({timeout:18000})
   await p.locator('.nova-local-wallpaper').waitFor();uploadReads.push({width,reads:await p.evaluate(()=>window.__novaUploadReads)})
   const cdp=await ctx.newCDPSession(p)
   await cdp.send('Performance.enable')
   // Deterministic emulation, explicitly not a physical low-end phone.
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
   await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,downloadThroughput:200000,uploadThroughput:75000,connectionType:'cellular3g'})
   await p.addInitScript(()=>{
    const o=window.__novaMedia={fcp:null,lcp:null,longTasks:[],heading:null,poster:null,video:null,playing:null,visibility:null,events:[]}
    try{Object.defineProperty(navigator.connection,'saveData',{configurable:true,get:()=>localStorage.getItem('nova-media-lab-mode')==='poster'});Object.defineProperty(navigator.connection,'effectiveType',{configurable:true,value:'3g'})}catch{}
    for(const [type,cb] of [['paint',es=>{for(const e of es)if(e.name==='first-contentful-paint')o.fcp=e.startTime}],['largest-contentful-paint',es=>{o.lcp=es.at(-1)?.startTime??o.lcp}],['longtask',es=>{o.longTasks.push(...es.map(e=>e.duration))}]])try{new PerformanceObserver(l=>cb(l.getEntries())).observe({type,buffered:true})}catch{}
    const check=()=>{
      const now=performance.now(),h=document.querySelector('main h1'),poster=document.querySelector('.nova-local-wallpaper img'),video=document.querySelector('.nova-local-wallpaper video')
      if(o.heading===null&&h?.textContent?.trim())o.heading=now
      if(o.poster===null&&poster?.complete&&poster.naturalWidth)o.poster=now
      if(o.video===null&&video)o.video=now
      if(o.visibility===null&&video&&getComputedStyle(video).visibility==='visible')o.visibility=now
    }
    new MutationObserver(check).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class','src']})
    document.addEventListener('load',check,true)
    document.addEventListener('playing',e=>{if(e.target.matches?.('.nova-local-wallpaper video')&&o.playing===null)o.playing=performance.now()},true)
    addEventListener('load',check,{once:true})
   })
   for(let round=0;round<2;round++)for(const mode of (round?['video','poster','none']:['none','poster','video'])){
    await p.evaluate(mode=>{localStorage.setItem('nova-media-lab-mode',mode);localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',background:mode==='none'?'default':'custom',effects:'full',frame:'archive',surprises:false}))},mode)
    const response=await p.goto(origin+'/explore',{waitUntil:'domcontentloaded',timeout:45000});assert(response?.ok())
    await p.locator('main h1').waitFor({timeout:20000})
    if(mode==='video')await p.waitForFunction(()=>window.__novaMedia?.playing!==null&&document.querySelector('.nova-local-wallpaper video')?.currentTime>.15,{},{timeout:20000})
    else if(mode==='poster')await p.locator('.nova-local-wallpaper img').waitFor({timeout:20000})
    await p.waitForTimeout(1100)
    const m=await p.evaluate(()=>({ ...window.__novaMedia,actualVideo:!!document.querySelector('.nova-local-wallpaper video'),actualPoster:!!document.querySelector('.nova-local-wallpaper img'),transfer:performance.getEntriesByType('resource').reduce((sum,r)=>sum+r.transferSize,0),resources:performance.getEntriesByType('resource').length}))
    if(mode==='none'){assert(!m.actualVideo&&!m.actualPoster)}else if(mode==='poster'){assert(m.actualPoster&&!m.actualVideo)}else{assert(m.actualVideo&&m.actualPoster);assert(m.playing>0);assert(m.heading!==null&&m.playing>=m.heading)}
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
    rows.push({width,round,mode,...m,taskDuration:metrics.TaskDuration,jsHeapUsedSize:metrics.JSHeapUsedSize})
    console.log(JSON.stringify({width,round,mode,fcp:m.fcp,lcp:m.lcp,poster:m.poster,video:m.video,playing:m.playing,longTasks:m.longTasks.length,transfer:m.transfer}))
   }
   assert.equal(external,0);assert.equal(uploads,0)
   await ctx.close()
  }
  if(process.env.NOVA_QA_HEADER_ONLY==='1')for(const u of uploadReads){assert(u.reads.some(r=>r.size===12),'header read not observed');assert(!u.reads.some(r=>r.size===mediaBytes),'full video ArrayBuffer read observed')}
  writeFileSync(path.join(out,'wallpaper-media-perf.json'),JSON.stringify({scope:'local synthetic Chromium CPU 4x, CDP 1.6 Mbps/120ms, cache disabled, 720p silent local video',mediaBytes,uploadReads,rows},null,2))
 }finally{await browser?.close();app?.kill();stub.close();rmSync(fixture,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
