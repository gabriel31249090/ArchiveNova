// Local Chromium lab metrics. No real user data or hosted traffic.
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{writeFileSync}=require('node:fs')
const root=process.env.NOVA_REPO||require('node:path').resolve(__dirname,'../..')
const {chromium}=require('playwright')
const appOrigin='http://127.0.0.1:3108',db='http://127.0.0.1:3119'
const out=process.env.NOVA_PERF_RESULT
if(!out)throw Error('Specify a local NOVA_PERF_RESULT output path')
let api=0
const stub=createServer((req,res)=>{
 api++;const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',appOrigin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:24,users:12,fandoms:3,words:1200}));return}
 if(p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})
;(async()=>{
 let app,browser;const rows=[]
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3108'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(appOrigin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1366]){
   const context=await browser.newContext({viewport:{width,height:844},colorScheme:'light',deviceScaleFactor:1,serviceWorkers:'block',hasTouch:width<768})
   await context.addInitScript(()=>{
    const q=window.__novaPerf={lcp:0,cls:0,events:[],longTasks:[]};
    for(const [type,fn] of [['largest-contentful-paint',e=>q.lcp=Math.max(q.lcp,e.startTime)],['layout-shift',e=>{if(!e.hadRecentInput)q.cls+=e.value}],['event',e=>{if(e.interactionId)q.events.push(e.duration)}],['longtask',e=>q.longTasks.push(e.duration)]])try{new PerformanceObserver(list=>list.getEntries().forEach(fn)).observe({type,buffered:true,...(type==='event'?{durationThreshold:16}:{})})}catch{}
   })
   const p=await context.newPage(),cdp=await context.newCDPSession(p)
   await cdp.send('Performance.enable');await cdp.send('Network.enable')
   let blocked=0
   // Permit only loopback fixture requests and local media.
   await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
   cdp.on('Fetch.requestPaused',async e=>{try{const u=new URL(e.request.url);const allowed=[appOrigin,db].includes(u.origin)||['data:','blob:'].includes(u.protocol);if(!allowed)blocked++;await cdp.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId:e.requestId}:{requestId:e.requestId,errorReason:'BlockedByClient'})}catch{}})
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
   for(const route of ['/','/explore','/classics','/settings/appearance','/library']){
    for(const phase of ['cold','warm']){
     if(phase==='cold'){await cdp.send('Network.clearBrowserCache');await cdp.send('Network.setCacheDisabled',{cacheDisabled:false})}
     else await cdp.send('Network.setCacheDisabled',{cacheDisabled:false})
     const before=await metrics(),api0=api,blocks0=blocked
     const response=await p.goto(appOrigin+route,{waitUntil:'load',timeout:25000});await p.waitForTimeout(900)
     if(route==='/settings/appearance'){
      await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Escuro',exact:true}).click()
      await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Claro',exact:true}).click()
      await p.waitForTimeout(200)
     }
     const after=await metrics()
     await cdp.send('HeapProfiler.collectGarbage');const postGc=await metrics()
     const web=await p.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0],rs=performance.getEntriesByType('resource')
      const sum=(xs,key)=>xs.reduce((n,e)=>n+(e[key]||0),0)
      return {...window.__novaPerf,domContentLoaded:nav?.domContentLoadedEventEnd??null,load:nav?.loadEventEnd??null,ttfb:nav?.responseStart??null,resources:rs.length,transferBytes:sum(rs,'transferSize')+(nav?.transferSize||0),jsTransferBytes:sum(rs.filter(e=>e.name.includes('.js')),'transferSize'),decodedResourceBytes:sum(rs,'decodedBodySize'),resourceCacheHits:rs.filter(e=>e.transferSize===0&&e.decodedBodySize>0).length}
     })
     rows.push({width,route,phase,status:response.status(),...web,maxObservedEventMs:web.events.length?Math.max(...web.events):null,jsHeapBytes:after.JSHeapUsedSize,jsHeapAfterGcBytes:postGc.JSHeapUsedSize,documents:postGc.Documents,nodes:postGc.Nodes,jsListeners:postGc.JSEventListeners,taskMs:after.TaskDuration>=before.TaskDuration?(after.TaskDuration-before.TaskDuration)*1000:null,scriptMs:after.ScriptDuration>=before.ScriptDuration?(after.ScriptDuration-before.ScriptDuration)*1000:null,mockApiRequests:api-api0,blockedExternal:blocked-blocks0})
    }
   }
   await context.close()
  }
  writeFileSync(out,JSON.stringify({scope:'local Chromium synthetic anonymous QA; no production capacity claim; event observations are not field INP; JS heap is not total RAM; forced-GC values are diagnostic only; null CDP time delta means renderer counter reset; cold browser cache cleared; warm runs are repeated navigation with cache allowed; resource bytes from browser timing',rows},null,2))
  console.log('PERF_ROWS',rows.length)
 }finally{await browser?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
