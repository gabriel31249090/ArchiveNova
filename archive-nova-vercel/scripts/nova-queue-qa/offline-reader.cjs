const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const root=require('node:path').resolve(__dirname,'../..')
const port=3104, origin='http://127.0.0.1:'+port, dbPort=Number(process.env.NOVA_QA_DB_PORT||3105), dbOrigin='http://127.0.0.1:'+dbPort
const id='00000000-0000-4000-8000-000000000001',chapter='00000000-0000-4000-8000-000000000002'
const published={id:chapter,work_id:id,chapter_number:1,title:'Published chapter',content:'<p>PUBLIC-FIXTURE</p><img src=x onerror="window.__qaXss=1"><script>window.__qaXss=1</script>',status:'PUBLISHED',word_count:1}
const draft={...published,id:'00000000-0000-4000-8000-000000000003',chapter_number:2,title:'Private draft',content:'<p>PRIVATE-FIXTURE</p>',status:'DRAFT'}
const work={id,creator_id:'00000000-0000-4000-8000-000000000004',title:'Synthetic work',summary:'Synthetic test',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],series:[{id:'private-series',title:'PRIVATE-SERIES-FIXTURE',position:1}],kudosed:true,bookmarked:true,subscribed:true}
const payload={work,chapters:[published,draft]}
const key='archive-nova:offline-work:'+id+':v2',legacy='archive-nova:offline-work:'+id+':v1'
let mode='public',calls=0,checks=0
const yes=x=>{assert.ok(x);checks++}
const server=createServer((request,response)=>{
 response.setHeader('Access-Control-Allow-Origin','*')
 response.setHeader('Access-Control-Allow-Headers','*')
 response.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS')
 response.setHeader('Content-Type','application/json')
 if(request.method==='OPTIONS'){response.end();return}
 // SSR metadata is intentionally blank; only the browser reader receives the fixture.
 response.end(JSON.stringify([]))
})
;(async()=>{
 await new Promise(ok=>server.listen(dbPort,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:dbOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_qa_placeholder'},stdio:'inherit'})
 let browser
 try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 const page=await browser.newPage({viewport:{width:1000,height:760},serviceWorkers:'block'})
 await page.route(dbOrigin+'/**',async route=>{
  if(route.request().url().includes('/rpc/get_work_detail')){
   calls++
   if(mode==='network'){await route.abort('failed');return}
   if(mode==='denied'){await route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Denied',code:'42501'})});return}
   const data=mode==='private'?{...payload,work:{...work,visibility:'PRIVATE'}}:payload
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});return
  }
  await route.fulfill({status:200,contentType:'application/json',body:'[]'})
 })
 await page.addInitScript(({legacy})=>{localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');if(!sessionStorage.getItem('seed')){localStorage.setItem(legacy,'PRIVATE-LEGACY-FIXTURE');localStorage.setItem('archive-nova:writer:draft:v1','KEEP');sessionStorage.setItem('seed','1')}},{legacy})
 const url=origin+'/works/'+id
 const read=()=>page.evaluate(k=>localStorage.getItem(k),key)
 await page.goto(url)
 await page.getByText('PUBLIC-FIXTURE',{exact:true}).waitFor({timeout:20000})
 yes(await page.evaluate(k=>localStorage.getItem(k),legacy)===null)
 yes(await page.evaluate(()=>localStorage.getItem('archive-nova:writer:draft:v1'))==='KEEP')
 yes(await read()===null)
 yes(await page.evaluate(()=>window.__qaXss)===undefined)
 yes(await page.locator('.public-reader-rich img,.public-reader-rich script').count()===0)
 await page.getByRole('button',{name:'Salvar offline'}).click()
 await page.waitForFunction(k=>localStorage.getItem(k)!==null,key)
 const snapshot=await read();yes(snapshot.includes('PUBLIC-FIXTURE'));yes(!snapshot.includes('PRIVATE-FIXTURE'));yes(!snapshot.includes('PRIVATE-SERIES-FIXTURE'));yes(!snapshot.includes('onerror'));yes(!snapshot.includes('<script'))
 mode='network'
 await page.reload()
 await page.getByText('Leitura offline',{exact:true}).waitFor({timeout:45000})
 yes(await page.getByText('PUBLIC-FIXTURE',{exact:true}).isVisible())
 yes(!await page.getByText('Private draft',{exact:true}).isVisible())
 mode='denied'
 await page.reload()
 await page.getByText('Esta obra não existe, não está disponível ou não possui uma cópia pública offline válida.',{exact:true}).waitFor({timeout:15000})
 yes(await read()===null)
 yes(!await page.getByText('PUBLIC-FIXTURE',{exact:true}).isVisible())
 mode='private'
 await page.reload()
 await page.getByText('Esta obra não está disponível para este visitante.',{exact:true}).waitFor({timeout:15000})
 yes(await page.getByText('PUBLIC-FIXTURE',{exact:true}).count()===0)
 yes(await page.getByRole('button',{name:'Salvar offline'}).count()===0)
 yes(await read()===null)
 yes(calls>=4)
 console.log('Browser offline privacy checks:',checks)
 }finally{await browser?.close();app.kill();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
