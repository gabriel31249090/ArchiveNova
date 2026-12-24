const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..'),sharp=require('sharp'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',listId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const titles=['Cartas ao céu','O jardim de vidro','A casa das estrelas','Marés silenciosas','O último farol','Notas de uma viagem','Contos de primavera','Papel e tinta','Diário de inverno','Estrelas de papel','O bosque do fim','Três mundos','O encontro do vento','Livro sem métricas','A vida das pedras','Entre capítulos','Noite na serra','O arquivo perdido']
const book=(title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:owner,title,author_username:'autorqa',author_display_name:'Autor QA',summary:'Uma história fictícia de teste, com capítulos e personagens imaginários.',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:['Original'],tags:['Fantasia'],word_count:8000+i*200,chapter_count:i+1,library_state:i%2?'TO_READ':'FAVORITE',progress:0,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:12,hits_count:104,bookmarks_count:2,comments_count:0,total_count:titles.length})
const works=titles.map(book),covered=new Set([works[0].id,works[1].id,works[4].id,works[6].id,works[12].id,works[17].id]),hidden=works[2].id
const colors=['#56354d','#3b6074','#446756','#705030','#675079']
let checks=0,scans=0,manifestCalls=[],routes=[],imageCalls=[],allowHidden=false
const enabled=process.env.NOVA_TEST_CARDS_DISABLED!=='1'
const eq=(a,b)=>{assert.equal(a,b);checks++},ok=(a,msg)=>{assert.ok(a,msg);checks++}
const stub=createServer((req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,actor=req.headers.authorization?.includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/logout'){res.statusCode=204;res.end();return}
 if(p==='/auth/v1/user'){if(!actor){res.statusCode=401;res.end('{}');return}res.end(JSON.stringify(user));return}
 if(p.endsWith('/work_cover_assets')){
  const ids=(u.searchParams.get('work_id')||'').replace(/^in\.\(/,'').replace(/\)$/,'').split(',').map(s=>s.replace(/^"|"$/g,''))
  const cardQuery=u.searchParams.get('face')==='eq.front'&&u.searchParams.get('select')==='work_id'
  if(cardQuery)manifestCalls.push({ids,actor:Boolean(actor)})
  // Only permitted rows are returned, including a deliberately denied artwork
  // for the third card. The real SQL/RLS was tested separately.
  const rows=ids.filter(id=>covered.has(id)||allowHidden&&actor&&id===hidden).map(work_id=>({work_id,face:'front',spine_color:'#56354d'}))
  res.end(JSON.stringify(rows));return
 }
 if(p.endsWith('/search_works')){res.end(JSON.stringify(works));return}
 if(p.endsWith('/discovery_feed')){res.end(JSON.stringify(works.map(work=>({work,reason:'Exemplo QA'}))));return}
 if(p.endsWith('/my_library')){res.end(JSON.stringify({entries:works,history:[],shelves:[]}));return}
 if(p.endsWith('/personalized_home')){res.end(JSON.stringify({recent:works.map(work=>({work,reason:'Recente'})),stats:{works:18,users:1,fandoms:1,words:100000}}));return}
 if(p.endsWith('/get_public_profile')){res.end(JSON.stringify({profile:{id:owner,username:'autorqa',display_name:'Autor QA',created_at:new Date(0).toISOString()},stats:{works:18,words:100000,hits:100,kudos:12,followers:0},viewer:{is_self:false,following:false,blocked:false},works}));return}
 if(['get_series','get_collection','get_shelf'].some(name=>p.endsWith('/'+name))){const kind=p.split('/').pop().replace('get_','');res.end(JSON.stringify({[kind]:{title:'Lista QA',owner_username:'autorqa'},works}));return}
 if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:18,users:1,fandoms:1,words:100000}));return}
 if(p.endsWith('/public_feature_flags')||p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 const fixtures=new Map(await Promise.all(works.map(async(w,i)=>[w.id,await sharp(Buffer.from('<svg width="360" height="540" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="540" fill="'+colors[i%5]+'"/><rect x="20" y="20" width="320" height="500" fill="none" stroke="#eedabc" stroke-width="3"/><text x="180" y="125" fill="#eedabc" font-size="64" text-anchor="middle">✦</text><text x="180" y="265" fill="#fff2dc" font-size="27" text-anchor="middle" font-family="serif">'+w.title+'</text><text x="180" y="410" fill="#eedabc" font-size="18" text-anchor="middle">Autor QA</text></svg>')).webp({quality:80}).toBuffer()])))
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of (enabled?[320,390,1366]:[390])){
   const ctx=await browser.newContext({viewport:{width,height:width<500?900:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
   let external=0;await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():(external++,r.abort()))
   await ctx.route('**/api/work-covers/**',r=>{const u=new URL(r.request().url()),id=u.pathname.split('/')[3];imageCalls.push({id,variant:u.searchParams.get('variant')});return covered.has(id)||allowHidden&&id===hidden?r.fulfill({status:200,contentType:'image/webp',body:fixtures.get(id),headers:{'cache-control':'private,no-store'}}):r.fulfill({status:404,body:''})})
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message))
   manifestCalls=[];imageCalls=[]
   await p.goto(origin+'/explore?q=qa');const cards=p.locator('.work-card');await cards.first().waitFor();eq(await cards.count(),18)
   if(!enabled){eq(await p.locator('.nova-work-thumb').count(),0);await p.waitForTimeout(300);eq(manifestCalls.length,0);eq(imageCalls.length,0);await ctx.close();continue}
   const first=cards.first().locator('.nova-work-thumb'),third=cards.nth(2).locator('.nova-work-thumb')
   const sizeBefore=await first.boundingBox();ok(sizeBefore.width>=58,'reserved width');ok(Math.abs(sizeBefore.height/sizeBefore.width-1.5)<.08,'reserved aspect ratio')
   await first.scrollIntoViewIfNeeded();await first.locator('img').waitFor();await first.locator('img').evaluate(el=>el.decode())
   eq(await first.locator('img').evaluate(el=>el.naturalWidth),360)
   const sizeAfter=await first.boundingBox();eq(Math.round(sizeBefore.width),Math.round(sizeAfter.width));eq(Math.round(sizeBefore.height),Math.round(sizeAfter.height))
   await p.waitForTimeout(150)
   const initial=new Set(manifestCalls.flatMap(x=>x.ids)),initialCalls=manifestCalls.length
   ok(initial.size<works.length,'below-fold cards must not be requested')
   ok(!initial.has(works[17].id),'last card must not be prefetched')
   ok(manifestCalls.length<=Math.max(3,initial.size),'manifest queries batched')
   if(width===1366)ok(manifestCalls.some(x=>x.ids.length>1),'desktop group must contain multiple ids')
   eq(imageCalls.some(x=>x.id===hidden),false)
   await third.scrollIntoViewIfNeeded();await p.waitForTimeout(160);eq(await third.locator('img').count(),0)
   eq(await cards.first().getByRole('button',{name:'Abrir Cartas ao céu'}).count(),1)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width===390||width===1366){await cards.first().scrollIntoViewIfNeeded();if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/cover-search-'+width+'.png'});await cards.first().screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/cover-card-'+width+'.png'})}}
   await cards.last().scrollIntoViewIfNeeded();await cards.last().locator('img').waitFor();await cards.last().locator('img').evaluate(el=>el.decode());ok(manifestCalls.some(x=>x.ids.includes(works[17].id)),'last card loads when visible')
   eq(imageCalls.some(x=>x.id===hidden),false);eq(imageCalls.every(x=>x.variant==='thumb'),true)
   if(width===390){await p.addScriptTag({content:axe.source});const a=await p.evaluate(async()=>await axe.run('.explore-v47-results',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.equal(a.violations.length,0,JSON.stringify(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));scans++}
   routes.push({width,route:'search',initial:initial.size,initialCalls})
   // The same overlay used by title activation must open the work when the cover is clicked.
   await first.evaluate(el=>el.scrollIntoView({block:'center'}));await p.waitForTimeout(120);const coverRect=await first.boundingBox();eq(await p.evaluate(r=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.classList.contains('open-work'),coverRect),true);await p.mouse.click(coverRect.x+coverRect.width/2,coverRect.y+coverRect.height/2);await p.waitForURL(origin+'/works/'+works[0].id);eq(new URL(p.url()).pathname,'/works/'+works[0].id)
   // Cover thumbnails also appear in actual alternate lists when visible.
   for(const [path,selector,label] of [['/feed','.work-card','feed'],['/home','.work-card','home'],['/users/autorqa','.profile-work-card','author'],['/series/'+listId,'.public-list-grid>article','series'],['/collections/'+listId,'.public-list-grid>article','collection'],['/shelves/'+listId,'.public-list-grid>article','shelf']]){
    await p.goto(origin+path);const item=p.locator(selector).first();await item.waitFor();await item.locator('.nova-work-thumb').scrollIntoViewIfNeeded();await item.locator('.nova-work-thumb img').waitFor();await item.locator('.nova-work-thumb img').evaluate(el=>el.decode());eq(await item.locator('.nova-work-thumb img').evaluate(el=>el.naturalWidth),360);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);routes.push({width,route:label});if(label==='feed'&&width<500)eq(await p.locator('.discovery-tabs').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
    if(process.env.NOVA_QA_SCREENSHOTS&&((width===1366&&label==='author')||(width===390&&label==='feed'))){await item.evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/cover-'+label+'-'+width+'.png'})}
   }
   // Authenticated library's closed catalog must not fetch its hidden card manifests.
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await p.goto(origin+'/library');await p.locator('.library-catalog-drawer').waitFor();manifestCalls=[];await p.waitForTimeout(200);eq(manifestCalls.length,0)
   await p.locator('.library-catalog-drawer summary').click();const libraryCard=p.locator('.library-work-card').first();await libraryCard.locator('.nova-work-thumb').scrollIntoViewIfNeeded();await libraryCard.locator('.nova-work-thumb img').waitFor();await libraryCard.locator('.nova-work-thumb img').evaluate(el=>el.decode());eq(await libraryCard.locator('.nova-work-thumb img').evaluate(el=>el.naturalWidth),360)
   ok(manifestCalls.some(x=>x.actor),'authenticated caller uses own session');eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS&&width===390){await libraryCard.evaluate(el=>el.scrollIntoView({block:'center'}));await libraryCard.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/cover-library-card-390.png'})}
   if(width===390){
    allowHidden=true;await p.goto(origin+'/feed');const restricted=p.locator('.work-card').nth(2).locator('.nova-work-thumb');await restricted.scrollIntoViewIfNeeded();await restricted.locator('img').waitFor();await restricted.locator('img').evaluate(el=>el.decode());eq(await restricted.locator('img').count(),1)
    // Simulate the real Auth SDK cross-tab SIGNED_OUT broadcast, with
    // the fixture session removed, while the first tab still displays a card.
    allowHidden=false;await ctx.clearCookies();await p.evaluate(()=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:'SIGNED_OUT',session:null});c.close()})
    await restricted.locator('img').waitFor({state:'detached',timeout:10000});eq(await restricted.locator('img').count(),0)
   }
   eq(external,0);eq(errors.length,0);await ctx.close()
  }
  console.log(JSON.stringify({checks,scans,enabled,routes}))
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
