/** Local-only fictitious literary catalogue. No genuine user data or external requests. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..'),appPort=Number(process.env.NOVA_QA_APP_PORT||3109),dbPort=Number(process.env.NOVA_QA_DB_PORT||3119),origin='http://127.0.0.1:'+appPort,db='http://127.0.0.1:'+dbPort
const bookTitles=['A carta da alvorada','The imaginary observatory','O rio e a nuvem']
const books=bookTitles.map((title,i)=>({id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa'+i,slug:'qa-book-'+i,title,author_name:['Autora Árvore QA','Fictional Writer QA','Autor Rio QA'][i],language:'pt-BR',summary:'Sinopse de demonstração fictícia, não traduzir.',original_publication:'1901',source_name:'Fonte fictícia QA',source_url:'https://example.invalid/qa',source_id:'QA',copyright_note:'Nota de direitos fictícia QA.',cover_url:null,word_count:12000+i,chapter_count:2,updated_at:new Date(0).toISOString()}))
const ch=[1,2].map(n=>({id:'qa-chapter-'+n,chapter_number:n,title:'Texto original '+n,word_count:400+n}))
const works=Array.from({length:3},(_,i)=>({id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbb'+i,creator_id:'cccccccc-cccc-4ccc-cccc-cccccccccccc',title:'Obra fictícia '+(i+1),summary:'Resumo original de QA',author_username:'qa_writer',author_display_name:'Autora QA',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',language:'pt-BR',fandoms:['Universo QA'],tags:['Fantasia QA'],word_count:2300+i,chapter_count:2,kudos_count:3,hits_count:20,bookmarks_count:0,comments_count:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}))
let checks=0,bookRequests=0,taxRequests=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json')
 const out=(v,s=200)=>{res.statusCode=s;res.end(JSON.stringify(v))};if(req.method==='OPTIONS')return out({})
 let raw='';for await(const c of req)raw+=c;let body={};try{body=JSON.parse(raw)}catch{}
 if(p.endsWith('/classics_catalog')){bookRequests++;return out(books)}
 if(p.endsWith('/get_classic_book')){const book=books.find(b=>b.slug===body.book_slug);return out(book?{book,chapters:ch}:null)}
 if(p.endsWith('/get_classic_chapter')){const n=Number(body.target_chapter);const chapter=ch.find(x=>x.chapter_number===n);return out(chapter?{book:books[0],chapter:{...chapter,content_text:'Parágrafo de teste original '+n+'.\n\nSegundo parágrafo fictício.'}}:null)}
 if(p.endsWith('/get_taxonomy_page')){taxRequests++;if(body.target_slug==='empty-qa')return out({taxonomy:{id:'empty-qa',name:'Índice vazio QA',slug:'empty-qa',description:null,kind:body.target_kind},stats:{works:0},works:[]})
 return out({taxonomy:{id:'index-qa',name:'Universo QA '+body.target_kind,slug:body.target_slug,description:'Descrição original fictícia QA.',kind:body.target_kind},stats:{works:3,words:120000,kudos:6100,authors:1},works,related:[{id:'r1',name:'Tag QA',slug:'tag-qa',type:'TAG',work_count:3},{id:'r2',name:'Personagem QA',slug:'character-qa',type:'CHARACTER',work_count:1}],fandoms:[{id:'f1',name:'Fandom relacionado QA',slug:'f1',work_count:3}],authors:[{id:'cccccccc-cccc-4ccc-cccc-cccccccccccc',username:'qa_writer',display_name:'Autora QA',work_count:3}]})}
 if(p.endsWith('/public_feature_flags'))return out({fandom_hubs:true,discovery_v2:true})
 if(p.endsWith('/auth/v1/user'))return out({},401)
 if(p.endsWith('/platform_public_settings'))return out({})
 return out([])
})
;(async()=>{
 let app,browser
 try{
  await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(appPort)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined})
  const dir=process.env.NOVA_QA_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true})
  for(const w of [320,390,768,1366])for(const theme of ['light','dark']){
    const ctx=await browser.newContext({viewport:{width:w,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
    await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
    const external=[],errors=[];await ctx.route('**/*',r=>{if([origin,db].includes(new URL(r.request().url()).origin))return r.continue();external.push(r.request().url());return r.abort()})
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message))
    const overflow=async()=>{const info=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,cls:String(e.className),right:e.getBoundingClientRect().right,left:e.getBoundingClientRect().left})).filter(e=>e.right>innerWidth+2&&e.left>=0).slice(0,15)}));if(info.scroll>info.width+1){console.log('overflow',p.url(),info);await shot('overflow')}eq(info.scroll<=info.width+1,true)}
    const shot=async(name)=>{if(dir)await p.screenshot({path:path.join(dir,name+'-'+w+'-'+theme+'.png')})}
    await p.goto(origin+'/classics');await p.getByRole('heading',{name:'Explore the classics'}).waitFor()
    eq(await p.locator('.classic-card').count(),3);eq(await p.getByText(bookTitles[0],{exact:true}).count()>=1,true)
    await overflow();eq(await p.locator('.classics-hero').evaluate(e=>getComputedStyle(e,'::after').backgroundImage.includes('opal-loop.webp')),true);eq(await p.locator('.classics-hero canvas').count(),0);await shot('classics')
    const before=bookRequests
    await p.getByRole('searchbox',{name:'Search title or author'}).fill('arvore');eq(await p.locator('.classic-card').count(),1);eq(await p.locator('.classic-card h2').innerText(),bookTitles[0]);eq(bookRequests,before)
    await p.getByRole('searchbox').fill('unmatched xyz');await p.getByRole('heading',{name:'No classics found'}).waitFor()
    await p.getByRole('button',{name:'Clear',exact:true}).click();eq(await p.locator('.classic-card').count(),3)
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await p.getByRole('heading',{name:'Explore os clássicos'}).waitFor();eq(await p.locator('.classic-card h2').first().innerText(),bookTitles[0])
    await p.locator('.classic-card').first().click();await p.locator('.classic-prose').waitFor()
    eq(await p.locator('.classic-reader-sidebar nav a[aria-current=page]').count(),1);eq(await p.locator('.classic-prose').innerText().then(x=>x.includes('Parágrafo de teste original 1.')),true);eq(await p.locator('.classic-source').innerText().then(x=>x.includes('Nota de direitos fictícia QA.')),true);await overflow();await shot('classic-reader')
    await p.getByRole('link',{name:'Próximo capítulo →'}).click();await p.getByText('Parágrafo de teste original 2.',{exact:true}).waitFor();eq(new URL(p.url()).searchParams.get('chapter'),'2')
    await p.getByRole('button',{name:'English',exact:true}).click();await p.getByRole('link',{name:'← Previous chapter'}).waitFor();eq(await p.locator('.classic-reader-sidebar nav a[aria-current=page]').innerText().then(x=>x.includes('Texto original 2')),true);await overflow()
    for(const [route,kind] of [['fandoms','FANDOM'],['tags','TAG'],['characters','CHARACTER'],['relationships','RELATIONSHIP']]){
      await p.goto(origin+'/'+route+'/index-qa');await p.getByRole('heading',{name:'Universo QA '+kind}).waitFor();eq(await p.locator('.work-card').count(),3)
      eq(await p.locator('.taxonomy-hub-works-v47').evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('.taxonomy-hub-strip-v47'))&Node.DOCUMENT_POSITION_FOLLOWING)),true)
      eq(await p.getByText('Descrição original fictícia QA.',{exact:true}).count(),1)
      eq(await p.locator('.taxonomy-hub-strip-v47 a[href="/tags/tag-qa"]').count(),1);eq(await p.locator('.taxonomy-hub-strip-v47 a[href="/characters/character-qa"]').count(),1);eq(await p.locator('.taxonomy-authors-v47 a[href="/users/qa_writer"]').count(),1)
      await overflow();if(route==='fandoms'){await shot('fandom');const n=taxRequests;await p.getByRole('button',{name:'List',exact:true}).click();eq(await p.getByRole('button',{name:'List',exact:true}).getAttribute('aria-pressed'),'true');eq(taxRequests,n);await p.getByRole('button',{name:'3D bookshelf',exact:true}).click();await p.locator('.nova-bookshelf').waitFor();await overflow();await shot('fandom-shelf')}
    }
    await p.goto(origin+'/tags/empty-qa');await p.getByRole('heading',{name:'No public works yet'}).waitFor();await overflow()
    eq(errors.length,0);eq(external.length,0);await ctx.close();console.log('viewport',w,theme,'OK',checks)
  }
  const motionCtx=await browser.newContext({viewport:{width:1366,height:900},reducedMotion:'no-preference',serviceWorkers:'block'})
  await motionCtx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const motionPage=await motionCtx.newPage();await motionPage.goto(origin+'/classics');const cover=motionPage.locator('.classic-cover').first();await cover.waitFor()
  const beforeTransform=await cover.evaluate(e=>getComputedStyle(e).transform);await cover.hover()
  await motionPage.waitForFunction(()=>getComputedStyle(document.querySelector('.classic-cover')).transform!=='none')
  eq(beforeTransform,'none');eq(await cover.evaluate(e=>getComputedStyle(e).transitionDuration.includes('0.18s')),true)
  await motionCtx.close()
  console.log('PASS',checks,'classics and taxonomy visual assertions')
 }finally{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
