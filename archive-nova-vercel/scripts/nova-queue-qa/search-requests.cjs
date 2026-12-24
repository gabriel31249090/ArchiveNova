const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',db=process.env.NOVA_QA_SEARCH_BACKEND||'https://example.supabase.co'
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
const observe=process.argv.includes('--observe'),modern=process.argv.includes('--modern')
let checks=0;function eq(a,b){if(!observe){assert.equal(a,b);checks++}}
;(async()=>{
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const ctx=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'block'})
  let requests=[],oldStarted=false
  await ctx.route('**/*',async r=>{
   const url=new URL(r.request().url())
   if(url.origin===origin)return r.continue()
   if(url.origin!==db)return r.abort()
   if(url.pathname.endsWith('/search_works')){
    const body=r.request().postDataJSON();requests.push(body)
    if(body.search_text==='old'){oldStarted=true;await new Promise(ok=>setTimeout(ok,1100))}
    const title=body.search_text?('QA '+body.search_text+(body.page_offset?' page '+body.page_offset:'')):'QA initial'
    const row={id:'00000000-0000-4000-8000-000000000001',creator_id:'00000000-0000-4000-8000-000000000002',title,summary:'QA',rating:'GENERAL',visibility:'PUBLIC',status:'ONGOING',language:'pt-BR',fandoms:[],tags:[],total_count:25,author_username:'qa'}
    try{await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([row])})}catch{}
    return
   }
   if(url.pathname.endsWith('/platform_stats'))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({works:25,fandoms:0,users:0,words:0})})
   return r.fulfill({status:200,contentType:'application/json',body:'[]'})
  })
  const page=await ctx.newPage()
  await page.goto(origin+(modern?'/explore?q=initial-query':'/explore?auth=login'));if(!modern)await page.getByRole('button',{name:'Fechar',exact:true}).click()
  const resultPane=page.locator(modern?'.explore-v47-results':'.results-pane-v4')
  await resultPane.getByText(modern?'QA initial-query':'QA initial',{exact:true}).waitFor()
  await page.waitForTimeout(400)
  const initialRequests=requests.length,initialFeatured=requests.filter(x=>x.page_size===6).length
  eq(initialRequests,1);eq(initialFeatured,0);if(modern)eq(requests[0].search_text,'initial-query')
  const search=modern?page.getByPlaceholder('Buscar obras, autores, fandoms ou tags…'):page.getByRole('searchbox',{name:'Buscar no acervo'})
  await search.fill('old')
  for(let i=0;i<50&&!oldStarted;i++)await new Promise(ok=>setTimeout(ok,30))
  eq(oldStarted,true)
  await search.fill('new')
  await resultPane.getByText('QA new',{exact:true}).waitFor()
  await page.waitForTimeout(1200)
  const stale=await resultPane.getByText('QA old',{exact:true}).count()
  eq(stale,0);eq(await resultPane.getByText('QA new',{exact:true}).count(),1)
  await page.getByRole('button',{name:'Próxima →'}).click()
  await resultPane.getByText('QA new page '+(modern?18:12),{exact:true}).waitFor()
  const featuredCount=requests.filter(x=>x.page_size===6).length
  eq(featuredCount,0);eq(requests.filter(x=>x.page_size===(modern?18:12)).length,4)
  console.log(JSON.stringify({checks,initialRequests,initialFeatured,totalSearchRequests:requests.length,featuredRequests:featuredCount,staleResultVisible:!!stale,mode:observe?'baseline observation':'verification',view:modern?'modern explore':'legacy auth route'}))
  await ctx.close()
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e.stack?.split('\n').slice(0,8).join('\n'));process.exitCode=1})
