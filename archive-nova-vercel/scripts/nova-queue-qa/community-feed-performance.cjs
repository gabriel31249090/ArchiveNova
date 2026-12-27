/** Normal local navigation with fictional posts and images; no external traffic. */
const engine=require('./browser-engine.cjs')
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'../..'),db=('http://127.0.0.1:'+Number(process.env.NOVA_QA_DB_PORT||3119)),owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const observe=process.argv.includes('--observe'),output=process.env.NOVA_QA_SCREENSHOTS
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const uuid=n=>'bbbbbbbb-bbbb-4bbb-bbbb-'+String(n).padStart(12,'0')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')
let counts={},checks=0,origin=('http://127.0.0.1:'+Number(process.env.NOVA_QA_APP_PORT||3109))
const eq=(a,b)=>{if(!observe){assert.equal(a,b);checks++}}
const rows=Array.from({length:12},(_,i)=>({id:uuid(i+1),author_id:owner,author_username:'qa_writer',author_display_name:'Autora fictícia',body:'Post fictício '+(i+1)+'\nUma história nova, com imagens e comentários.',visibility:'PUBLIC',comments_enabled:true,created_at:new Date(0).toISOString(),image_urls:Array.from({length:1+i%4},(_,j)=>'/api/post-media/'+owner+'/'+uuid(100+i*4+j)+'.png'),likes_count:5,comments_count:2}))
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const key=p.split('/').pop();counts[key]=(counts[key]||0)+1
 if(p.endsWith('/auth/v1/user')){res.end(JSON.stringify(user));return}
 if(p.endsWith('/community_post_feed')){res.end(JSON.stringify(rows));return}
 if(p.endsWith('/discovery_feed')){res.end(JSON.stringify(Array.from({length:6},(_,i)=>({work:{id:uuid(200+i),creator_id:owner,title:'Obra fictícia '+(i+1),summary:'Resumo sintético de demonstração.',author_username:'qa_writer',author_display_name:'Autora fictícia',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',language:'pt-BR',fandoms:['Original'],tags:['Fantasia'],word_count:2000+i,chapter_count:2,kudos_count:3,bookmarks_count:0,comments_count:1,hits_count:5},reason:'Motivo fictício preservado'}))));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify({id:owner,username:'qa_writer',display_name:'Autora fictícia',role:'USER',status:'ACTIVE'}));return}
 if(p.endsWith('/post_comments')){res.end('[]');return}
 res.end('[]')
})
;(async()=>{
 let browser,fixture,app
 try{
  await new Promise(ok=>stub.listen(Number(process.env.NOVA_QA_DB_PORT||3119),'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(Number(process.env.NOVA_QA_APP_PORT||3109))],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(Number(process.env.NOVA_QA_APP_PORT||3109));origin=fixture.origin;browser=await engine.launch()
  const results=[]
  if(output)fs.mkdirSync(output,{recursive:true})
  for(const width of [320,390,768,1366]) for(const theme of ['light','dark']){
   counts={};const requested=new Set(),prefetches=[]
   const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block',...fixture.context})
   await engine.isolateMockNetwork(ctx)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')},theme)
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&(r.request().headers()['next-router-prefetch']||u.searchParams.has('_rsc')))prefetches.push(u.pathname);if(u.origin===origin&&u.pathname.startsWith('/api/post-media/')){requested.add(u.pathname);return r.fulfill({status:200,contentType:'image/png',body:png})}return engine.routeLocalFixture(r,fixture,db)})
   const p=await ctx.newPage();await p.goto(origin+'/posts');await p.locator('.community-post').last().waitFor();await p.waitForTimeout(650)
   const initial={feed:counts.community_post_feed||0,auth:counts.user||0,profiles:counts.profiles||0,images:requested.size,prefetches:[...prefetches]}
   eq(await p.locator('.post-composer-avatar').innerText(),'A');eq(await p.locator('.post-composer-avatar').getAttribute('aria-hidden'),'true');eq(initial.profiles,1)
   const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,posts:document.querySelectorAll('.community-post').length,images:document.querySelectorAll('.post-image-grid img').length,nodes:document.querySelectorAll('*').length}))
   eq(await p.getByRole('heading',{name:'Publicações da comunidade'}).count(),1);eq(await p.getByRole('textbox',{name:'Texto da publicação'}).count(),1);eq(await p.locator('.community-tabs button').first().getAttribute('aria-pressed'),'true');eq(layout.posts,12);eq(layout.images,30);eq(layout.scroll<=width+1,true);eq(initial.feed,1);eq(initial.images<30,true);eq(initial.auth<=3,true);eq(initial.prefetches.length,0)
   if(output)await p.screenshot({path:path.join(output,theme+'-'+width+'-initial.png')})
   const before=counts.community_post_feed||0
   await p.getByRole('button',{name:'Recentes',exact:true}).click();await p.locator('.community-post').last().waitFor();await p.waitForTimeout(550)
   const switched={feed:(counts.community_post_feed||0)-before,auth:counts.user||0,images:requested.size,prefetches:[...prefetches]};eq(await p.getByRole('button',{name:'Recentes',exact:true}).getAttribute('aria-pressed'),'true');eq(switched.feed,1);eq(switched.auth-initial.auth,1);eq(switched.prefetches.length,0)
   await p.locator('.community-post').last().scrollIntoViewIfNeeded();await p.waitForTimeout(550)
   const last=await p.locator('.community-post').last().evaluate(el=>({bounds:el.getBoundingClientRect().width,images:[...el.querySelectorAll('img')].filter(x=>x.complete&&x.naturalWidth).length}))
   eq(last.images,4);eq(last.bounds<=width,true)
   if(output)await p.screenshot({path:path.join(output,theme+'-'+width+'-last.png')})
   const lastImageCount=requested.size
   await p.locator('.community-post').last().getByRole('button',{name:'Comentários da publicação'}).click()
   await p.locator('.community-post').last().locator('.post-comments-panel').waitFor()
   eq(counts.post_comments,1)
   await p.locator('.community-post').last().getByRole('button',{name:'Comentários da publicação'}).click()
   eq(await p.locator('.post-comments-panel').count(),0)
   await p.locator('.community-post').last().getByRole('link',{name:'Autora fictícia'}).click()
   await p.waitForURL('**/users/qa_writer')
   eq(new URL(p.url()).pathname,'/users/qa_writer')
   await p.goto(origin+'/feed');await p.locator('.discovery-item').last().waitFor();
   eq(await p.locator('.discovery-item').count(),6);eq((await p.locator('.recommendation-reason').first().innerText()).includes('Motivo fictício preservado'),true);
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   const recent=p.getByRole('button',{name:'Recém-publicadas',exact:true});await recent.click();await p.locator('.discovery-item').last().waitFor();
   eq(await recent.getAttribute('aria-pressed'),'true');
   if(output)await p.screenshot({path:path.join(output,theme+'-'+width+'-discovery.png')})
   results.push({engine:engine.name,width,theme,initial,switched,layout,last,uniqueImages:lastImageCount});await ctx.close()
  }
  if(output)fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({checks,results},null,2))
  console.log(JSON.stringify({checks,results},null,2))
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
