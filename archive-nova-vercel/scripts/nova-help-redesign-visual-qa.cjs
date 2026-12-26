/** Synthetic local UI review of FAQ/SAC. No real accounts/messages or external network. */
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..'),origin=('http://127.0.0.1:'+Number(process.env.NOVA_QA_APP_PORT||3109)),db=('http://127.0.0.1:'+Number(process.env.NOVA_QA_DB_PORT||3119)),after=process.env.NOVA_HELP_STAGE==='after',output=process.env.NOVA_QA_SCREENSHOTS
const faq=[
{id:'help-1',category:'Publicação',question:'Posso editar uma obra depois de publicar?',answer:'Resposta fictícia: os autores podem revisar seus capítulos publicados.',published:true,position:10},
{id:'help-2',category:'Escrita',question:'Meus rascunhos ficam salvos?',answer:'Resposta fictícia: consulte Writer Cloud para seus rascunhos.',published:true,position:20},
{id:'help-3',category:'Conta',question:'Preciso pagar para usar o Archive Nova?',answer:'Resposta oficial fictícia: os recursos principais são gratuitos.',published:true,position:30},
{id:'help-4',category:'Escrita',question:'Como importar um documento?',answer:'Resposta fictícia: formatos compatíveis no Writer.',published:true,position:40},
{id:'help-5',category:'Comunidade',question:'Onde encontro outros leitores?',answer:'Resposta fictícia: explore a comunidade do arquivo.',published:true,position:50},
{id:'draft',category:'Staff',question:'Pergunta privada de teste',answer:'DRAFT_NOT_PUBLIC',published:false,position:60}]
let calls=[],checks=0,failed=false
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db)
 const p=url.pathname
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,HEAD,OPTIONS,PATCH,DELETE');res.setHeader('content-type','application/json')
 if(req.method==='OPTIONS'){res.end('{}');return}
 let body='';for await(const chunk of req)body+=chunk
 calls.push({path:p,method:req.method,query:url.search,body})
 if(p==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/faq_items')){if(failed){res.statusCode=503;res.end('{"message":"fixture failure"}')}else res.end(JSON.stringify(faq));return}
 if(p.includes('/rpc/')){res.end('{}');return}res.end('[]')
})
const wait=ms=>new Promise(r=>setTimeout(r,ms))
;(async()=>{
 await new Promise(ok=>stub.listen(Number(process.env.NOVA_QA_DB_PORT||3119),'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(Number(process.env.NOVA_QA_APP_PORT||3109))],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await wait(250)}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined})
  if(output)mkdirSync(output,{recursive:true})
  for(const [width,theme,lang,motion] of [[320,'light','pt-BR','reduce'],[320,'dark','en','no-preference'],[390,'light','en','no-preference'],[390,'dark','pt-BR','reduce'],[1366,'light','pt-BR','no-preference'],[1366,'dark','en','reduce']]){
   calls=[];failed=false
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:motion})
   await ctx.addInitScript(({theme,lang})=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1',lang)}, {theme,lang})
   const p=await ctx.newPage(),errors=[],external=[];p.on('pageerror',e=>errors.push(e.message))
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin))return r.continue();external.push(u.origin);return r.abort()})
   await p.goto(origin+'/faq');const main=p.locator('main.faq-page'),q=main.getByRole('button',{name:/Posso editar uma obra/});await q.waitFor()
   const photo=async(name,selector)=>{if(output){if(selector)await p.locator(selector).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));else await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:`${output}/${name}-${width}-${theme}.png`})}}
   await photo('faq')
   if(after){
    const en=lang==='en'
    eq(await main.getByRole('heading',{name:en?'Frequently asked questions':'Perguntas frequentes'}).count(),1)
    eq(await main.locator('.faq-category article').count(),5);eq(await main.getByText('DRAFT_NOT_PUBLIC',{exact:false}).count(),0)
    eq(await main.locator('.faq-contact').count(),1)
    eq(await main.locator('.faq-contact').evaluate(el=>!!(document.querySelector('.faq-list').compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)),true)
    eq(await main.locator('.faq-layout>aside a[href^="#faq-"]').count(),4)
    const input=main.getByRole('searchbox',{name:en?'Search frequently asked questions':'Buscar perguntas frequentes'})
    await input.fill('PUBLICACAO');eq(await main.locator('.faq-category article').count(),1)
    await q.focus();await q.press('Enter');eq(await q.getAttribute('aria-expanded'),'true');eq(await main.getByText(faq[0].answer,{exact:true}).count(),1)
    await q.press('Enter');eq(await q.getAttribute('aria-expanded'),'false')
    await photo('faq-search','.faq-list')
    const clear=main.getByRole('button',{name:en?'Clear search':'Limpar busca'});await clear.click();eq(await input.inputValue(),'')
    eq(await main.locator('.faq-category article').count(),5)
    eq(await main.locator('.faq-contact a[href="/sac"]').count(),1);eq(await main.locator('.faq-contact a[href="/posts"]').count(),1)
    eq(await main.locator('.faq-contact a[href="/mascot"]').count(),1)
    eq(await main.locator('.faq-contact a[href^="https://rootapp.gg/"]').count(),1)
    eq(await main.locator('.nova-faq-portrait img').count(),1)
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await input.fill('nothing matches xyz');await main.getByRole('heading',{name:en?'Nothing found':'Nada encontrado'}).waitFor()
    await clear.click();eq(await main.locator('.faq-category article').count(),5)
    const switcher=p.getByRole('button',{name:en?'Português (Brasil)':'English',exact:true})
    if(await switcher.isVisible()){await switcher.click();eq(await main.getByRole('heading',{name:en?'Perguntas frequentes':'Frequently asked questions'}).count(),1);eq(await q.count(),1);await p.getByRole('button',{name:en?'English':'Português (Brasil)',exact:true}).click()}
   }
   await p.goto(origin+'/sac');const sac=p.locator('.novacare-page'),card=sac.locator('.nova-help-card')
   await card.waitFor();await photo('sac')
   const en=lang==='en',toggle=card.getByRole('button',{name:after&&en?'Ask the mascot':'Perguntar ao mascote'})
   eq(await toggle.getAttribute('aria-expanded'),'false')
   const initial=calls.filter(r=>r.path.endsWith('/faq_items')).length
   await toggle.click();const panel=card.locator('.nova-help-panel');await panel.waitFor()
   const quick=panel.getByRole('button',{name:after&&en?'Is Archive Nova free?':'O Archive é gratuito?',exact:true})
   await quick.click();await panel.getByText(faq[2].answer,{exact:true}).waitFor();await photo('sac-answer','.nova-help-panel')
   if(after){
    eq(await sac.locator('.novacare-gate a[href*="auth=login"]').count(),1);eq(await sac.locator('.novacare-gate a[href="/faq"]').count(),1)
    eq(calls.filter(r=>r.path.endsWith('/faq_items')).length,initial+1)
    eq(await card.locator('img').count(),1);eq(await panel.locator('.nova-help-faq strong').textContent(),faq[2].question)
    eq(await panel.getByText('DRAFT_NOT_PUBLIC',{exact:false}).count(),0)
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    eq(await sac.locator('button:visible,a.primary-button:visible,input:visible').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
    eq(calls.some(r=>/create_support_ticket|reply_support_ticket/.test(r.path)),false)
    eq(calls.some(r=>r.body.includes('O Archive é gratuito?')),false)
    eq(external.length,0);eq(errors.length,0)
   }
   await ctx.close();console.log(width,theme,lang,'OK')
  }
  console.log('PASS',checks,'help redesign checks',after?'after':'baseline')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
