/** Local A/B measurement of the exact approved vs losslessly compacted GLB.
 * No hosted network, accounts, media upload, or real user data. Restores the
 * compacted asset even if a test fails. Run only in an isolated QA checkout.
 */
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{readFileSync,writeFileSync}=require('node:fs'),{createHash}=require('node:crypto'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',asset=path.join(root,'public/nova-mascot/mascot.glb'),assetUrl=origin+'/nova-mascot/mascot.glb'
const output=process.env.NOVA_PERF_RESULT,original=process.env.NOVA_MASCOT_ORIGINAL_GLB
if(!output||!original)throw Error('Set NOVA_PERF_RESULT and NOVA_MASCOT_ORIGINAL_GLB (the exact previously approved GLB)')
const bytes={original:readFileSync(original),compact:readFileSync(asset)}
const sha=x=>createHash('sha256').update(x).digest('hex')
assert.equal(sha(bytes.original),'989108fef2d7b7716e3088c0b776f28aef6f27d98e7099ace932ecbff52d24ab')
assert.equal(sha(bytes.compact),'84f9f4a63108ac2db010de6e9699e29c21100910517aeddf5f525a104a4c9085')
const repeats=Number(process.env.NOVA_PERF_REPEATS||3);assert([2,3].includes(repeats))
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{for await(const _ of req){};res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');res.setHeader('content-type','application/json');if(req.method==='OPTIONS')return res.end('{}');if(req.url.includes('/auth/v1/user')){res.statusCode=401;return res.end('{}')}res.end('[]')})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function main(){let app,browser;const rows=[]
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  for(const width of [1366,390])for(let repeat=0;repeat<repeats;repeat++)for(const variant of repeat%2===0?['original','compact']:['compact','original']){
   writeFileSync(asset,bytes[variant]);eq(sha(readFileSync(asset)),sha(bytes[variant]))
   browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
   const browserCdp=await browser.newBrowserCDPSession(),ctx=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'no-preference'}),p=await ctx.newPage(),cdp=await ctx.newCDPSession(p)
   try{
    await cdp.send('Performance.enable');await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
    await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
    let blocked=0;cdp.on('Fetch.requestPaused',async e=>{try{const u=new URL(e.request.url),allowed=[origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol);if(!allowed)blocked++;await cdp.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId:e.requestId}:{requestId:e.requestId,errorReason:'BlockedByClient'})}catch{}})
    if(width===390){await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular4g'})}
    const requests=[],errors=[];p.on('request',r=>{if(r.url()===assetUrl)requests.push(r.url())});p.on('pageerror',e=>errors.push(e.message))
    async function memory(){await cdp.send('HeapProfiler.collectGarbage');const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])),dom=await cdp.send('Memory.getDOMCounters'),{processInfo}=await browserCdp.send('SystemInfo.getProcessInfo');let pss=0,available=0;for(const item of processInfo){try{const m=readFileSync('/proc/'+item.id+'/smaps_rollup','utf8').match(/^Pss:\s+(\d+) kB/m);if(m){pss+=Number(m[1]);available++}}catch{}}return {heap:metrics.JSHeapUsedSize,task:metrics.TaskDuration,pssKiB:available===processInfo.length?pss:null,processes:processInfo.length,cpuSeconds:processInfo.reduce((a,x)=>a+x.cpuTime,0),...dom}}
    await p.goto(origin+'/mascot',{waitUntil:'load',timeout:90000});const load=p.getByRole('button',{name:'Carregar modelo 3D'});await load.waitFor({timeout:90000});eq(requests.length,0);eq(await p.locator('model-viewer').count(),0);await p.waitForTimeout(300)
    const base=await memory(),start=performance.now();await load.click();await p.waitForFunction(()=>{const e=document.querySelector('model-viewer');return e?.loaded&&e.availableAnimations?.length===15},{},{timeout:120000});const loadedMs=Math.round(performance.now()-start)
    eq(requests.length,1);eq(await p.locator('model-viewer').evaluate(e=>e.availableAnimations.length),15);eq(await p.locator('model-viewer').evaluate(e=>e.paused),true)
    const resource=await p.evaluate(url=>{const r=performance.getEntriesByName(url).at(-1);return r?{duration:r.duration,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize,decodedBodySize:r.decodedBodySize}:null},assetUrl);assert(resource);eq(resource.decodedBodySize,bytes[variant].length)
    const mounted=await memory();await p.getByRole('button',{name:'Voltar à imagem leve'}).click();eq(await p.locator('model-viewer').count(),0);await p.waitForTimeout(350);const released=await memory();eq(errors.length,0)
    const row={variant,width,repeat:repeat+1,loadedMs,assetResource:resource,before:base,mounted,released,blockedExternal:blocked,heapDelta:mounted.heap-base.heap,pssDeltaKiB:mounted.pssKiB===null||base.pssKiB===null?null:mounted.pssKiB-base.pssKiB};rows.push(row);console.log(JSON.stringify({variant,width,repeat:repeat+1,loadedMs,assetBytes:resource.encodedBodySize,assetMs:Math.round(resource.duration),heapDelta:row.heapDelta,pssDeltaKiB:row.pssDeltaKiB}))
   }finally{await ctx.close();await browser.close();browser=null}
  }
  writeFileSync(output,JSON.stringify({scope:'Local compiled Chromium, fresh browser/cache per observation, software WebGL, 390 px 4x CPU/1.6Mbps and 120ms, 1366 unthrottled; resource timing actual loopback HTTP, JS heap forced GC and process PSS if readable. Not physical RAM, hosted bandwidth, field speed or security load tests.',checks,repeats,rows},null,2));console.log('Mascot performance observations:',rows.length,'; assertions:',checks)
 }finally{writeFileSync(asset,bytes.compact);await browser?.close();app?.kill();stub.close()}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1})
