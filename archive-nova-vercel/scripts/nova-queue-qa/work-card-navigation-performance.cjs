/** Normal discovery and search navigation using local fictional work cards. */
const engine=require('./browser-engine.cjs')
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'../..'),db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const observe=process.argv.includes('--observe'),output=process.env.NOVA_QA_SCREENSHOTS
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let counts={},checks=0,origin='http://127.0.0.1:3109'
const eq=(a,b)=>{if(!observe){assert.equal(a,b);checks++}}
const books=Array.from({length:12},(_,i)=>({id:'bbbbbbbb-bbbb-4bbb-bbbb-'+String(i+1).padStart(12,'0'),creator_id:owner,title:'História fictícia '+(i+1),author_username:'autorqa'+(i+1),author_display_name:'Autor de teste '+(i+1),summary:'Um manuscrito de teste para verificar a navegação pelo acervo.',rating:'GENERAL',status:'ONGOING',visibility:'PUBLIC',fandoms:['Original'],tags:['Fantasia'],word_count:1200+i*200,chapter_count:i+1,kudos_count:10,hits_count:20,bookmarks_count:0,total_count:12,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}))
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const key=p.split('/').pop();counts[key]=(counts[key]||0)+1
 const chunks=[];for await(const c of req)chunks.push(c);let arg={};try{arg=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=x=>res.end(JSON.stringify(x))
 if(p.endsWith('/auth/v1/user'))return send(user)
 if(p.endsWith('/discovery_feed'))return send(books.map(w=>({work:w,reason:'Descoberta de teste'})))
 if(p.endsWith('/search_works'))return send(books)
 if(p.endsWith('/profiles'))return send({id:owner,username:'qa_writer',display_name:'Autor fictício',role:'USER',status:'ACTIVE'})
 if(p.endsWith('/platform_stats'))return send({works:12,users:12,fandoms:1,words:20000})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send({})
 return send([])
})
;(async()=>{
 let browser,fixture,app
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);origin=fixture.origin;browser=await engine.launch()
  const results=[];if(output)fs.mkdirSync(output,{recursive:true})
  for(const route of ['/feed','/explore'])for(const width of [390,1366])for(const theme of ['light','dark']){
   counts={};const prefetches=[]
   const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block',...fixture.context})
   await engine.isolateMockNetwork(ctx);await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&(r.request().headers()['next-router-prefetch']||u.searchParams.has('_rsc')))prefetches.push(u.pathname);return engine.routeLocalFixture(r,fixture,db)})
   const p=await ctx.newPage();await p.goto(origin+route);await p.locator('.work-card').last().waitFor();await p.waitForTimeout(850)
   const initial={auth:counts.user||0,feed:counts.discovery_feed||0,search:counts.search_works||0,prefetches:[...prefetches]}
   const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,works:document.querySelectorAll('.work-card').length}))
   eq(layout.works,12);eq(layout.scroll<=width+1,true);eq(route==='/feed'?initial.feed:initial.search,1);eq(initial.prefetches.length,0);eq(initial.auth<=3,true)
   if(output)await p.screenshot({path:path.join(output,route.slice(1)+'-'+theme+'-'+width+'-initial.png')})
   await p.locator('.work-card').last().scrollIntoViewIfNeeded();await p.waitForTimeout(750)
   const scrolled={auth:counts.user||0,prefetches:[...prefetches]}
   eq(scrolled.prefetches.length,0);eq(scrolled.auth,initial.auth)
   if(output)await p.screenshot({path:path.join(output,route.slice(1)+'-'+theme+'-'+width+'-last.png')})
   await p.locator('.work-card').last().getByRole('link',{name:'Autor de teste 12'}).click()
   await p.waitForURL('**/users/autorqa12');eq(new URL(p.url()).pathname,'/users/autorqa12')
   await p.goto(origin+route);await p.locator('.work-card').first().waitFor()
   await p.locator('.work-card').first().getByRole('button',{name:'Abrir História fictícia 1',exact:true}).click()
   await p.waitForURL('**/works/'+books[0].id);eq(new URL(p.url()).pathname,'/works/'+books[0].id)
   results.push({engine:engine.name,route,width,theme,initial,scrolled,layout});await ctx.close()
  }
  if(output)fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({checks,results},null,2))
  console.log(JSON.stringify({checks,results},null,2))
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
