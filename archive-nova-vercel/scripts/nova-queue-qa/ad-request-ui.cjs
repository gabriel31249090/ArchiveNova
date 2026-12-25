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
let open=true,mode='ok',calls=[],statusCalls=[],direct=0,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const acct=accounts.find(a=>req.headers.authorization?.includes(a.token))
 if(p==='/auth/v1/user'){if(!acct){res.statusCode=401;res.end('{"message":"No QA account"}');return}res.end(JSON.stringify(acct.user));return}
 if(p.endsWith('/platform_public_settings')){res.end(JSON.stringify({allow_new_ad_requests:open}));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify({id:acct?.user.id,role:acct?.role,username:'qa',display_name:'QA'}));return}
 if(p.endsWith('/ad_requests')&&req.method==='GET'){res.end(JSON.stringify(acct?.role==='ADMIN'?[{id:reqId,advertiser_name:'QA fictício',contact_email:'qa@example.invalid',title:'Proposta fictícia',target_url:'https://example.invalid',placement:'FEED',status:'OPEN'}]:[]));return}
 if(p.endsWith('/ad_requests')&&req.method==='POST'){direct++;res.end('null');return}
 if(p.endsWith('/nova_submit_ad_request')){
   let raw='';for await(const c of req)raw+=c;calls.push(JSON.parse(raw))
   await new Promise(r=>setTimeout(r,250))
   if(mode==='limit'){res.statusCode=400;res.end('{"message":"RATE_LIMITED","code":"P0001"}');return}
   if(mode==='closed'){res.statusCode=403;res.end('{"message":"AD_REQUESTS_CLOSED","code":"42501"}');return}
   res.end(JSON.stringify(reqId));return
 }
 if(p.endsWith('/nova_set_ad_request_status')){
   let raw='';for await(const c of req)raw+=c;statusCalls.push(JSON.parse(raw));res.end('null');return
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
  for(const width of [320,390,1366]){
   for(const role of ['USER','ADMIN']){
    const acct=accounts.find(a=>a.role===role),ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
    await ctx.addCookies([{name:'sb-127-auth-token',value:acct.cookie,url:origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const p=await ctx.newPage();calls=[];statusCalls=[];open=true;mode='ok'
    await p.goto(origin+'/advertise')
    const form=p.locator('.advertise-request-form')
    const submit=form.getByRole('button',{name:'Enviar solicitação'});await submit.waitFor()
    if(role==='USER'){
     const fill=async url=>{await form.getByLabel('Nome / projeto').fill('QA projeto');await form.getByLabel('E-mail de contato').fill('qa@example.invalid');await form.getByLabel('Título do anúncio').fill('QA título');await form.getByLabel('Link de destino').fill(url);await form.getByLabel('Observações').fill('Dados fictícios')}
     await fill('http://127.0.0.1/');await submit.click();await p.getByText('Informe um link público válido (http ou https).').waitFor();eq(calls.length,0)
     await fill('https://example.invalid/qa')
     // Dispatch two submit events synchronously to verify the client guard.
     await form.evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
     await p.getByText('Solicitação enviada.',{exact:false}).waitFor()
     eq(calls.length,1);eq(calls[0].destination,'https://example.invalid/qa');eq('requester_id' in calls[0],false);eq('status' in calls[0],false);eq(direct,0)
     eq(await p.getByRole('heading',{name:'Campanhas e solicitações'}).count(),0)
     mode='limit';await fill('https://example.invalid/second');await submit.click();await p.getByText('Limite diário de propostas atingido. Tente amanhã.').waitFor()
     eq(await form.getByLabel('Título do anúncio').inputValue(),'QA título')
     mode='closed';await submit.click();await p.getByText('Novas solicitações de publicidade estão temporariamente fechadas.').waitFor()
     {const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,over:[...document.querySelectorAll('body *')].filter(x=>x.getBoundingClientRect().right>innerWidth+4).slice(0,8).map(x=>[x.tagName,x.className,x.getBoundingClientRect().right])}));if(layout.scroll>width+1)console.log('overflow',width,role,layout);eq(layout.scroll<=width+1,true)}
     open=false;await p.reload();await p.getByRole('button',{name:'Solicitações fechadas'}).waitFor();eq(await p.getByRole('button',{name:'Solicitações fechadas'}).isDisabled(),true)
    }else{
     const select=p.getByLabel('Estado da solicitação: Proposta fictícia')
     await select.waitFor();await select.selectOption('APPROVED');await p.getByText('Status da solicitação atualizado.').waitFor()
     eq(statusCalls.length,1);eq(statusCalls[0].next_status,'APPROVED');eq(await select.inputValue(),'APPROVED')
     const menu=p.getByRole('button',{name:'Abrir menu',exact:true});await menu.click()
     eq(await p.locator('#nova-header-navigation').getByRole('link',{name:'Admin Center'}).isVisible(),true)
     await p.getByRole('button',{name:'Fechar menu',exact:true}).click()
     {const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,over:[...document.querySelectorAll('body *')].filter(x=>x.getBoundingClientRect().right>innerWidth+4).slice(0,8).map(x=>[x.tagName,x.className,x.getBoundingClientRect().right])}));if(layout.scroll>width+1)console.log('overflow',width,role,layout);eq(layout.scroll<=width+1,true)}
     await auditAccessibilityState(p,'admin-ad-request')
     if(process.env.NOVA_QA_SCREENSHOTS){await select.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/proposal-admin-'+width+'.png'})}
    }
    await ctx.close()
   }
  }
  console.log('Ad proposal UI assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
