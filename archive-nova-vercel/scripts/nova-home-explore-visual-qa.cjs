/** Synthetic, local-only visual fixture. No runtime code, external assets, or real data. */
const { chromium }=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:3398',db='http://127.0.0.1:3399',id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const titles=['A cidade entre as estrelas','O jardim das cartas perdidas','A very long fictional title that checks how an editorial book card wraps on a narrow screen','A biblioteca da alvorada','O último inverno','Cartas para o mar','A luz do observatório','A memória do silêncio']
const books=titles.map((title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:id,title,author_username:'autorqa',author_display_name:'Autor de teste QA',summary:'Ficção sintética para avaliar o layout e a leitura. Os personagens e dados desta obra são exclusivamente de demonstração.',rating:i===2?'TEEN':'GENERAL',status:'COMPLETE',visibility:'PUBLIC',language:'pt-BR',fandoms:['Original'],tags:['Fantasia','Mistério'],word_count:2300+i*100,chapter_count:i+1,kudos_count:2+i,hits_count:14+i,bookmarks_count:1,comments_count:0,total_count:titles.length,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}))
const fans=[{id:'a-fan',name:'Fantasia QA',slug:'fantasia-qa',work_count:4,total_words:9000},{id:'b-fan',name:'Ficção científica QA',slug:'ficcao-qa',work_count:2,total_words:6300},{id:'c-fan',name:'Original',slug:'original',work_count:2,total_words:4100}]
const recs=items=>items.map(w=>({work:w,reason:'Recomendação de demonstração QA',reason_code:'discovery'}))
let checks=0,queries=[],bookmarks=new Set()
const eq=(a,b,m)=>{assert.equal(a,b,m);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,actor=req.headers.authorization?.includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 const out=(v,s=200)=>{res.statusCode=s;res.end(JSON.stringify(v))}
 if(req.method==='OPTIONS')return out({})
 let raw='';for await(const c of req)raw+=c;let args={};try{args=JSON.parse(raw)}catch{}
 if(p==='/auth/v1/user')return actor?out(user):out({},401)
 if(p==='/rest/v1/profiles')return out({id,username:'qa',display_name:'Leitor QA',role:'USER',status:'ACTIVE'})
 if(p.endsWith('/personalized_home'))return out({viewer:{authenticated:!!actor,library_count:2,unread_notifications:1},stats:{works:8,users:14,words:24000,fandoms:3},continue_reading:actor?[{...books[0],progress:48,last_chapter_id:'cccccccc-cccc-4ccc-accc-cccccccccccc'}]:[],recommended:recs(books.slice(0,3)),following:actor?recs(books.slice(3,5)):[],recent:recs(books.slice(4)),fandoms:fans})
 if(p.endsWith('/search_works')){
  queries.push(args);let found=args.search_text==='nada'?[]:args.fandom_filter?books.slice(0,4):books
  return out(found.map(w=>({...w,total_count:found.length,bookmarked:bookmarks.has(w.id)})))
 }
 if(p.endsWith('/active_fandoms'))return out(fans)
 if(p.endsWith('/public_feature_flags'))return out({discovery_v2:true,personalized_home:true,profile_v2:true,fandom_hubs:true,saved_searches:true})
 if(p.endsWith('/search_suggestions'))return out({works:[books[0]],authors:[],tags:[],fandoms:[]})
 if(p.endsWith('/saved_searches_list'))return out([])
 if(p.endsWith('/toggle_bookmark')){if(!actor)return out({},403);const k=args.target_work;if(bookmarks.has(k)){bookmarks.delete(k);return out(false)}bookmarks.add(k);return out(true)}
 if(p.endsWith('/platform_public_settings'))return out({})
 return out([])
})
;(async()=>{
 await new Promise(ok=>stub.listen(3399,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3398'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']})
  const out=process.env.NOVA_QA_SCREENSHOTS||path.join(root,'../prints');fs.mkdirSync(out,{recursive:true})
  const phase=process.env.NOVA_QA_PHASE||'after'
  for(const width of [320,390,1366])for(const theme of ['light','dark']){
   const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
   await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage(),err=[];p.on('pageerror',e=>err.push(e.message));p.setDefaultTimeout(12000)
   const screenshot=async name=>{await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:path.join(out,name+'-'+width+'-'+theme+'.png')})}
   await p.goto(origin+'/home')
   await p.getByRole('heading',{name:'Your next story starts here.'}).waitFor()
   await p.locator('.home-v47-pulse strong').first().waitFor();await p.waitForFunction(()=>document.querySelector('.home-v47-pulse strong')?.textContent==='8')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'home overflow');eq(await p.locator('html').getAttribute('data-theme'),theme,'active theme')
   eq(await p.locator('.home-v47-pulse strong').first().innerText(),'8','real fixture metric')
   await screenshot('home')
   const reading=p.locator('.continue-reading-card').first();await reading.scrollIntoViewIfNeeded();eq(await reading.getAttribute('href'),'/works/'+books[0].id+'?chapter=cccccccc-cccc-4ccc-accc-cccccccccccc','continue destination')
   await screenshot('home-content')
   await p.goto(origin+'/explore')
   await p.locator('.work-card').first().waitFor()
   eq(await p.locator('.work-card').count(),8,'real fixture cards')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'explore overflow')
   await screenshot('explore')
   if(phase==='after'){
    const search=p.getByRole('searchbox',{name:'Search works, authors, fandoms or tags'})
    if(width<800){const menu=p.getByRole('button',{name:'Open menu',exact:true});await menu.focus();await p.keyboard.press('Enter');await p.getByRole('button',{name:'Close navigation',exact:true}).waitFor();await p.keyboard.press('Escape');eq(await menu.getAttribute('aria-expanded'),'false','keyboard menu dismissal');eq(await menu.evaluate(el=>document.activeElement===el),true,'menu focus restoration')}
    await p.keyboard.press('Control+k');eq(await search.evaluate(el=>document.activeElement===el),true,'keyboard search');eq(await search.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'),true,'focus indicator')
    const filters=p.getByRole('button',{name:/^Filters/});await filters.waitFor()
    if(width<800)eq(await filters.getAttribute('aria-expanded'),'false','mobile filter initially closed')
    if(await filters.getAttribute('aria-expanded')==='false'){await filters.focus();await p.keyboard.press('Enter')}
    const filter=p.locator('.explore-v47-filters')
    await filter.getByRole('combobox',{name:/Rating/}).waitFor()
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'expanded filter overflow')
    await screenshot('explore-filters')
    const select=filter.getByRole('combobox',{name:'Fandom',exact:true});await select.selectOption('fantasia-qa')
    await p.waitForFunction(()=>document.querySelectorAll('.work-card').length===4)
    eq(queries.at(-1).fandom_filter,'fantasia-qa','filter RPC')
    const sort=p.getByRole('button',{name:'Trending',exact:true});await Promise.all([p.waitForResponse(r=>r.url().endsWith('/search_works')&&r.request().postData()?.includes('hot')),sort.click()])
    await p.waitForFunction(()=>document.querySelector('.segmented button.active')?.textContent?.includes('Trending'))
    eq(await sort.getAttribute('aria-pressed'),'true','sort selected semantics');eq(queries.at(-1).sort_mode,'hot','sort RPC')
    await p.getByRole('button',{name:'List',exact:true}).click()
    eq(await p.getByRole('button',{name:'List',exact:true}).getAttribute('aria-pressed'),'true','list selected semantics')
    const count=queries.length;await p.getByRole('button',{name:'3D bookshelf',exact:true}).click();await p.locator('.nova-bookshelf').first().waitFor();eq(queries.length,count,'shelf density without refetch');eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'shelf overflow');await p.getByRole('button',{name:'List',exact:true}).click();await p.locator('.work-card').first().waitFor()
    // Single language control in the top bar remains accessible without opening menu.
    const pt=p.getByRole('button',{name:'Português (Brasil)',exact:true});await pt.click()
    await p.getByRole('searchbox',{name:'Buscar obras, autores, fandoms ou tags'}).waitFor()
    eq(await p.locator('html').getAttribute('lang'),'pt-BR','language switch')
    eq(await p.locator('.work-card h3').first().innerText(),titles[0],'author title untouched')
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'PT overflow')
    await screenshot('explore-pt')
    const motion=await p.locator('.home-v47,.explore-v47').first().evaluate(el=>getComputedStyle(el.querySelector('button')||el).transitionDuration)
    eq(motion==='0s'||parseFloat(motion)<=.01,true,'reduced motion')
    if(width===390){
      const first=p.locator('.work-card').first();await first.getByRole('button',{name:'Adicionar bookmark',exact:true}).click();await first.getByRole('button',{name:'Remover bookmark',exact:true}).waitFor();eq(bookmarks.has(books[0].id),true,'bookmark RPC');await first.getByRole('button',{name:'Remover bookmark',exact:true}).click();await first.getByRole('button',{name:'Adicionar bookmark',exact:true}).waitFor();eq(bookmarks.has(books[0].id),false,'bookmark remove RPC');
      const ptSearch=p.getByRole('searchbox',{name:'Buscar obras, autores, fandoms ou tags'});await ptSearch.fill('nada');await p.getByRole('heading',{name:'Nada encontrado'}).waitFor();eq(await p.locator('.work-card').count(),0,'search empty state');await ptSearch.fill('');await p.locator('.work-card').first().waitFor();eq(await p.locator('.work-card').count(),4,'search restored');
      await Promise.all([p.waitForURL('**/works/'+books[0].id),p.locator('.work-card').first().getByRole('button',{name:'Abrir '+titles[0],exact:true}).click()]);eq(new URL(p.url()).pathname,'/works/'+books[0].id,'open work destination');
    }
   }
   eq(err.length,0,'page errors');await ctx.close()
   console.log('PASS',phase,width,theme,checks)
  }
  if(phase==='after'){
    const guest=await browser.newContext({viewport:{width:390,height:900},colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});await guest.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await guest.newPage();await p.goto(origin+'/home');await p.getByRole('heading',{name:'Find your next story.'}).waitFor();await p.waitForFunction(()=>document.querySelector('.home-v47-pulse strong')?.textContent==='8');eq(await p.locator('.continue-reading-card').count(),0,'guest does not see private continuation');eq(await p.locator('.work-card').count()>0,true,'guest public works');eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'guest overflow');await p.screenshot({path:path.join(out,'home-guest-390-light.png')});await guest.close();
  }
  console.log('Assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
