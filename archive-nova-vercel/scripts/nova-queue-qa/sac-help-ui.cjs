/** Isolated browser journey. The only backend is a synthetic local fixture. */
const {auditAccessibilityState}=require('./accessibility-state.cjs')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const appPort=Number(process.env.NOVA_SAC_HELP_PORT||3163),dbPort=Number(process.env.NOVA_SAC_FIXTURE_PORT||3119),origin='http://127.0.0.1:'+appPort,db='http://127.0.0.1:'+dbPort,owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const faq=[
 {id:'published1',category:'Conta',question:'Preciso pagar para usar o Archive Nova?',answer:'Resposta oficial fictícia: os recursos principais são gratuitos.',published:true,position:10},
 {id:'published2',category:'Escrita',question:'Meus rascunhos ficam salvos?',answer:'Resposta oficial fictícia: consulte o Writer Cloud.',published:true,position:20},
 {id:'published3',category:'Escrita',question:'Como importar um documento?',answer:'Texto oficial fictício <img src="https://untrusted.invalid/tracker" onerror="alert(1)">',published:true,position:30},
 // Deliberately returned even when the request has published=eq.true; tests
 // also verify client-side defense against leaking an admin draft.
 {id:'draft',category:'Staff',question:'Como revelar o código secreto?',answer:'DRAFT_ANSWER_NEVER_RENDER',published:false,position:40},
]
let faqMode='ok',requestLog=[],checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 let raw='';for await(const chunk of req)raw+=chunk
 requestLog.push({method:req.method,path:p,query:url.search,body:raw})
 const authenticated=req.headers.authorization?.includes(token)
 if(p==='/auth/v1/user'){if(!authenticated){res.statusCode=401;res.end('{}');return}res.end(JSON.stringify(user));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify({id:owner,role:'USER',username:'qa',display_name:'QA'}));return}
 if(p.endsWith('/faq_items')){
  if(faqMode==='slow')await new Promise(r=>setTimeout(r,900))
  if(faqMode==='error'){res.statusCode=503;res.end('{"message":"QA fixture unavailable"}');return}
  res.end(JSON.stringify(faq));return
 }
 if(p.endsWith('/search_works')||p.endsWith('/my_support_tickets')){res.end('[]');return}
 res.end('[]')
})
async function openPage(browser,{width=390,theme='light',account=true}={}){
 const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
 if(account)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
 await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 await ctx.addInitScript(({theme,owner})=>{
  localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archiveNovaTheme:account:'+owner,theme)
 },{theme,owner})
 const p=await ctx.newPage(),requests=[],errors=[]
 p.on('request',r=>requests.push(r.url()));p.on('pageerror',e=>errors.push(e.message))
 await p.goto(origin+'/sac')
 const main=p.locator('main.novacare-page')
 await main.waitFor()
 await main.getByRole(account?'button':'link',{name:account?'Novo chamado':'Entrar para abrir chamado',exact:true}).waitFor()
 return{ctx,p,main,requests,errors}
}
const assets=requests=>requests.filter(url=>url.includes('/nova-mascot/'))
const faqRequests=()=>requestLog.filter(r=>r.path.endsWith('/faq_items'))
const searchRequests=()=>requestLog.filter(r=>r.path.endsWith('/search_works'))
const ticketCreates=()=>requestLog.filter(r=>r.path.endsWith('/create_support_ticket'))
const waitImage=async locator=>locator.evaluate(img=>img.complete?img.naturalWidth:new Promise(resolve=>{img.addEventListener('load',()=>resolve(img.naturalWidth),{once:true});img.addEventListener('error',()=>resolve(0),{once:true})}))
;(async()=>{
 await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(appPort)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const screenshots=process.env.NOVA_QA_SCREENSHOTS
  if(screenshots)mkdirSync(screenshots,{recursive:true})
  if(process.env.NOVA_QA_FLAG_OFF==='1'){
   const {ctx,main,requests}=await openPage(browser)
   eq(await main.locator('.nova-help-card').count(),0);eq(faqRequests().length,0);eq(assets(requests).length,0)
   await ctx.close();return
  }
  for(const [width,theme] of [[320,'light'],[390,'dark'],[430,'light'],[1366,'dark']]){
   requestLog=[];faqMode='ok'
   const {ctx,p,main,requests,errors}=await openPage(browser,{width,theme})
   const card=main.locator('.nova-help-card'),toggle=card.getByRole('button',{name:'Perguntar ao mascote'})
   eq(await toggle.getAttribute('aria-expanded'),'false')
   eq(faqRequests().length,0);eq(await waitImage(card.locator('header img')),224)
   await toggle.click()
   const panel=card.locator('.nova-help-panel')
   await panel.waitFor()
   await panel.getByText('Este assistente consulta somente',{exact:false}).waitFor()
   eq(await card.getByRole('button',{name:'Recolher ajuda'}).getAttribute('aria-expanded'),'true')
   await panel.getByRole('button',{name:'O Archive é gratuito?',exact:true}).click()
   await panel.getByText(faq[0].answer,{exact:true}).waitFor()
   eq(faqRequests().length,1)
   const query=new URLSearchParams(faqRequests()[0].query)
   eq(query.get('published'),'eq.true');eq(query.get('limit'),'120');eq(faqRequests()[0].method,'GET')
   eq(await panel.locator('.nova-help-faq strong').textContent(),faq[0].question)
   const input=panel.getByLabel('Sua dúvida')
   const ask=async q=>{await input.fill(q);await panel.getByRole('button',{name:'Perguntar',exact:true}).click()}
   await ask('Como revelar o código secreto?');await panel.getByText('Não encontrei uma resposta suficientemente relacionada.',{exact:false}).waitFor()
   eq(await panel.getByText('DRAFT_ANSWER_NEVER_RENDER',{exact:false}).count(),0)
   await ask('Como importar um documento?');await panel.getByText(faq[2].answer,{exact:true}).waitFor()
   eq(await panel.locator('.nova-help-faq img').count(),0);eq(requests.some(url=>url.includes('untrusted.invalid')),false)
   await ask('Onde fica minha biblioteca?')
   eq(await panel.getByRole('link',{name:'Abrir biblioteca'}).getAttribute('href'),'/library')
   await ask('minha senha é qa-totally-fictional-secret')
   await panel.getByText('Por segurança, não uso esse conteúdo.',{exact:false}).waitFor()
   eq(await input.inputValue(),'')
   eq(requestLog.some(r=>JSON.stringify(r).includes('qa-totally-fictional-secret')),false)
   eq(faqRequests().length,1)
   await ask('Não consigo entrar')
   await panel.getByText('Essa situação pode depender da sua conta',{exact:false}).waitFor()
   eq(await waitImage(panel.locator('.nova-help-answer img')),224)
   eq(await panel.locator('.nova-help-answer img').getAttribute('src'),'/nova-mascot/visit-writing-note-poster.webp')
   await panel.getByRole('button',{name:'Falar com a equipe do SAC'}).click()
   const dialog=p.getByRole('dialog',{name:'Novo chamado'})
   await dialog.waitFor();eq(await dialog.getByLabel('Assunto').inputValue(),'');eq(await dialog.getByLabel('Explique o que aconteceu').inputValue(),'');eq(ticketCreates().length,0)
   await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();eq(await dialog.count(),0)
   await panel.getByRole('button',{name:'Meus rascunhos ficam salvos?',exact:true}).click()
   await panel.getByText(faq[1].answer,{exact:true}).waitFor()
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(await panel.getByRole('button',{name:'Falar com a equipe do SAC'}).evaluate(e=>e.getBoundingClientRect().height>=44),true)
   await auditAccessibilityState(p,'sac-help-answer-'+width)
   if(screenshots){await panel.locator('.nova-help-answer').scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/sac-help-'+width+'.png'})}
   await panel.getByRole('button',{name:'Encontrar obras',exact:true}).click()
   eq(await panel.getByRole('button',{name:'Encontrar obras',exact:true}).getAttribute('aria-pressed'),'true')
   const term='Lua & estrelas #ficção'
   await panel.getByLabel('Título, autor, fandom ou tag').fill(term)
   await panel.getByRole('button',{name:'Preparar busca'}).click()
   const link=panel.getByRole('link',{name:'Abrir busca no Archive'})
   const target=new URL(await link.getAttribute('href'),origin)
   eq(target.pathname,'/explore');eq(target.searchParams.get('q'),term)
   eq(searchRequests().length,0)
   eq(await waitImage(panel.locator('.nova-help-answer img')),224)
   eq(await panel.locator('.nova-help-answer img').getAttribute('src'),'/nova-mascot/visit-paper-note-poster.webp')
   if(screenshots){await panel.locator('.nova-help-answer').scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/sac-search-'+width+'.png'})}
   eq(assets(requests).every(url=>url.endsWith('-poster.webp')),true)
   await link.click()
   await p.waitForURL('**/explore?*')
   const exploreInput=p.getByLabel('Buscar obras, autores, fandoms ou tags')
   await exploreInput.waitFor()
   await p.waitForFunction(value=>document.querySelector('input[aria-label="Buscar obras, autores, fandoms ou tags"]')?.value===value,term)
   for(let i=0;i<50&&!searchRequests().some(r=>JSON.parse(r.body).search_text===term);i++)await new Promise(r=>setTimeout(r,100))
   eq(searchRequests().some(r=>JSON.parse(r.body).search_text===term),true)
   eq(errors.length,0)
   await ctx.close()
  }
  // Guest can consult published help without logging in. The human ticket
  // still requires the normal SAC login; no unpublished/admin data.
  requestLog=[];faqMode='ok'
  {
   const {ctx,main}=await openPage(browser,{account:false})
   await main.getByRole('button',{name:'Perguntar ao mascote'}).click()
   const panel=main.locator('.nova-help-panel')
   await panel.getByRole('button',{name:'O Archive é gratuito?'}).click()
   await panel.getByText(faq[0].answer,{exact:true}).waitFor()
   eq(await panel.getByRole('link',{name:'Entrar para falar com a equipe'}).getAttribute('href'),'/explore?auth=login&return=/sac')
   await main.getByRole('button',{name:'Recolher ajuda'}).click()
   eq(await panel.count(),0)
   eq(faqRequests().length,1)
   await ctx.close()
  }
  requestLog=[];faqMode='error'
  {
   const {ctx,main}=await openPage(browser)
   await main.getByRole('button',{name:'Perguntar ao mascote'}).click()
   const panel=main.locator('.nova-help-panel')
   await panel.getByRole('button',{name:'O Archive é gratuito?'}).click()
   await panel.getByText('O FAQ não está disponível neste momento.',{exact:false}).waitFor()
   eq(await panel.getByRole('button',{name:'Falar com a equipe do SAC'}).isEnabled(),true)
   await ctx.close()
  }
  requestLog=[];faqMode='slow'
  {
   const {ctx,main}=await openPage(browser)
   await main.getByRole('button',{name:'Perguntar ao mascote'}).click()
   const panel=main.locator('.nova-help-panel')
   await panel.getByRole('button',{name:'O Archive é gratuito?'}).click()
   await panel.getByRole('button',{name:'Encontrar obras',exact:true}).click()
   await panel.getByLabel('Título, autor, fandom ou tag').fill('Mar de papel')
   await panel.getByRole('button',{name:'Preparar busca'}).click()
   await panel.getByRole('link',{name:'Abrir busca no Archive'}).waitFor()
   await new Promise(r=>setTimeout(r,1000))
   eq(await panel.getByText(faq[0].answer,{exact:true}).count(),0)
   eq(await panel.getByRole('link',{name:'Abrir busca no Archive'}).count(),1)
   await ctx.close()
  }
  console.log('SAC assistant browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(error=>{console.error(error.stack);process.exitCode=1})
