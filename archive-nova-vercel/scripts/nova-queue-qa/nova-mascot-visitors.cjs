const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const axe=require('axe-core'),sharp=require('sharp')
const origin='http://127.0.0.1:3179',db='http://127.0.0.1:3119',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',author='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const titles=['Cartas ao céu','O jardim de vidro','Notas de uma viagem','A biblioteca da lua','Marés silenciosas','O último farol','Contos de primavera','Papel e tinta','Diário de inverno','Estrelas de papel','O bosque do fim','Três mundos','Um título extremamente longo que continua por diversas palavras para testar a quebra de linhas e o layout','Livro sem métricas','A vida das pedras','Entre capítulos']
const book=(title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:author,title,author_username:'autorqa',author_display_name:'Autor QA',summary:'Texto de exemplo fictício.',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:['Original'],tags:[],word_count:i===13?0:500*Math.pow(1.6,i),chapter_count:i===13?0:i+1,library_state:i%2?'TO_READ':'FAVORITE',progress:i===0?25:0,last_chapter_id:i===0?'cccccccc-cccc-4ccc-accc-cccccccccccc':null,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0})
const books=titles.map(book);const manifestEnabled=process.env.NOVA_TEST_COVER_MANIFEST==='true';let checks=0,mode='full',homeState='guest'
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(!req.headers.authorization?.includes(token)){res.statusCode=401;res.end('{}');return}res.end(JSON.stringify(user));return}
 const chosen=mode==='empty'?[]:mode==='one'?books.slice(0,1):books
 if(p.endsWith('/work_cover_assets')){res.end(JSON.stringify(manifestEnabled&&chosen.length?['front','back','spine'].map(face=>({work_id:books[0].id,face,spine_color:'#55364d'})):[]));return}
 if(p.endsWith('/my_library')){res.end(JSON.stringify({entries:chosen,history:chosen.slice(0,2),shelves:[]}));return}
 if(p.endsWith('/personalized_home')){
  if(homeState==='error'){res.statusCode=503;res.end(JSON.stringify({message:'QA unavailable'}));return}
  const result=JSON.stringify({recent:chosen.map(work=>({work,reason:'Recentemente publicada'})),stats:{works:16,users:2,fandoms:1,words:50000},viewer:{authenticated:homeState==='member',library_count:7,unread_notifications:2}})
  if(homeState==='slow')setTimeout(()=>res.end(result),1600);else res.end(result);return
 }
 if(p.endsWith('/get_public_profile')){res.end(JSON.stringify({profile:{id:author,username:'autorqa',display_name:'Autor QA',created_at:new Date(0).toISOString()},stats:{works:chosen.length,words:50000,hits:0,kudos:0,followers:0},viewer:{is_self:false,following:false,blocked:false},works:chosen}));return}
 if(p.endsWith('/public_feature_flags')||p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})

