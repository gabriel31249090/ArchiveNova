const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const dbPort=Number(process.env.NOVA_QA_DB_PORT||3119),origin='http://127.0.0.1:3104',db='http://127.0.0.1:'+dbPort,id='00000000-0000-4000-8000-000000000001',chapter='00000000-0000-4000-8000-000000000002',missing='00000000-0000-4000-8000-000000000005'
const key='archive-nova:offline-work:'+id+':v2',legacy='archive-nova:offline-work:'+id+':v1',oldCache='archive-nova-v4-5-public-v1'
const published={id:chapter,work_id:id,chapter_number:1,title:'Published chapter',content:'<p>PUBLIC-AIRPLANE-FIXTURE</p>',status:'PUBLISHED',word_count:1}
const draft={...published,id:'00000000-0000-4000-8000-000000000003',chapter_number:2,title:'Private draft',content:'<p>PRIVATE-AIRPLANE-FIXTURE</p>',status:'DRAFT'}
const work={id,creator_id:'00000000-0000-4000-8000-000000000004',title:'Synthetic work',summary:'Synthetic test',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],series:[{id:'private-series',title:'PRIVATE-SERIES-FIXTURE',position:1}],kudosed:true,bookmarked:true,subscribed:true}
let mode='public',checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(path==='/rest/v1/rpc/get_work_detail'){
  if(mode==='denied'){res.statusCode=403;res.end(JSON.stringify({message:'Denied',code:'42501'}));return}
  res.end(JSON.stringify({work,chapters:[published,draft]}));return
 }
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3104'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'})
  const page=await ctx.newPage()
  // Seed the prior namespace on a static page without the registration script.
  await page.goto(origin+'/offline-shell.html')
  await page.evaluate(async({legacy,oldCache})=>{
   localStorage.setItem(legacy,'PRIVATE-LEGACY-FIXTURE')
   localStorage.setItem('archive-nova:writer:draft:v1','KEEP')
   const c=await caches.open(oldCache);await c.put('/old-private',new Response('PRIVATE-CACHE-FIXTURE'))
  },{legacy,oldCache})
  const url=origin+'/works/'+id
  await page.goto(url)
  await page.getByText('PUBLIC-AIRPLANE-FIXTURE',{exact:true}).waitFor({timeout:15000})
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:15000})
  eq(await page.evaluate(k=>localStorage.getItem(k),legacy),null)
  eq(await page.evaluate(()=>localStorage.getItem('archive-nova:writer:draft:v1')),'KEEP')
  eq(await page.evaluate(async k=>(await caches.keys()).includes(k),oldCache),false)
  await page.getByRole('button',{name:'Salvar offline'}).click()
  await page.waitForFunction(k=>!!localStorage.getItem(k),key)
  const snapshot=await page.evaluate(k=>localStorage.getItem(k),key)
  eq(snapshot.includes('PUBLIC-AIRPLANE-FIXTURE'),true)
  eq(snapshot.includes('PRIVATE-AIRPLANE-FIXTURE'),false)
  // Add unsafe markup to a synthetic v2 snapshot to test defense in depth.
  await page.evaluate(k=>{const e=JSON.parse(localStorage.getItem(k));e.detail.chapters[0].content+='<script>window.__qaXss=1</script><img src="https://example.invalid/secret" onerror="window.__qaXss=1"><a href="javascript:window.__qaXss=1">QA link text</a>';localStorage.setItem(k,JSON.stringify(e))},key)
  const cachePaths=await page.evaluate(async()=>{const c=await caches.open('archive-nova-v4-9-1-public-v4');return (await c.keys()).map(r=>new URL(r.url).pathname).sort()})
  eq(JSON.stringify(cachePaths),JSON.stringify(['/icon.svg','/manifest.webmanifest','/offline-shell.css','/offline-shell.html','/offline-shell.js','/pwa-icon-192.png','/pwa-icon-512.png']))
  const manifest=await (await fetch(origin+'/manifest.webmanifest')).json()
  eq(manifest.display,'standalone');eq(manifest.icons.some(i=>i.sizes==='192x192'&&i.type==='image/png'),true);eq(manifest.icons.some(i=>i.sizes==='512x512'&&i.type==='image/png'),true)
  await ctx.setOffline(true)
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.getByText('PUBLIC-AIRPLANE-FIXTURE',{exact:true}).waitFor()
  eq(await page.getByRole('heading',{name:'Você está sem conexão.'}).count(),1)
  eq(await page.getByText('PRIVATE-AIRPLANE-FIXTURE',{exact:true}).count(),0)
  eq(await page.getByText('PRIVATE-SERIES-FIXTURE',{exact:true}).count(),0)
  eq(await page.evaluate(()=>window.__qaXss),undefined)
  eq(await page.locator('#content script,#content img,#content a').count(),0)
  eq((await page.locator('#content').textContent()).includes('QA link text'),true)
  await page.getByRole('link',{name:'Cópias salvas'}).click()
  await page.getByRole('link',{name:'Synthetic work',exact:true}).waitFor()
  await page.getByRole('link',{name:'Synthetic work',exact:true}).click()
  await page.getByText('PUBLIC-AIRPLANE-FIXTURE',{exact:true}).waitFor()
  eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'pwa-offline-reader.png'),fullPage:true})
  await page.goto(origin+'/works/'+missing,{waitUntil:'domcontentloaded'})
  await page.getByText('Nenhuma cópia pública offline válida desta obra.').waitFor()
  eq(await page.locator('#reader').isVisible(),false)
  // Private routes must not be mapped to a cached HTML response.
  let privateFailed=false
  try{await page.goto(origin+'/write/'+id,{waitUntil:'domcontentloaded',timeout:5000})}catch{privateFailed=true}
  eq(privateFailed,true)
  // Once connected, a server denial must win over the saved copy.
  mode='denied';await ctx.setOffline(false)
  await page.goto(origin+'/offline-shell.html');await page.getByRole('link',{name:'Synthetic work',exact:true}).click();await page.getByText('Esta obra não existe, não está disponível ou não possui uma cópia pública offline válida.',{exact:true}).waitFor()
  eq(await page.evaluate(k=>localStorage.getItem(k),key),null)
  eq(await page.getByText('PUBLIC-AIRPLANE-FIXTURE',{exact:true}).count(),0)
  // An expired copy must not open even offline.
  await page.evaluate(({key,snapshot})=>{const e=JSON.parse(snapshot);e.savedAt=Date.now()-86400001;localStorage.setItem(key,JSON.stringify(e))},{key,snapshot})
  await ctx.setOffline(true);await page.goto(url)
  await page.getByText('Nenhuma cópia pública offline válida desta obra.').waitFor()
  eq(await page.evaluate(k=>localStorage.getItem(k),key),null)
  eq(await page.locator('#reader').isVisible(),false)
  console.log('PWA real offline mode assertions:',checks)
  await ctx.close()
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack?.split("\n").slice(0,8).join("\n"));process.exitCode=1})
