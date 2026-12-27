const {auditAccessibilityState}=require('./accessibility-state.cjs')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',normal='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',admin='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',reqId='cccccccc-cccc-4ccc-accc-cccccccccccc'
function account(id,role){
 const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
 const claims={sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
 const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
 const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
 return{user,role,token,cookie}
}
const accounts=[account(normal,'USER'),account(admin,'ADMIN')]
let createCalls=0,replyCalls=0,mode='ok',checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}, date=new Date().toISOString()
const ticket=(id)=>({id,code:'AN-'+String(id).padStart(6,'0'),category:'BUG',priority:'NORMAL',status:id===3?'CLOSED':'OPEN',subject:'Chamado '+id+' '+(id===2?'A'.repeat(130):''),last_message_at:date,created_at:date,unread_staff_messages:0})
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const acct=accounts.find(a=>req.headers.authorization?.includes(a.token))
 if(p==='/auth/v1/user'){if(!acct){res.statusCode=401;res.end('{"message":"No QA account"}');return}res.end(JSON.stringify(acct.user));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify({id:acct?.user.id,role:acct?.role,username:'qa',display_name:'QA'}));return}
 if(p.endsWith('/my_support_tickets')){res.end(JSON.stringify([1,2,3].map(ticket)));return}
 if(p.endsWith('/get_support_ticket')){
  let raw='';for await(const c of req)raw+=c;const id=JSON.parse(raw).target_ticket
  await new Promise(r=>setTimeout(r,id===1?650:60))
  res.end(JSON.stringify({ticket:ticket(id),messages:[{id:10+id,author_role:'USER',author_display_name:'QA',body:id===2?'Mensagem '+id+' '+('X'.repeat(350)):'Olá! Esta é uma conversa fictícia do ambiente de testes. O leitor está relatando um problema ao abrir o capítulo de uma obra.',created_at:date}]}));return
 }
 if(p.endsWith('/create_support_ticket')||p.endsWith('/reply_support_ticket')){
  const creating=p.endsWith('/create_support_ticket');if(creating)createCalls++;else replyCalls++
  await new Promise(r=>setTimeout(r,200))
  if(mode==='limit'){res.statusCode=400;res.end('{"message":"RATE_LIMITED","code":"P0001"}');return}
  res.end(creating?'2':'12');return
 }
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,430,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'))
   await ctx.addCookies([{name:'sb-127-auth-token',value:accounts[0].cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage();createCalls=0;replyCalls=0;mode='ok'
   await p.goto(origin+'/sac')
   const buttons=p.locator('.novacare-list>button')
   await buttons.first().waitFor();eq(await buttons.count(),3)
   await buttons.nth(0).click();await buttons.nth(1).click()
   await p.locator('.novacare-thread h2').filter({hasText:'Chamado 2'}).waitFor()
   await p.waitForTimeout(750);eq((await p.locator('.novacare-thread h2').textContent()).startsWith('Chamado 2'),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   const reply=p.getByLabel('Resposta ao chamado')
   await reply.fill('QA private fictional reply')
   mode='limit';await p.getByRole('button',{name:'Enviar resposta'}).click()
   await p.getByText('Limite de respostas atingido.',{exact:false}).waitFor()
   eq(await reply.inputValue(),'QA private fictional reply');eq(replyCalls,1)
   mode='ok';await p.locator('.novacare-reply').evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   await p.waitForTimeout(600);eq(replyCalls,2);eq(await reply.inputValue(),'')
   await buttons.nth(2).click();await p.getByText('Este chamado foi encerrado.').waitFor();eq(await reply.count(),0)
   await p.getByRole('button',{name:'Novo chamado'}).click();const modal=p.getByRole('dialog',{name:'Novo chamado'});await modal.waitFor();eq(await modal.evaluate(el=>el.matches(':modal')),true)
   await modal.getByLabel('Categoria').selectOption('MODERATION');eq(await modal.getByText('Denúncias e recursos',{exact:true}).isVisible(),true)
   await modal.getByLabel('Categoria').selectOption('PRIVACY');eq(await modal.getByText('Privacidade e dados',{exact:true}).isVisible(),true)
   await modal.getByLabel('Categoria').selectOption('CONTENT');eq(await modal.getByText('Obras e conteúdo',{exact:true}).count(),2)
   await modal.getByLabel('Categoria').selectOption('MODERATION');eq(await modal.locator('#nova-ticket-privacy').isVisible(),true)
   await modal.getByLabel('Assunto').fill('QA novo chamado');await modal.getByLabel('Explique o que aconteceu').fill('Descrição fictícia para teste.')
   mode='limit';await modal.getByRole('button',{name:'Abrir chamado',exact:true}).click();await modal.getByRole('alert').waitFor()
   eq(await modal.getByLabel('Assunto').inputValue(),'QA novo chamado')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/support-modal-'+width+'.png'})
   await auditAccessibilityState(p,'support-compose-error')
   mode='ok';await modal.locator('form').evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   await p.getByText('Chamado aberto.',{exact:false}).waitFor();eq(createCalls,2);eq(await modal.count(),0)
   if(process.env.NOVA_QA_SCREENSHOTS){await buttons.nth(0).click();await p.locator('.novacare-thread h2').filter({hasText:'Chamado 1'}).waitFor();await p.locator('.novacare-thread').scrollIntoViewIfNeeded();await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/support-thread-'+width+'.png'})}
   await ctx.close()
  }
  for(const width of [320,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:'dark',serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(()=>{localStorage.setItem('archive-nova:ui-locale:v1','en');localStorage.setItem('archiveNovaTheme','dark')})
   await ctx.addCookies([{name:'sb-127-auth-token',value:accounts[0].cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage();createCalls=0;await p.goto(origin+'/sac')
   await p.getByRole('button',{name:'New ticket'}).click();const modal=p.getByRole('dialog',{name:'New ticket'});await modal.waitFor()
   await modal.getByLabel('Category').selectOption('MODERATION');eq(await modal.getByText('Reports and appeals',{exact:true}).isVisible(),true)
   await modal.getByLabel('Category').selectOption('PRIVACY');eq(await modal.getByText('Privacy and data',{exact:true}).isVisible(),true)
   eq(await modal.locator('#nova-ticket-privacy').isVisible(),true);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/support-privacy-en-dark-'+width+'.png'})
   await modal.getByRole('button',{name:'Cancel'}).click();eq(await modal.count(),0);eq(createCalls,0);await ctx.close()
  }
  console.log('NovaCare Chromium assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
