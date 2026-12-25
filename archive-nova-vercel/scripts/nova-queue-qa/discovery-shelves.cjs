/** Compiled local site. Synthetic content only; all network restricted to fixture. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const sharp=require('sharp'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',listId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',privateId='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const books=Array.from({length:25},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:owner,title:i===1?'Um título muito comprido para verificar a lombada sem espalhar o layout':'Obra QA '+(i+1),author_username:'autorqa',author_display_name:'Autor QA',summary:'Uma história fictícia de teste.',rating:i===2?'TEEN':'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:['Original'],tags:['Fantasia'],word_count:800+i*100,chapter_count:i+1,kudos_count:1,hits_count:2,bookmarks_count:0,comments_count:0,total_count:25,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}))
const privateBook={...books[0],id:'dddddddd-dddd-4ddd-addd-dddddddddddd',title:'RASCUNHO PRIVADO QA',visibility:'PRIVATE'}
const bookmarked=new Set();let queryLog=[],manifestLog=[],bookmarkCalls=0,privateStarted=false,privateDelay=false,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,actor=req.headers.authorization?.includes(token)
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const parts=[];for await(const chunk of req)parts.push(chunk);let arg={};try{arg=JSON.parse(Buffer.concat(parts))}catch{}
 const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user):send(401,{message:'No QA user'})
 const cards=items=>items.map(w=>({...w,bookmarked:actor&&bookmarked.has(w.id)}))
 if(p.endsWith('/search_works')){
  queryLog.push(arg)
  const filtered=arg.search_text==='nada'?[]:arg.search_text==='filtrado'?books.slice(4,7):books
  return send(200,cards(filtered.slice(arg.page_offset||0,(arg.page_offset||0)+18)).map(w=>({...w,total_count:filtered.length})))
 }
 if(p.endsWith('/toggle_bookmark')){
  if(!actor)return send(403,{message:'denied'})
  bookmarkCalls++;const id=arg.target_work;if(bookmarked.has(id)){bookmarked.delete(id);return send(200,false)}bookmarked.add(id);return send(200,true)
 }
 if(p.endsWith('/get_taxonomy_page'))return send(200,{taxonomy:{id:listId,name:'Fantasia QA',slug:'fantasia',kind:'FANDOM'},stats:{works:3},works:cards(books.slice(0,3)),authors:[],related:[],fandoms:[]})
 if(['get_series','get_collection','get_shelf'].some(name=>p.endsWith('/'+name))){
  const kind=p.split('/').pop().replace('get_',''),id=arg['target_'+kind]
  if(id===privateId){
   if(!actor)return send(403,{message:'private list'})
   privateStarted=true
   if(privateDelay)await new Promise(r=>setTimeout(r,1100))
   return send(200,{[kind]:{title:'Lista privada QA',owner_username:'autorqa'},works:[privateBook]})
  }
  return send(200,{[kind]:{title:'Lista QA',owner_username:'autorqa'},works:cards([books[2],books[0],books[1]]).map((w,i)=>({...w,series_position:i+1}))})
 }
 if(p.endsWith('/work_cover_assets')){
  const filter=u.searchParams.get('work_id')||'';manifestLog.push(filter)
  return send(200,filter.includes(books[0].id)?[{work_id:books[0].id,face:'front',spine_color:'#55364d'}]:[])
 }
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 if(p.endsWith('/platform_stats'))return send(200,{works:25,users:2,fandoms:1,words:5000})
 if(p.endsWith('/active_fandoms'))return send(200,[])
 return send(200,[])
})
async function run(){
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_WORK_COVERS_ENABLED:'true'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const image=await sharp(Buffer.from('<svg width="360" height="540" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="540" fill="#55364d"/><rect x="16" y="16" width="328" height="508" rx="8" fill="none" stroke="#f1d7b9" stroke-width="2"/><circle cx="180" cy="140" r="54" fill="none" stroke="#e1a9b0"/><path d="M180 94L193 127 226 140 193 153 180 186 167 153 134 140 167 127Z" fill="#f2d8bc"/><text x="180" y="265" text-anchor="middle" font-family="serif" font-size="28" fill="#fff0df">Obra QA 1</text><text x="180" y="320" text-anchor="middle" font-family="serif" font-size="20" fill="#f2d8bc">Autor QA</text><text x="180" y="475" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#f2d8bc">CAPA DE TESTE</text></svg>')).webp().toBuffer()
  const ctx=async(width,actor,touch=false)=>{
   const c=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,hasTouch:touch,isMobile:touch,reducedMotion:'reduce',serviceWorkers:'block'})
   if(actor)await c.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   const media=[];await c.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin===origin&&url.pathname.startsWith('/api/work-covers/')){
     media.push(url.pathname);return url.pathname.includes(books[0].id)?r.fulfill({status:200,contentType:'image/webp',body:image}):r.fulfill({status:404,body:'missing'})
    }
    return [origin,db].includes(url.origin)?r.continue():r.abort()
   })
   return {c,media}
  }
  const off=process.env.NOVA_QA_FLAG_OFF==='1'
  if(off){
   const {c}=await ctx(390,true),p=await c.newPage()
   for(const route of ['/explore','/fandoms/fantasia','/series/'+listId]){
    await p.goto(origin+route);await p.locator(route.includes('/series/')?'.public-list-grid>article':'.work-card').first().waitFor()
    eq(await p.getByRole('button',{name:'Estante 3D',exact:true}).count(),0);eq(await p.locator('.nova-bookshelf').count(),0)
   }await c.close();console.log('Discovery shelves flag-off:',checks);return
  }
  for(const width of [320,390,1366]){
   bookmarked.clear();const {c,media}=await ctx(width,true,width===390)
   const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message))
   await p.goto(origin+'/explore')
   await p.locator('.work-card').first().waitFor();eq(await p.locator('.work-card').count(),18)
   const initial=queryLog.length
   await p.getByRole('button',{name:'Estante 3D',exact:true}).click()
   const shelf=p.locator('.nova-bookshelf'),links=shelf.locator('.nova-shelf-link')
   await links.first().waitFor();eq(await links.count(),18);eq(await p.locator('.work-card').count(),0);eq(queryLog.length,initial)
   eq(await p.getByRole('button',{name:'Estante 3D',exact:true}).getAttribute('aria-pressed'),'true')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width===390)await links.first().tap();else await links.first().focus()
   await shelf.getByRole('button',{name:'Adicionar bookmark'}).waitFor()
   eq(await shelf.locator('.nova-shelf-preview-title').textContent(),books[0].title)
   await p.waitForFunction(()=>{const x=document.querySelector('.nova-shelf-preview-stand .nova-shelf-cover img');return x?.complete&&x.naturalWidth>0})
   eq(media.every(x=>x.includes(books[0].id)),true)
   const before=bookmarkCalls;await shelf.getByRole('button',{name:'Adicionar bookmark'}).click()
   await shelf.getByRole('button',{name:'Remover bookmark'}).waitFor();eq(bookmarkCalls,before+1)
   await shelf.getByRole('button',{name:'Ver contracapa'}).click();eq(await shelf.locator('.nova-shelf-synopsis').textContent(),books[0].summary)
   await p.getByRole('button',{name:'Grade',exact:true}).click()
   eq(await p.locator('.work-card').count(),18);eq(await p.locator('.work-card').first().getByRole('button',{name:'Remover bookmark'}).count(),1);eq(queryLog.length,initial)
   await p.getByRole('button',{name:'Estante 3D',exact:true}).click()
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await links.first().focus();await shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/discover-'+width+'.png'});await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/discover-top-'+width+'.png'});await shelf.locator('.nova-shelf-preview').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/discover-preview-'+width+'.png'})}
   if(width===390){await p.addScriptTag({content:axe.source});eq((await p.evaluate(async()=>await axe.run('.nova-bookshelf',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}))).violations.length,0)}
   await p.getByRole('button',{name:'Próxima →'}).click();await p.waitForFunction(id=>document.querySelector('.nova-shelf-link')?.getAttribute('href')==='/works/'+id,books[18].id)
   eq(await links.count(),7);eq(queryLog.at(-1).page_offset,18)
   const search=p.getByRole('searchbox',{name:'Buscar obras, autores, fandoms ou tags'})
   await search.fill('filtrado');await p.waitForFunction(id=>document.querySelector('.nova-shelf-link')?.getAttribute('href')==='/works/'+id,books[4].id)
   eq(await links.count(),3);eq(queryLog.at(-1).page_offset,0)
   await search.fill('nada');await p.getByRole('heading',{name:'Nada encontrado'}).waitFor();eq(await shelf.count(),0)
   eq(errors.length,0)
   await c.close()
  }
  for(const route of ['/fandoms/fantasia','/tags/fantasia','/series/'+listId,'/collections/'+listId,'/shelves/'+listId]){
   const {c}=await ctx(390,true),p=await c.newPage()
   await p.goto(origin+route);await p.getByRole('button',{name:'Estante 3D',exact:true}).waitFor();await p.getByRole('button',{name:'Estante 3D',exact:true}).click()
   const shelf=p.locator('.nova-bookshelf'),links=shelf.locator('.nova-shelf-link');await links.first().waitFor();eq(await links.count(),3)
   const group=route.startsWith('/series/')||route.startsWith('/collections/')||route.startsWith('/shelves/')
   eq(await links.first().getAttribute('href'),'/works/'+books[group?2:0].id)
   await links.first().focus();await shelf.getByRole('link',{name:'Abrir obra'}).waitFor()
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/'+route.split('/')[1]+'-390.png'})
   await p.getByRole('button',{name:'Lista',exact:true}).click();eq(await shelf.count(),0);eq(await p.locator(group?'.public-list-grid>article':'.work-card').count(),3)
   await c.close()
  }
  {const {c}=await ctx(390,true);await c.addInitScript(()=>localStorage.setItem('archiveNovaTheme','dark'));const p=await c.newPage();await p.goto(origin+'/explore');await p.locator('.work-card').first().waitFor();await p.getByRole('button',{name:'Estante 3D',exact:true}).click();await p.locator('.nova-shelf-link').first().focus();await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await p.addScriptTag({content:axe.source});eq((await p.evaluate(async()=>await axe.run('.nova-bookshelf',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}))).violations.length,0);if(process.env.NOVA_QA_SCREENSHOTS)await p.locator('.nova-bookshelf').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/discover-dark-390.png'});await c.close()}
  // The existing public-list routes may be private for their owner.
  // A logout event must invalidate both on-screen cards and late payload.
  for(const delay of [false,true]){
   privateStarted=false;privateDelay=delay
   const {c}=await ctx(390,true),p=await c.newPage()
   await p.goto(origin+'/shelves/'+privateId,{waitUntil:'domcontentloaded'})
   if(!delay){await p.getByText(privateBook.title,{exact:true}).waitFor();await p.getByRole('button',{name:'Estante 3D',exact:true}).click();await p.locator('.nova-shelf-link').waitFor()}
   else{for(let i=0;i<80&&!privateStarted;i++)await new Promise(r=>setTimeout(r,25));eq(privateStarted,true)}
   await c.clearCookies();await p.evaluate(()=>{const ch=new BroadcastChannel('sb-127-auth-token');ch.postMessage({event:'SIGNED_OUT',session:null});ch.close()})
   await p.getByRole('heading',{name:'Esta lista não existe ou não está disponível.'}).waitFor({timeout:10000})
   await p.waitForTimeout(1200);eq(await p.getByText(privateBook.title,{exact:true}).count(),0);eq(await p.locator('.nova-bookshelf').count(),0)
   await c.close()
  }
  console.log('Discovery and public lists shelf browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
