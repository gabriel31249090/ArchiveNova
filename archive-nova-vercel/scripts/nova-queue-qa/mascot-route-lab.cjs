/** Repeated real SPA visits to the optional mascot gallery, local synthetic QA. */
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{readFileSync,writeFileSync}=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',assetUrl=origin+'/nova-mascot/mascot.glb'
const output=process.env.NOVA_ROUTE_RESULT;if(!output)throw Error('Set NOVA_ROUTE_RESULT')
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{for await(const _ of req){};res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');res.setHeader('content-type','application/json');if(req.method==='OPTIONS')return res.end('{}');if(req.url.includes('/auth/v1/user')){res.statusCode=401;return res.end('{}')}res.end('[]')})
async function main(){let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok));app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  const rows=[]
  for(const width of [390,1366]){
   browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
   const browserCdp=await browser.newBrowserCDPSession(),ctx=await browser.newContext({viewport:{width,height:width===1366?1000:844},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'no-preference'}),p=await ctx.newPage(),cdp=await ctx.newCDPSession(p)
   try{
    await cdp.send('Performance.enable');await cdp.send('Network.enable');await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
    let blocked=0;cdp.on('Fetch.requestPaused',async e=>{try{const u=new URL(e.request.url),allowed=[origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol);if(!allowed)blocked++;await cdp.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId:e.requestId}:{requestId:e.requestId,errorReason:'BlockedByClient'})}catch{}})
    let requests=0;const errors=[];p.on('request',r=>{if(r.url()===assetUrl)requests++});p.on('pageerror',e=>errors.push(e.message))
    async function memory(){await cdp.send('HeapProfiler.collectGarbage');const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])),dom=await cdp.send('Memory.getDOMCounters'),{processInfo}=await browserCdp.send('SystemInfo.getProcessInfo');let pss=0,available=0;for(const item of processInfo){try{const m=readFileSync('/proc/'+item.id+'/smaps_rollup','utf8').match(/^Pss:\s+(\d+) kB/m);if(m){pss+=Number(m[1]);available++}}catch{}}return {heap:m.JSHeapUsedSize,task:m.TaskDuration,pssKiB:available===processInfo.length?pss:null,...dom}}
    await p.goto(origin,{waitUntil:'load'});const link=p.locator('.nova-mascot-teaser').getByRole('link',{name:'Conhecer em 3D'});await link.waitFor();eq(requests,0);eq(await p.locator('model-viewer').count(),0);const base=await memory(),cycles=[]
    for(let cycle=1;cycle<=8;cycle++){
     const before=requests;await link.press('Enter');await p.waitForURL('**/mascot');const load=p.getByRole('button',{name:'Carregar modelo 3D'});await load.waitFor();eq(requests,before);eq(await p.locator('model-viewer').count(),0);await p.locator('.nova-mascot-stage').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await load.press('Enter');await p.waitForFunction(()=>document.querySelector('.nova-mascot-stage')?.dataset.loaded==='true',{},{timeout:20000});eq(await p.locator('model-viewer').evaluate(e=>e.availableAnimations.length),15)
     // This lab isolates SPA lifecycle, not playback (the session lab covers all
     // repeated open/play/close cycles). Alternate leaving the loaded paused
     // model with closing it first, without scrolling controls out of view.
     eq(await p.locator('model-viewer').evaluate(e=>e.paused),true)
     if(cycle%2===0){await p.getByRole('button',{name:'Voltar à imagem leve'}).press('Enter');await p.locator('model-viewer').waitFor({state:'detached'})}
     await p.getByRole('link',{name:'Voltar ao Archive Nova'}).press('Enter');await p.waitForURL(origin+'/');await link.waitFor();eq(await p.locator('model-viewer').count(),0);eq(errors.length,0);await p.waitForTimeout(300);const released=await memory();cycles.push({cycle,requests,released});console.log(JSON.stringify({width,cycle,requests,heap:released.heap,nodes:released.nodes,listeners:released.jsEventListeners,pss:released.pssKiB}))
    }
    rows.push({width,base,cycles,blockedExternal:blocked});writeFileSync(output,JSON.stringify({scope:'Local Chromium software WebGL, same browser and SPA navigation to/from mascot gallery; synthetic loopback only.',checks,rows},null,2))
   }finally{await ctx.close();await browser.close();browser=null}
  }
  console.log('Repeated SPA gallery checks:',checks)
 }finally{await browser?.close();app?.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
