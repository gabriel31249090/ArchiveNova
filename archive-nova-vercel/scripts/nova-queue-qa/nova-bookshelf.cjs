const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const axe=require('axe-core'),sharp=require('sharp')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',author='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const titles=['Cartas ao céu','O jardim de vidro','Notas de uma viagem','A biblioteca da lua','Marés silenciosas','O último farol','Contos de primavera','Papel e tinta','Diário de inverno','Estrelas de papel','O bosque do fim','Três mundos','Um título extremamente longo que continua por diversas palavras para testar a quebra de linhas e o layout','Livro sem métricas','A vida das pedras','Entre capítulos']
const book=(title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:author,title,author_username:'autorqa',author_display_name:'Autor QA',summary:'Texto de exemplo fictício.',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:['Original'],tags:[],word_count:i===13?0:500*Math.pow(1.6,i),chapter_count:i===13?0:i+1,library_state:i%2?'TO_READ':'FAVORITE',progress:i===0?25:0,last_chapter_id:i===0?'cccccccc-cccc-4ccc-accc-cccccccccccc':null,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0})
const books=titles.map(book);const manifestEnabled=process.env.NOVA_TEST_COVER_MANIFEST==='true';let checks=0,mode='full'
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(!req.headers.authorization?.includes(token)){res.statusCode=401;res.end('{}');return}res.end(JSON.stringify(user));return}
 const chosen=mode==='empty'?[]:mode==='one'?books.slice(0,1):books
 if(p.endsWith('/work_cover_assets')){res.end(JSON.stringify(manifestEnabled&&chosen.length?['front','back','spine'].map(face=>({work_id:books[0].id,face,spine_color:'#55364d'})):[]));return}
 if(p.endsWith('/my_library')){res.end(JSON.stringify({entries:chosen,history:chosen.slice(0,2),shelves:[]}));return}
 if(p.endsWith('/personalized_home')){res.end(JSON.stringify({recent:chosen.map(work=>({work,reason:'Recentemente publicada'})),stats:{works:16,users:2,fandoms:1,words:50000}}));return}
 if(p.endsWith('/get_public_profile')){res.end(JSON.stringify({profile:{id:author,username:'autorqa',display_name:'Autor QA',created_at:new Date(0).toISOString()},stats:{works:chosen.length,words:50000,hits:0,kudos:0,followers:0},viewer:{is_self:false,following:false,blocked:false},works:chosen}));return}
 if(p.endsWith('/public_feature_flags')||p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 const coverFixture=manifestEnabled?await sharp(Buffer.from('<svg width="360" height="540" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="540" fill="#55364d"/><rect x="16" y="16" width="328" height="508" fill="none" stroke="#f6e4bd" stroke-width="3"/><text x="180" y="215" fill="#f6e4bd" font-size="31" text-anchor="middle" font-family="serif">Cartas ao céu</text><text x="180" y="360" fill="#f6e4bd" font-size="20" text-anchor="middle">Autor QA</text></svg>')).webp().toBuffer():null
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   if(coverFixture)await ctx.route('**/api/work-covers/**',r=>r.fulfill({status:200,contentType:'image/webp',body:coverFixture}))
   const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message))
   mode='full'
   for(const [route,label] of [['/home','home'],['/users/autorqa','profile'],['/library','library']]){
    await p.goto(origin+route);const shelf=p.locator('.nova-bookshelf');await shelf.waitFor();const links=shelf.locator('.nova-shelf-link')
    eq(await links.count(),12);const depths=await links.evaluateAll(els=>els.map(x=>Number(x.dataset.bookDepth)));assert(depths[0]<depths[10]);checks++
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    eq(await shelf.locator('.nova-shelf-book').first().evaluate(e=>parseFloat(getComputedStyle(e).transitionDuration)<.01),true)
    await shelf.getByRole('button',{name:'Ver mais livros'}).click();eq(await links.count(),16)
    eq(await links.nth(13).getAttribute('data-book-depth'),'7')
    eq(await links.nth(13).locator('.nova-shelf-label small').textContent(),'Tamanho não informado')
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await p.mouse.move(0,0);await links.first().focus();await p.waitForFunction(title=>document.querySelector('.nova-shelf-preview-title')?.textContent===title,books[0].title);eq(await shelf.locator('.nova-shelf-preview-title').textContent(),books[0].title)
    if(manifestEnabled){const image=shelf.locator('.nova-shelf-preview-stand .nova-shelf-cover img');await image.waitFor();await image.evaluate(el=>el.decode());eq(await image.evaluate(el=>el.naturalWidth),360);eq(await shelf.locator('.nova-bookshelf-grid .nova-shelf-cover img').count(),1)}
    await shelf.getByRole('button',{name:'Ver contracapa'}).click();eq(await shelf.locator('.showing-back').count(),1)
    await shelf.getByRole('button',{name:'Mostrar capa'}).click();eq(await shelf.locator('.showing-back').count(),0)
    const slider=shelf.getByRole('slider',{name:'Girar livro em 360 graus'})
    await slider.focus();await slider.press('End');eq(await shelf.locator('.nova-shelf-preview-stand').getAttribute('data-inspect-angle'),'360')
    await slider.press('Home');eq(await shelf.locator('.nova-shelf-preview-stand').getAttribute('data-inspect-angle'),'0')
    if(label==='library'){eq(await p.locator('.nova-library-world').count(),1);eq(await p.locator('.library-author-index a').count(),1);eq(await p.locator('.library-author-index a small').textContent(),'8 obras favoritas');eq(await p.locator('.library-catalog-drawer').getAttribute('open'),null);await p.locator('.library-catalog-drawer summary').click();eq(await p.getByRole('button',{name:'Remover',exact:true}).count(),16);await p.locator('.library-catalog-drawer summary').click();eq(await p.getByRole('button',{name:'Remover',exact:true}).count(),0)}

    await shelf.getByRole('button',{name:'Ocultar estante'}).click();eq(await links.count(),0)
    if(label==='library')eq(await p.getByRole('button',{name:'Remover',exact:true}).count(),16)
    if(label==='home')eq(await p.locator('.work-card').count(),3)
    if(label==='profile')eq(await p.locator('.profile-work-card').count(),16)
    await p.reload();await shelf.getByRole('button',{name:'Mostrar estante 3D'}).waitFor();eq(await links.count(),0)
    await shelf.getByRole('button',{name:'Mostrar estante 3D'}).click();eq(await links.count(),12)
    if(label==='library'){
     eq(await links.first().getAttribute('href'),'/works/'+books[0].id+'?chapter='+books[0].last_chapter_id)
     await p.getByRole('button',{name:'Favoritas',exact:true}).click();eq(await links.count(),8)
     await p.getByRole('button',{name:'Quero ler',exact:true}).click();eq(await links.count(),8)
     await p.getByRole('button',{name:'Todas',exact:true}).click();eq(await links.count(),12)
     await shelf.getByRole('button',{name:'Organizar estante'}).click()
     await shelf.getByRole('button',{name:'Mover '+books[0].title+' para frente'}).click()
     eq(await links.first().getAttribute('href'),'/works/'+books[1].id)
     await shelf.getByRole('button',{name:'Mover '+books[0].title+' para trás'}).click()
     eq(await links.first().getAttribute('href'),'/works/'+books[0].id+'?chapter='+books[0].last_chapter_id)
     if(width===1366){
      const slots=shelf.locator('.nova-shelf-slot');await slots.nth(0).dragTo(slots.nth(1));eq(await links.first().getAttribute('href'),'/works/'+books[1].id)
      await p.reload();await links.first().waitFor();eq(await links.first().getAttribute('href'),'/works/'+books[1].id)
      await shelf.getByRole('button',{name:'Organizar estante'}).click()
      await shelf.getByRole('button',{name:'Mover '+books[0].title+' para trás'}).click()
     }
     await shelf.getByRole('button',{name:'Concluir organização'}).click()

    }
    if(width===390){await p.addScriptTag({content:axe.source});const a=await p.evaluate(async()=>await axe.run('.nova-bookshelf',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));if(a.violations.length)console.error(JSON.stringify(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))));eq(a.violations.length,0);if(label==='library'){const whole=await p.evaluate(async()=>await axe.run('.library-immersive',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));if(whole.violations.length)console.error(JSON.stringify(whole.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))));eq(whole.violations.length,0)}}
    await links.first().focus()
    if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/shelf-'+label+'-'+width+'.png'})}
    if(label==='library'&&process.env.NOVA_QA_SCREENSHOTS){
     await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-room-light-'+width+'.png'})
     await p.locator('.library-author-index').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-authors-'+width+'.png'})
    }
    eq(errors.length,0)
   }
   if(width===1366){await p.emulateMedia({reducedMotion:'no-preference'});await p.goto(origin+'/home');const mark=p.locator('.nova-shelf-book').first();await p.locator('.nova-shelf-link').first().waitFor();const before=await mark.evaluate(el=>getComputedStyle(el).transform);await p.locator('.nova-shelf-link').first().hover();await p.waitForTimeout(240);assert.notEqual(await mark.evaluate(el=>getComputedStyle(el).transform),before);checks++;eq(await p.locator('.nova-shelf-preview-title').textContent(),books[0].title);const stand=p.locator('.nova-shelf-preview-stand');const standRect=await stand.boundingBox();await p.mouse.move(standRect.x+standRect.width/2,standRect.y+standRect.height/2);await p.mouse.down();await p.mouse.move(standRect.x+standRect.width/2+70,standRect.y+standRect.height/2,{steps:8});await p.mouse.up();assert(Number(await stand.getAttribute('data-inspect-angle'))>0);checks++}
   for(const m of ['empty','one']){mode=m;await p.goto(origin+'/library');if(m==='empty'){await p.getByRole('heading',{name:'Nada aqui ainda.'}).waitFor();eq(await p.locator('.nova-bookshelf').count(),0)}else{await p.locator('.nova-shelf-link').waitFor();eq(await p.locator('.nova-shelf-link').count(),1)}}
   await ctx.close()
  }
  mode='full'
  for(const width of [390,1366]){
   const dark=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:'dark'})
   await dark.addInitScript(()=>localStorage.setItem('archiveNovaTheme','dark'))
   await dark.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await dark.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await dark.newPage();await p.goto(origin+'/library');await p.locator('.nova-bookshelf').waitFor();await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await p.addScriptTag({content:axe.source});const a=await p.evaluate(async()=>await axe.run('.nova-library-world',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));if(a.violations.length)console.error(JSON.stringify(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))));eq(a.violations.length,0)
   if(process.env.NOVA_QA_SCREENSHOTS){await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-room-dark-'+width+'.png'});await p.locator('.nova-shelf-link').first().focus();await p.locator('.nova-bookshelf').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-shelf-dark-'+width+'.png'})}
   await dark.close()
  }
  mode='full';const touchContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'})
  await touchContext.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}]);await touchContext.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const touchPage=await touchContext.newPage();await touchPage.goto(origin+'/library');const touchShelf=touchPage.locator('.nova-bookshelf')
  await touchShelf.locator('.nova-shelf-link').first().tap()
  eq(new URL(touchPage.url()).pathname,'/library')
  await touchPage.waitForFunction(title=>document.querySelector('.nova-shelf-preview-title')?.textContent===title,books[0].title)
  eq(await touchShelf.locator('.nova-shelf-preview-title').textContent(),books[0].title)
  await touchShelf.getByRole('button',{name:'Ver contracapa'}).tap();eq(await touchShelf.locator('.showing-back').count(),1)
  await Promise.all([touchPage.waitForURL('**/works/'+books[0].id+'?chapter='+books[0].last_chapter_id),touchShelf.getByRole('link',{name:'Abrir obra'}).tap()])
  eq(new URL(touchPage.url()).pathname,'/works/'+books[0].id)
  await touchContext.close()
  console.log('Nova Bookshelf assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
