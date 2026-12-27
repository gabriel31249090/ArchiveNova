/** Optional, static mascot: local synthetic FAQ and navigation regression. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const rows=[
 {id:'1',category:'Publicação',question:'Posso editar uma obra depois de publicar?',answer:'Sim, você pode revisar os capítulos publicados.',published:true,position:10},
 {id:'2',category:'Escrita',question:'Meus rascunhos ficam salvos?',answer:'O Writer Cloud mantém uma cópia do rascunho.',published:true,position:20},
 {id:'3',category:'Conta',question:'Preciso pagar?',answer:'Os recursos principais são gratuitos.',published:true,position:30},
]
let mode='ok',reads=0,checks=0
const enabled=process.env.NOVA_EXPECT_MASCOT==='on'
const eq=(actual,expected)=>{assert.deepEqual(actual,expected);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end('{}');return}
 if(p==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/faq_items')){reads++;if(mode==='error'){res.statusCode=503;res.end('{"message":"Fixture temporarily unavailable"}');return}res.end(JSON.stringify(rows));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const output=process.env.NOVA_QA_SCREENSHOTS;if(output)mkdirSync(output,{recursive:true})
  for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
   mode='ok';reads=0
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:width===1366?'no-preference':'reduce'})
   await ctx.addInitScript(({theme,saveData})=>{
    localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');localStorage.setItem('archiveNovaTheme',theme)
    if(saveData&&navigator.connection)Object.defineProperty(navigator.connection,'saveData',{value:true})
   },{theme,saveData:width===320})
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage(),errors=[],mascotRequests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/nova-mascot/'))mascotRequests.push(r.url())})
   await page.goto(origin+'/faq');const main=page.locator('main.faq-page');await main.getByRole('button',{name:/Posso editar uma obra/}).waitFor()
   const input=main.getByRole('searchbox',{name:'Buscar perguntas frequentes'});eq(await input.count(),1);eq(reads,1)
   for(const value of ['publicacao','PUBLICAÇÃO','editar obra','  PUBLICACAO  ']){
    await input.fill(value);eq(await main.locator('.faq-category article').count(),1);eq(await main.getByRole('button',{name:/Posso editar uma obra/}).count(),1)
   }
   const question=main.getByRole('button',{name:/Posso editar uma obra/});await question.focus();await question.press('Enter');eq(await question.getAttribute('aria-expanded'),'true');eq(await main.getByText(rows[0].answer,{exact:true}).count(),1)
   await question.press('Enter');eq(await question.getAttribute('aria-expanded'),'false');eq(reads,1)
   await input.fill('sem resultado xyz');await main.getByRole('heading',{name:'Nada encontrado'}).waitFor();eq(await main.locator('.faq-category article').count(),0)
   await input.fill('');eq(await main.locator('.faq-category article').count(),3)
   const contact=main.locator('.faq-contact');eq(await contact.getByRole('link',{name:'Abrir NovaCare'}).getAttribute('href'),'/sac');eq(await contact.getByRole('link',{name:'Perguntar à comunidade'}).getAttribute('href'),'/posts');const rootLink=contact.getByRole('link',{name:'Comunidade no Root (abre em nova aba)',exact:true});eq(await rootLink.getAttribute('href'),'https://rootapp.gg/ADNQAZLMigqxWBVOItKl-g');eq(await rootLink.getAttribute('target'),'_blank');eq(await rootLink.getAttribute('rel'),'noopener noreferrer')
   const box=await rootLink.boundingBox();eq(Boolean(box&&box.x>=0&&box.x+box.width<=width+1&&box.height>=44),true);eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(await page.locator('.nova-header-nav .nova-companion-link').count(),0);eq(await contact.count(),1);eq(await contact.locator('.nova-faq-portrait').count(),Number(enabled))
   eq(await contact.getByRole('link',{name:'Conhecer Nova',exact:true}).count(),Number(enabled))
   if(enabled){
    eq(await contact.getByRole('link',{name:'Conhecer Nova',exact:true}).getAttribute('href'),'/mascot')
    await contact.locator('img').scrollIntoViewIfNeeded()
    await page.waitForFunction(()=>{const img=document.querySelector('.nova-faq-portrait img');return img?.complete&&img.naturalWidth>0})
    eq(await contact.locator('img').getAttribute('src'),'/nova-mascot/visit-paper-note-poster.webp')
    eq(await contact.locator('img').getAttribute('alt'),'')
    const cb=await contact.boundingBox(),ib=await input.boundingBox(),qb=await main.locator('.faq-layout').boundingBox()
    eq(qb.y>=ib.y+ib.height&&cb.y>=qb.y+qb.height,true)
   }
   eq(mascotRequests.every(u=>u.endsWith('-poster.webp')),true)
   eq(await page.locator('model-viewer,video').count(),0)
   if(output){
    await input.blur();await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:`${output}/faq-companion-${width}-${theme}.png`,fullPage:true})
   }
   mode='error';await page.reload();await main.getByRole('heading',{name:'Não foi possível carregar as perguntas'}).waitFor();eq(await main.getByRole('heading',{name:'Nada encontrado'}).count(),0);eq(await main.getByRole('button',{name:'Tentar novamente'}).count(),1);if(output)await page.screenshot({path:`${output}/faq-error-${width}-${theme}.png`})
   const failedReadCount=reads;eq(failedReadCount>1&&failedReadCount<=8,true);mode='ok';await main.getByRole('button',{name:'Tentar novamente'}).click();await main.getByRole('button',{name:/Posso editar uma obra/}).waitFor();eq(await main.locator('.faq-category article').count(),3);eq(await main.getByRole('heading',{name:'Não foi possível carregar as perguntas'}).count(),0);eq(reads,failedReadCount+1);eq(errors.length,0)

   await input.fill('publicacao')
   const found=main.locator('.faq-category article'),help=main.locator('.faq-contact')
   eq(await found.count(),1);eq(await help.count(),1)
   const foundBox=await found.boundingBox(),helpBox=await help.boundingBox()
   eq(Boolean(foundBox&&helpBox&&foundBox.y+foundBox.height<=helpBox.y),true)
   eq(await found.evaluate(node=>Boolean(node.compareDocumentPosition(document.querySelector('.faq-contact')) & Node.DOCUMENT_POSITION_FOLLOWING)),true)
   if(output){await input.blur();await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`${output}/faq-search-priority-${width}-${theme}.png`,fullPage:true})}
   for(const [path,poster] of [['/feed','wave'],['/explore','recommend']]){
    await page.goto(origin+path)
    const nav=page.locator(path==='/explore'?'.nav-stack':'.nova-header-nav')
    await nav.waitFor({state:'attached'})
    const menu=page.getByRole('button',{name:'Abrir menu'})
    if(!await nav.isVisible()&&await menu.count()&&await menu.isVisible())await menu.click()
    eq(await nav.locator('.nova-companion-link').count(),Number(enabled))
    if(enabled){
     const link=nav.getByRole('link',{name:'Conhecer Nova, o mascote'})
     eq(await link.isVisible(),true);eq(await link.getAttribute('href'),'/mascot')
     eq(await link.locator('img').getAttribute('src'),'/nova-mascot/visit-'+poster+'-poster.webp')
     const lb=await link.boundingBox();eq(Boolean(lb&&lb.x>=0&&lb.x+lb.width<=width+1),true)
    }
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    if(output)await page.screenshot({path:`${output}/nav-${path.slice(1)}-${width}-${theme}.png`})
   }
   eq(mascotRequests.every(u=>u.endsWith('-poster.webp')),true)
   eq(errors.length,0)
   await ctx.close();console.log(width,theme,'OK')

  }
  console.log('PASS',checks,'FAQ/mascot/navigation normal journey checks')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