async function makePage(browser,route,random,width=390,motion='no-preference',options={}){
 const ctx=await browser.newContext({viewport:{width,height:width<500?850:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:motion})
 await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
 await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 await ctx.addInitScript(({random,options})=>{
  Math.random=()=>random
  const timer=window.setTimeout.bind(window)
  window.setTimeout=(fn,ms,...args)=>timer(fn,ms===12000?2000:ms,...args)
  const value={palette:'classic',background:'default',effects:'full',frame:'archive',surprises:true,...options}
  localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify(value));localStorage.setItem('archiveNovaAppearance:v1:account:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',JSON.stringify(value))
 },{random,options})
 const p=await ctx.newPage(),net=[],errors=[];p.on('request',r=>net.push(r.url()));p.on('pageerror',e=>errors.push(e.message))
 await p.goto(origin+route)
 return {ctx,p,net,errors}
}
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3179'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const screenshots=process.env.NOVA_QA_SCREENSHOTS
  if(screenshots)mkdirSync(screenshots,{recursive:true})
  const flagOff=process.env.NOVA_QA_FLAG_OFF==='1'
  if(flagOff){for(const route of ['/','/home','/library','/users/autorqa','/does-not-exist-qa']){const {ctx,p,net}=await makePage(browser,route,.12);eq(await p.locator('.nova-surprise-with-mascot,.nova-mascot-lost,.nova-mascot-teaser').count(),0);eq(net.some(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),false);await ctx.close()}return}
  for(const [route,location,random,kind,width] of [['/','landing',.16,'bow',1366],['/','landing',.12,'wave',1366],['/home','home-teaser',.02,'delight',390],['/library','shelf',.09,'sleepy',390],['/library','shelf',.02,'read-context',320],['/library','shelf',.16,'retrieve',390],['/home','home-teaser',.07,'idle-free',1366],['/home','home-teaser',.16,'run-circle',390],['/home','home-teaser',.11,'jump',390],['/users/autorqa','author-shelf',.12,'recommend',320],['/does-not-exist-qa','lost',.02,'lost',390]]){
   const {ctx,p,net,errors}=await makePage(browser,route,random,width)
   const slot=p.locator('.nova-surprise-'+location);await slot.waitFor();eq(net.some(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),false);
   await slot.scrollIntoViewIfNeeded()
   try{await p.waitForFunction(({location,kind})=>{const e=document.querySelector('.nova-surprise-'+location);return e?.dataset.surprise==='mascot-'+kind&&e.dataset.ready==='true'},{location,kind},{timeout:12000})}catch(e){console.error(route,location,kind,await p.locator('.nova-surprise-slot').evaluateAll(els=>els.map(el=>({class:el.className,data:el.dataset.surprise,ready:el.dataset.ready,rect:el.getBoundingClientRect().toJSON()}))),await p.evaluate(()=>localStorage.getItem('archiveNovaSurprise:last:v1')),net.filter(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),errors);throw e}
   const sprite=slot.locator('img.nova-surprise-mascot')
   eq(await sprite.evaluate(el=>el.naturalWidth),224);eq(await sprite.evaluate(el=>el.naturalHeight),224)
   eq(await net.filter(u=>u.endsWith('/visit-'+kind+'.webp')).length,1)
   eq(net.some(u=>u.endsWith('.glb')),false)
   eq(await slot.evaluate(e=>getComputedStyle(e).pointerEvents),'none')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(location==='home-teaser')eq(await p.locator('.nova-mascot-compact .nova-mascot-poster').evaluate(el=>getComputedStyle(el).opacity),'0')
   if((location==='shelf'||location==='author-shelf'))eq(await p.locator('.nova-shelf-placeholder-star').evaluate(el=>getComputedStyle(el).opacity),'0')
   await p.waitForTimeout(350)
   const a=await slot.screenshot();await p.waitForTimeout(450);const b=await slot.screenshot();eq(a.equals(b),false)
   if(screenshots){await p.screenshot({path:screenshots+'/'+location+'-'+width+'-'+kind+'.png'})}
   if((location==='shelf'||location==='author-shelf')){await p.locator('.nova-shelf-link').first().focus();await p.waitForFunction(location=>!document.querySelector('.nova-surprise-'+location),location);eq(await p.locator('.nova-shelf-preview-title').textContent(),books[0].title)}
   else{await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(location=>document.querySelector('.nova-surprise-'+location)?.dataset.surprise==='none',location);eq(await slot.locator('img').count(),0);if(location==='home-teaser')eq(await p.locator('.nova-mascot-poster').evaluate(el=>getComputedStyle(el).opacity),'1')}
   eq(errors.length,0);await ctx.close()
  }
  for(const [motion,opts] of [['reduce',{}],['no-preference',{surprises:false}],['no-preference',{effects:'off'}]]){
   const {ctx,p,net}=await makePage(browser,'/users/autorqa',.02,390,motion,opts);await p.locator('.nova-surprise-author-shelf').scrollIntoViewIfNeeded();await p.waitForTimeout(2500);eq(net.some(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),false);eq(await p.locator('.nova-surprise-author-shelf').getAttribute('data-surprise'),'none');await ctx.close()
  }
  const {ctx,p,net}=await makePage(browser,'/does-not-exist-qa',.02,390);eq(await p.locator('.nova-mascot-lost').count(),1);eq(net.some(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),false);eq(await p.getByRole('link',{name:'Voltar ao início'}).getAttribute('href'),'/home');if(screenshots)await p.screenshot({path:screenshots+'/not-found-390.png'});await ctx.close()
  for(const [state,width] of [['guest',320],['member',390],['error',390],['slow',390],['guest',1366]]){
   homeState=state
   const {ctx,p}=await makePage(browser,'/home',.9,width,'reduce');const pulse=p.locator('.home-v47-pulse');await pulse.waitFor()
   eq(await pulse.locator(':scope>div').count(),4)
   if(state==='slow'){eq(await pulse.getAttribute('aria-busy'),'true');eq(await pulse.locator('strong').allTextContents().then(v=>v.every(x=>x==='—')),true)}
   await p.waitForFunction(()=>document.querySelector('.home-v47-pulse')?.getAttribute('aria-busy')==='false')
   if(state==='error'){eq(await pulse.locator('strong').allTextContents().then(v=>v.every(x=>x==='—')),true);eq(await p.getByRole('button',{name:'Tentar novamente'}).count(),1)}
   else{eq(await pulse.locator('strong').first().textContent(),'16');eq(await pulse.locator('strong').last().textContent(),state==='member'?'7':'1');eq(await pulse.locator('span').last().textContent(),state==='member'?'SUA BIBLIOTECA':'FANDOMS')}
   const links=p.locator('.home-v47-actions>a');eq(await links.count(),4)
   eq(await links.nth(0).getAttribute('href'),'/explore');eq(await links.nth(1).getAttribute('href'),'/feed');eq(await links.nth(2).getAttribute('href'),'/write')
   eq(await links.nth(3).getAttribute('href'),'https://rootapp.gg/ADNQAZLMigqxWBVOItKl-g')
   eq(await links.nth(3).getAttribute('target'),'_blank');eq(await links.nth(3).getAttribute('rel'),'noopener noreferrer')
   eq(await links.evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width<500){const a=await links.nth(1).boundingBox(),b=await links.nth(2).boundingBox();eq(Math.abs(a.y-b.y)<=1,true)}
   if(screenshots&&['guest','member','error'].includes(state))await p.screenshot({path:screenshots+'/home-'+state+'-'+width+'.png'})
   await ctx.close()
  }
  for(const width of [320,390,1366]){
   const {ctx,p,net,errors}=await makePage(browser,'/mascot',.9,width)
   const collection=p.locator('.nova-mascot-scenes');await collection.waitFor()
   await collection.scrollIntoViewIfNeeded()
   eq(await collection.locator('.nova-mascot-scene-choices>button').count(),21)
   // Real Tab traversal: fixed header/dock must not obscure focused controls.
   const choices=collection.locator('.nova-mascot-scene-choices>button')
   await choices.first().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
   await choices.first().focus()
   const focusHit=()=>{const b=document.activeElement;if(!b?.closest('.nova-mascot-scenes'))return false;const r=b.getBoundingClientRect();return r.height>=44&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}
   for(let j=0;j<21;j++){
    if(j)await p.keyboard.press('Tab')
    await p.waitForFunction(focusHit)
    eq(await choices.nth(j).evaluate(el=>el===document.activeElement),true)
    eq(await p.evaluate(focusHit),true)
   }
   eq(net.some(u=>u.includes('.glb')),false)
   eq(net.some(u=>/\/(?:visit|sticker)-[^/]+(?<!-poster)\.webp$/.test(u)),false)
   const preview=collection.locator('.nova-mascot-scene-preview')
   const play=preview.getByRole('button',{name:'Reproduzir animação'})
   await preview.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
   await collection.getByRole('button',{name:'Bravo',exact:true}).click()
   await preview.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
   eq(await preview.locator('img').getAttribute('src'),'/nova-mascot/sticker-angry-poster.webp')
   // The fixed header and bottom dock are real UI. Center the preview and
   // require pointer hit-testing before clicking instead of bypassing them.
   await p.waitForFunction(()=>{const b=document.querySelector('.nova-mascot-scene-preview button');if(!b||b.disabled)return false;const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})
   eq(await play.isEnabled(),true)
   await play.click()
   await preview.locator('img[src="/nova-mascot/sticker-angry.webp"]').waitFor()
   await p.waitForTimeout(250)
   const first=await preview.locator('img').screenshot();await p.waitForTimeout(350);const second=await preview.locator('img').screenshot();eq(first.equals(second),false)
   await p.emulateMedia({reducedMotion:'reduce'})
   await preview.locator('img[src="/nova-mascot/sticker-angry-poster.webp"]').waitFor()
   eq(await play.isDisabled(),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(errors.length,0)
   if(screenshots){await collection.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/gallery-'+width+'.png'})}
   await p.emulateMedia({reducedMotion:'no-preference'})
   for(const [label,url] of [['Escrevendo','writing-note'],['Consulta','paper-note'],['Corridinha','run-circle'],['Sentadinho','sit-perch'],['Passeio','walk']]){
    await collection.getByRole('button',{name:label,exact:true}).click()
    await preview.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await p.waitForFunction(path=>document.querySelector('.nova-mascot-scene-preview img')?.getAttribute('src')===path&&document.querySelector('.nova-mascot-scene-preview img')?.naturalWidth===224,'/nova-mascot/visit-'+url+'-poster.webp')
    eq(await preview.locator('img').evaluate(e=>e.naturalWidth),224)
    // The fixed header and bottom dock are real UI. Center the preview and
   // require pointer hit-testing before clicking instead of bypassing them.
   await p.waitForFunction(()=>{const b=document.querySelector('.nova-mascot-scene-preview button');if(!b||b.disabled)return false;const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})
   eq(await play.isEnabled(),true)
   await play.click()
    await preview.locator('img[src="/nova-mascot/visit-'+url+'.webp"]').waitFor()
    eq(await preview.locator('img').getAttribute('src'),'/nova-mascot/visit-'+url+'.webp')
    await p.emulateMedia({reducedMotion:'reduce'})
    await preview.locator('img[src="/nova-mascot/visit-'+url+'-poster.webp"]').waitFor()
    await p.emulateMedia({reducedMotion:'no-preference'})
   }
   await ctx.close()
  }
  homeState='guest'
  for(const route of ['/write','/works/'+books[0].id]){const {ctx,p,net}=await makePage(browser,route,.02);eq(await p.locator('.nova-surprise-slot').count(),0);eq(net.some(u=>u.includes('/visit-')&&!u.includes('-poster.webp')),false);await ctx.close()}
 }finally{await browser?.close();app.kill();stub.close();console.log('Mascot visitor browser assertions:',checks)}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
