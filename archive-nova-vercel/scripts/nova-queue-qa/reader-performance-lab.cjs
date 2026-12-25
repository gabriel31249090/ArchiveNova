/* Isolated synthetic browser lab. No production endpoints or real accounts. */
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{writeFileSync,readFileSync}=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright'),root=require('node:path').resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const output=process.env.NOVA_PERF_RESULT;if(!output)throw Error('NOVA_PERF_RESULT required')
const repeats=Number(process.env.NOVA_PERF_CYCLES||8);if(![8,24].includes(repeats))throw Error('Use 8 or 24 cycles')
const off=process.env.NOVA_QA_FLAG_OFF==='1',id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',author='bbbbbbbb-bbbb-4bbb-abbb-bbbbbbbbbbbb',ch='cccccccc-cccc-4ccc-accc-cccccccccccc'
const work={id,creator_id:author,title:'Biblioteca de estrelas — QA',summary:'Obra sintética para medir leitura e estante.',author_username:'qa_perf',author_display_name:'Autor QA',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',word_count:2200,chapter_count:1,published_at:'2026-01-01',allow_comments:true}
const paragraph='A biblioteca ficava no limite da cidade. Todas as noites, a arquivista colocava os livros em ordem e observava a janela antes de voltar para casa. Era uma história fictícia, criada apenas para a simulação de leitura.'
const detail={work,chapters:[{id:ch,work_id:id,chapter_number:1,title:'Capítulo QA',content:Array.from({length:55},()=>'<p>'+paragraph+'</p>').join(''),status:'PUBLISHED',word_count:2200}]}
const books=Array.from({length:8},(_,i)=>({...work,id:'10000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:'História de teste '+(i+1),word_count:12000*(i+1),chapter_count:i+1}))
let related=0,api=0,blocked=0,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname;api++
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('timing-allow-origin',origin);res.setHeader('content-type','application/json')
 if(req.method==='OPTIONS'){res.end('{}');return}
 if(p.endsWith('/get_work_detail')){res.end(JSON.stringify(detail));return}
 if(p.endsWith('/public_work_cards')&&url.searchParams.get('creator_id')==='eq.'+author){related++;res.end(JSON.stringify(books));return}
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags')){res.end('{}');return}
 res.end('[]')
})
const delta=(end,start)=>Number.isFinite(end)&&Number.isFinite(start)&&end>=start?end-start:null
async function main(){
 let browser,app;const rows=[],cycles=[]
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const browserCdp=await browser.newBrowserCDPSession()
  async function browserMemory(){
   const {processInfo}=await browserCdp.send('SystemInfo.getProcessInfo');let pssKiB=0,available=0
   for(const item of processInfo){try{const rollup=readFileSync('/proc/'+item.id+'/smaps_rollup','utf8');const match=rollup.match(/^Pss:\s+(\d+) kB/m);if(match){pssKiB+=Number(match[1]);available++}}catch{}}
   return {browserPssKiB:available===processInfo.length?pssKiB:null,processes:processInfo.length,cpuSec:processInfo.reduce((sum,p)=>sum+p.cpuTime,0)}
  }
  for(const width of [390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:'light',deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(()=>{
    const q=window.__novaReaderPerf={lcp:0,cls:0,long:[],events:[]}
    for(const [type,fn] of [['largest-contentful-paint',e=>q.lcp=Math.max(q.lcp,e.startTime)],['layout-shift',e=>{if(!e.hadRecentInput)q.cls+=e.value}],['longtask',e=>q.long.push(e.duration)],['event',e=>{if(e.interactionId)q.events.push(e.duration)}]])try{new PerformanceObserver(list=>list.getEntries().forEach(fn)).observe({type,buffered:true,...(type==='event'?{durationThreshold:16}:{})})}catch{}
   })
   const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p)
   await cdp.send('Performance.enable');await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:false})
   await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
   cdp.on('Fetch.requestPaused',async e=>{try{const url=new URL(e.request.url);const allowed=[origin,db].includes(url.origin)||['data:','blob:'].includes(url.protocol);if(!allowed)blocked++;await cdp.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId:e.requestId}:{requestId:e.requestId,errorReason:'BlockedByClient'})}catch{}})
   if(width===390){await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular4g'})}
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
   async function gc(){await cdp.send('HeapProfiler.collectGarbage');return {...await metrics(),...await cdp.send('Memory.getDOMCounters'),...await browserMemory()}}
   const web=()=>p.evaluate(()=>{
    const nav=performance.getEntriesByType('navigation')[0],rs=performance.getEntriesByType('resource')
    const sum=(entries,key)=>entries.reduce((v,e)=>v+(e[key]||0),0)
    return {...window.__novaReaderPerf,resources:rs.length,transferBytes:sum(rs,'transferSize')+(nav?.transferSize||0),jsTransferBytes:sum(rs.filter(e=>e.name.includes('.js')),'transferSize'),decodedBytes:sum(rs,'decodedBodySize'),cacheHits:rs.filter(x=>x.transferSize===0&&x.decodedBodySize>0).length,loadMs:nav?.loadEventEnd??null,ttfbMs:nav?.responseStart??null}
   })
   const route=origin+'/works/'+id
   for(let repeat=0;repeat<3;repeat++){
    for(const phase of ['cold','warm']){
     if(phase==='cold')await cdp.send('Network.clearBrowserCache')
     const before=await metrics(),r0=related,a0=api,b0=blocked,t0=Date.now()
     await p.goto(route,{waitUntil:'load',timeout:60000});await p.getByRole('heading',{name:'Capítulo QA',exact:true}).waitFor({timeout:60000});const readyMs=Date.now()-t0
     await p.waitForTimeout(450)
     eq(related-r0,0);eq(await p.locator('.nova-reader-related-toggle').count(),off?0:1)
     const webMetrics=await web(),after=await gc()
     rows.push({width,repeat,phase,readyMs,...webMetrics,heapAfterGc:after.JSHeapUsedSize,documents:after.documents,nodes:after.nodes,listeners:after.jsEventListeners,pssKiB:after.browserPssKiB,browserProcesses:after.processes,rendererTaskMs:delta(after.TaskDuration,before.TaskDuration)===null?null:1000*delta(after.TaskDuration,before.TaskDuration),api:api-a0,related:related-r0,blockedExternal:blocked-b0})
    }
   }
   if(!off){
    const toggle=p.locator('.nova-reader-related-toggle'),panel=p.locator('.nova-reader-related')
    // Warm one explicit activation, so retained lazy JS is part of baseline.
    await toggle.click();await panel.locator('.nova-shelf-link').first().waitFor({timeout:60000});await toggle.click()
    await p.waitForTimeout(300);await p.evaluate(()=>{performance.clearResourceTimings();performance.clearMarks();performance.clearMeasures();window.__novaReaderPerf.long=[];window.__novaReaderPerf.events=[]});const base=await gc()
    const r0=related,a0=api
    for(let j=0;j<repeats;j++){
     const start=Date.now(),before=await metrics(),r=related
     await toggle.click();await panel.locator('.nova-shelf-link').first().waitFor({timeout:60000})
     const openMs=Date.now()-start;eq(related,r+1)
     await panel.locator('.nova-shelf-link').first().focus();await panel.getByRole('link',{name:'Abrir obra'}).waitFor();await panel.getByRole('button',{name:'Lista',exact:true}).click();eq(await panel.locator('.nova-reader-related-list li').count(),8);eq(related,r+1)
     await toggle.click();eq(await panel.locator('.nova-bookshelf,.nova-reader-related-list').count(),0)
     await p.waitForTimeout(160);await p.evaluate(()=>{performance.clearResourceTimings();performance.clearMarks();performance.clearMeasures();window.__novaReaderPerf.long=[];window.__novaReaderPerf.events=[]});const after=await gc()
     cycles.push({width,cycle:j+1,openMs,heapAfterGc:after.JSHeapUsedSize,heapDelta:after.JSHeapUsedSize-base.JSHeapUsedSize,documents:after.documents,documentDelta:after.documents-base.documents,nodes:after.nodes,nodeDelta:after.nodes-base.nodes,listeners:after.jsEventListeners,listenerDelta:after.jsEventListeners-base.jsEventListeners,pssKiB:after.browserPssKiB,rendererTaskMs:delta(after.TaskDuration,before.TaskDuration)===null?null:1000*delta(after.TaskDuration,before.TaskDuration),relatedTotal:related-r0,fixtureApiTotal:api-a0})
    }
    eq(related-r0,repeats)
   }
   await ctx.close()
  }
  writeFileSync(output,JSON.stringify({scope:'Synthetic local Chromium, guest long public chapter, 3 cold/warm loops per viewport; 390px uses 4x CPU/120ms latency/1.6Mbps down/750kbps up, desktop unthrottled. LCP/CLS are lab signals, event durations not field INP. JS heap after forced GC, DOM counters, browser PSS from proc if same-user process info accessible, not physical device RAM or full site capacity. No hosted traffic.',flag:off?'off':'on',cyclesPerViewport:off?0:repeats,checks,rows,cycles},null,2))
  console.log('Reader performance lab:',rows.length,'navigations,',cycles.length,'cycles,',checks,'assertions')
 }finally{await browser?.close();app?.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
