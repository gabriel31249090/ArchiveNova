/** Synthetic, local-only visual fixture. No runtime code, external assets, or real data. */
const { chromium }=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..'),origin=('http://127.0.0.1:'+Number(process.env.NOVA_QA_APP_PORT||3498)),db=('http://127.0.0.1:'+Number(process.env.NOVA_QA_DB_PORT||3499)),id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const titles=['A cidade entre as estrelas','O jardim das cartas perdidas','A very long fictional title that checks how an editorial book card wraps on a narrow screen','A biblioteca da alvorada','O último inverno','Cartas para o mar','A luz do observatório','A memória do silêncio']
const books=titles.map((title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:id,title,author_username:'autorqa',author_display_name:'Autor de teste QA',summary:'Ficção sintética para avaliar o layout e a leitura. Os personagens e dados desta obra são exclusivamente de demonstração.',rating:i===2?'TEEN':'GENERAL',status:'COMPLETE',visibility:'PUBLIC',language:'pt-BR',fandoms:['Original'],tags:['Fantasia','Mistério'],word_count:2300+i*100,chapter_count:i+1,kudos_count:2+i,hits_count:14+i,bookmarks_count:1,comments_count:0,total_count:titles.length,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}))
const fans=[{id:'a-fan',name:'Fantasia QA',slug:'fantasia-qa',work_count:4,total_words:9000},{id:'b-fan',name:'Ficção científica QA',slug:'ficcao-qa',work_count:2,total_words:6300},{id:'c-fan',name:'Original',slug:'original',work_count:2,total_words:4100}]
const recs=items=>items.map(w=>({work:w,reason:'Recomendação de demonstração QA',reason_code:'discovery'}))
let checks=0,queries=[],bookmarks=new Set([books[1].id]),reading=books.map((b,i)=>({...b,library_state:i%2?'FAVORITE':'READING',progress:31,last_chapter_id:'cccccccc-cccc-4ccc-accc-cccccccccccc'})),follow=false,updated=null;const self={id,username:'qa',display_name:'Leitor QA',bio:'Texto original de teste, não traduzir.',created_at:new Date(0).toISOString(),role:'USER',favorite_fandoms:['Fantasia','Mistério'],location:'Brasil'}
const eq=(a,b,m)=>{assert.equal(a,b,m);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,actor=req.headers.authorization?.includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD,DELETE');res.setHeader('Content-Type','application/json')
 const out=(v,s=200)=>{res.statusCode=s;res.end(JSON.stringify(v))}
 if(req.method==='OPTIONS')return out({})
 let raw='';for await(const c of req)raw+=c;let args={};try{args=JSON.parse(raw)}catch{}
 if(p==='/auth/v1/user')return actor?out(user):out({},401)
 if(p==='/rest/v1/profiles')return out({id,username:'qa',display_name:'Leitor QA',role:'USER',status:'ACTIVE'})
 if(p.endsWith('/my_library'))return out({entries:reading,bookmarks:books.filter(b=>bookmarks.has(b.id)),history:[reading[0]],shelves:[{id:'shelf-qa',name:'Coleção QA',count:3,visibility:'PRIVATE'}]})
 if(p.endsWith('/set_library_state')){reading=reading.map(b=>b.id===args.target_work?{...b,library_state:args.next_state}:b);return out(true)}
 if(p.endsWith('/remove_from_library')){reading=reading.filter(b=>b.id!==args.target_work);return out(true)}
 if(p.endsWith('/bookmarks')&&req.method==='DELETE'){bookmarks.clear();return out([])}
 if(p.endsWith('/get_public_profile')){const isSelf=args.profile_username==='qa';return out({profile:{...self,...(isSelf?{}:{id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',username:'autorqa',display_name:'Autor QA'})},stats:{works:8,words:24000,hits:300,kudos:42,followers:7+(follow?1:0),following:3},viewer:{is_self:isSelf,following:follow,blocked:false},works:books,featured_work:books[0],series:[{id:'series-qa',title:'Série de teste',summary:'Texto original.',work_count:2}],collections:[]})}
 if(p.endsWith('/profile_contribution_calendar'))return out([])
 if(p.endsWith('/community_posts'))return out([{id:'post-qa',body:'Post de teste',image_urls:[],likes_count:2,comments_count:1,created_at:new Date(0).toISOString()}])
 if(p.endsWith('/creator_support_profiles'))return out({enabled:true})
 if(p.endsWith('/toggle_user_subscription')){follow=!follow;return out(follow)}
 if(p.endsWith('/nova_get_my_profile_settings'))return out({...self,...(updated?{display_name:updated.next_display_name,bio:updated.next_bio}:{})})
 if(p.endsWith('/public_work_cards'))return out(books)
 if(p.endsWith('/update_profile_v2')){updated=args;return out(true)}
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
 await new Promise(ok=>stub.listen(Number(process.env.NOVA_QA_DB_PORT||3499),'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(Number(process.env.NOVA_QA_APP_PORT||3498))],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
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
   for(const [route,name,selector] of [['/library','library','.library-hero'],['/users/autorqa','profile','.profile-hero'],['/settings/profile','settings','.profile-settings-fields-v47']]){
    await p.goto(origin+route);await p.locator(selector).waitFor();if(phase==='after')eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name+' overflow');else console.log('baseline width',name,await p.evaluate(()=>document.documentElement.scrollWidth),width);await screenshot(name)
    if(name!=='settings'){await p.locator('.nova-bookshelf').first().scrollIntoViewIfNeeded();await screenshot(name+'-shelf');}
   }
   if(phase==='after'){
    const overflow=async name=>eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name)
    await p.goto(origin+'/library');await p.locator('.library-hero').waitFor()
    eq(await p.locator('.library-summary strong').first().innerText(),'8','real library count')
    await p.getByRole('button',{name:'Favorites',exact:true}).click();eq(await p.getByRole('button',{name:'Favorites',exact:true}).getAttribute('aria-pressed'),'true','favorites selected')
    eq(await p.locator('.nova-shelf-link').count(),4,'favorites count')
    await p.getByRole('button',{name:'All',exact:true}).click()
    const spine=p.locator('.nova-shelf-link').first();const first=await spine.getAttribute('aria-label')
    await spine.focus();await p.locator('.nova-shelf-preview-title').waitFor()
    eq(await p.locator('.nova-shelf-preview-title').innerText(),first,'keyboard-selected work')
    eq(await spine.evaluate(e=>getComputedStyle(e).outlineStyle!=='none'),true,'keyboard focus')
    await p.getByRole('button',{name:'See back cover',exact:true}).click()
    eq(await p.locator('.nova-shelf-preview-stand').getAttribute('data-inspect-angle'),'180','back cover')
    await p.getByRole('slider',{name:'Rotate book 360 degrees'}).focus();await p.keyboard.press('ArrowRight')
    eq(await p.locator('.nova-shelf-preview-stand').getAttribute('data-inspect-angle'),'181','keyboard rotation')
    eq(await p.getByRole('link',{name:'Open work',exact:true}).getAttribute('href'),'/works/'+books[0].id+'?chapter=cccccccc-cccc-4ccc-accc-cccccccccccc','actual continue route')
    await screenshot('library-inspection');await overflow('inspection overflow')
    const motion=await p.locator('.nova-shelf-preview-model').evaluate(e=>getComputedStyle(e).animationName)
    eq(motion,'none','reduced motion')
    await p.getByRole('button',{name:'Organize bookshelf',exact:true}).click()
    await p.getByRole('button',{name:'Move '+first+' forward',exact:true}).click()
    eq(await p.locator('.nova-shelf-link').nth(1).getAttribute('aria-label'),first,'keyboard reorder')
    if(width===1366){const slots=p.locator('.nova-shelf-slot');const dragTitle=await slots.nth(2).locator('.nova-shelf-link').getAttribute('aria-label');await slots.nth(2).dragTo(slots.nth(3));eq(await slots.nth(3).locator('.nova-shelf-link').getAttribute('aria-label'),dragTitle,'drag reorder')}
    await p.getByRole('button',{name:'Finish organizing',exact:true}).click()
    await p.reload();await p.locator('.nova-shelf-link').first().waitFor()
    eq(await p.locator('.nova-shelf-link').nth(1).getAttribute('aria-label'),first,'saved local order')
    await p.locator('.library-catalog-drawer summary').click()
    const select=p.locator('.library-work-card select').first()
    await select.selectOption('COMPLETED');await p.waitForFunction(()=>document.querySelector('.library-summary article:nth-child(3) strong')?.textContent==='1')
    eq(reading[0].library_state,'COMPLETED','change state sent to stub')
    eq(await p.locator('a[href="/shelves/shelf-qa"]').innerText().then(v=>v.includes('private')),true,'private shelf visibility preserved')
    if(width===1366){await p.getByRole('button',{name:'Saved',exact:true}).click();await p.locator('.library-work-card').waitFor({state:'visible'});await p.getByRole('button',{name:'Remove from saved',exact:true}).click();await p.locator('.library-empty').waitFor();eq(bookmarks.size,0,'remove saved RPC');bookmarks.add(books[1].id)}
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click()
    await p.getByRole('button',{name:'Favoritas',exact:true}).waitFor();await overflow('PT library')
    eq(await p.locator('html').getAttribute('lang'),'pt-BR','locale persists')
    await p.getByRole('button',{name:'English',exact:true}).click()
    await p.goto(origin+'/users/autorqa');await p.locator('.profile-identity h1').waitFor()
    eq(await p.locator('.profile-bio').innerText(),self.bio,'author text untouched')
    const toggle=p.getByRole('button',{name:'Follow author',exact:true});await toggle.click();await p.getByRole('button',{name:'Following',exact:true}).waitFor();eq(follow,true,'follow state')
    await p.getByRole('button',{name:'Following',exact:true}).click();await toggle.waitFor();eq(follow,false,'unfollow state')
    await p.locator('.profile-catalog summary').click();eq(await p.locator('.profile-work-card').count(),8,'catalog remains available');await overflow('catalog overflow')
    await p.goto(origin+'/users/qa');await p.locator('.profile-identity h1').waitFor()
    eq(await p.getByRole('link',{name:'Edit profile',exact:true}).getAttribute('href'),'/settings/profile','own edit destination')
    eq(await p.getByRole('button',{name:'Organize bookshelf',exact:true}).count(),1,'own public shelf editable')
    await p.goto(origin+'/settings/profile');await p.locator('.profile-settings-fields-v47').waitFor()
    const name=p.getByRole('textbox',{name:/Display name/});await name.fill('Leitor QA revisado')
    eq(await p.locator('.profile-settings-preview-v47>strong').innerText(),'Leitor QA revisado','live profile preview')
    await p.getByRole('button',{name:'Save profile',exact:true}).click();await p.getByText('Profile updated.',{exact:true}).waitFor();eq(updated.next_display_name,'Leitor QA revisado','save profile API')
    eq(updated.next_bio,self.bio,'bio not changed')
    await screenshot('settings-edit');eq(err.length,0,'page errors')
    reading=books.map((b,i)=>({...b,library_state:i%2?'FAVORITE':'READING',progress:31,last_chapter_id:'cccccccc-cccc-4ccc-accc-cccccccccccc'}));updated=null
   }
   await ctx.close();console.log('PASS',phase,width,theme,checks)
  }
  console.log('Assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
