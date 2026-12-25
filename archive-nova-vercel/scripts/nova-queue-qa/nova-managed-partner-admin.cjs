/** Local synthetic fixture for the singleton editor. No real public campaign or database is touched. */
const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const {mkdirSync}=require('node:fs')
const origin='http://127.0.0.1:3140',db='http://127.0.0.1:3139'
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const neutral={title:'Nova Partners',body:'Informações neutras sobre iniciativas da comunidade.',destination:'partners',enabled:true}
let role='ADMIN',state,saves=0,publishCount=0,reads=0,external=0,checks=0,otherWrites=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const reset=()=>{role='ADMIN';state={revision:1,published:{...neutral},draft:{...neutral}};saves=0;publishCount=0;reads=0}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,authenticated=(req.headers.authorization||'').includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json')
 const send=(code,data)=>{res.statusCode=code;res.end(JSON.stringify(data))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p==='/auth/v1/user')return authenticated?send(200,user):send(401,{message:'No test session'})
 if(p==='/rest/v1/profiles')return authenticated?send(200,{...user,role,status:'ACTIVE',username:'qa',display_name:'QA'}):send(401,{message:'No test session'})
 if(p==='/rest/v1/rpc/admin_dashboard')return send(200,{trust:{open_ad_requests:0,active_campaigns:0}})
 if(p.includes('partner_notice')){
   if(!authenticated||role!=='ADMIN')return send(403,{message:'ADMIN_ONLY'})
   if(p.endsWith('/admin_get_partner_notice')){reads++;return send(200,state)}
   let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw||'{}')
   if(b.expected_revision!==state.revision)return send(409,{message:'REVISION_CONFLICT'})
   if(p.endsWith('/admin_save_partner_notice')){
     eq(Object.keys(b).sort(),['expected_revision','p_body','p_destination','p_enabled','p_title'])
     saves++;state={...state,revision:state.revision+1,draft:{title:b.p_title,body:b.p_body,destination:b.p_destination,enabled:b.p_enabled}};return send(200,state)
   }
   if(p.endsWith('/admin_publish_partner_notice')){eq(Object.keys(b),['expected_revision']);publishCount++;state={...state,revision:state.revision+1,published:{...state.draft}};return send(200,state)}
 }
 if(['POST','PATCH','PUT','DELETE'].includes(req.method)&&/ad_campaigns|ad_requests|\/ads\//.test(p))otherWrites++
 return send(200,p.includes('/rpc/')?{}:[])
})
async function main(){
 await new Promise(ok=>stub.listen(3139,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3140'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_QA_AD_PREVIEW:'false',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'ignore'})
 let browser
 const screenshots=process.env.NOVA_QA_SCREENSHOTS;if(screenshots)mkdirSync(screenshots,{recursive:true})
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const make=async(width=390,guest=false)=>{
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   if(!guest)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();external++;return r.abort()})
   const p=await ctx.newPage();await p.goto(origin+'/admin/ads');return {ctx,p}
  }
  for(const width of [320,390,1366]){
   reset();const {ctx,p}=await make(width)
   const panel=p.locator('.managed-partner-admin')
   await panel.getByRole('heading',{name:'Banner público da página inicial'}).waitFor()
   const title=panel.getByLabel('Título do banner'),body=panel.getByLabel('Texto do banner'),destination=panel.getByLabel('Destino do banner'),enabled=panel.getByLabel('Mostrar banner após publicação')
   const save=panel.getByRole('button',{name:'Salvar rascunho do banner público'}),publish=panel.getByRole('button',{name:'Publicar alterações do banner'}),disable=panel.getByRole('button',{name:'Publicar desativação do banner'})
   await title.waitFor();eq(await title.inputValue(),neutral.title);eq(await publish.isDisabled(),true);eq(await save.isDisabled(),true)
   await body.fill('www.example.invalid');eq(await save.isDisabled(),true);eq(await panel.getByText('Links e endereços não são permitidos no texto do aviso.').count(),1)
   await body.fill('');eq(await save.isDisabled(),true)
   await title.fill('Nova notícia');await body.fill('Mensagem neutra para leitores e autores.');await destination.selectOption('faq')
   eq(await destination.locator('option').count(),7);eq(await save.isEnabled(),true);eq(await publish.isDisabled(),true)
   await save.click();await panel.getByText('Rascunho do banner salvo. O conteúdo publicado permanece inalterado.').waitFor()
   eq(saves,1);eq(publishCount,0);eq(state.revision,2);eq(state.published,neutral);eq(state.draft.title,'Nova notícia')
   eq(await panel.locator('.managed-partner-preview').nth(0).getByRole('heading',{name:'Nova Partners'}).count(),1)
   eq(await panel.locator('.managed-partner-preview').nth(1).getByRole('heading',{name:'Nova notícia'}).count(),1)
   const previewHref=panel.locator('.managed-partner-preview').nth(1).getByRole('link')
   eq(await previewHref.getAttribute('href'),'/faq');eq(await previewHref.getAttribute('rel'),'noopener noreferrer')
   await publish.click();await p.getByRole('dialog',{name:'Publicar banner na página inicial?'}).waitFor()
   if(screenshots)await p.screenshot({path:screenshots+'/confirm-'+width+'.png'})
   await p.getByRole('button',{name:'Cancelar',exact:true}).click();eq(publishCount,0)
   await publish.click();await p.getByRole('button',{name:'Publicar banner',exact:true}).click();await panel.getByText('Banner publicado.',{exact:true}).waitFor()
   eq(publishCount,1);eq(state.revision,3);eq(state.published,state.draft);eq(await publish.isDisabled(),true)
   if(screenshots){await panel.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/published-'+width+'.png'})}
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
   await enabled.uncheck();await save.click();await panel.getByText('Rascunho do banner salvo. O conteúdo publicado permanece inalterado.').waitFor()
   eq(state.published.enabled,true);eq(state.draft.enabled,false);eq(await disable.isEnabled(),true)
   await disable.click();await p.getByRole('button',{name:'Desativar banner',exact:true}).click();await panel.getByText('Banner público desativado.',{exact:true}).waitFor()
   eq(state.published.enabled,false);eq(publishCount,2)
   // A stale revision preserves the local form and prevents automatic overwrite.
   await title.fill('Minha edição');state={...state,revision:state.revision+1,draft:{...state.draft,title:'Outra sessão'}}
   await save.click();await panel.getByRole('alert').filter({hasText:'O banner mudou em outra sessão'}).waitFor()
   eq(await title.inputValue(),'Minha edição');eq(await save.isDisabled(),true);eq(await disable.isDisabled(),true)
   await panel.getByRole('button',{name:'Recarregar revisão atual'}).click();await p.getByRole('button',{name:'Recarregar',exact:true}).click()
   await p.waitForFunction(()=>document.querySelector('.managed-partner-form input')?.value==='Outra sessão')
   eq(await title.inputValue(),'Outra sessão');eq(await save.isDisabled(),true);eq(await disable.isEnabled(),true)
   // Lose administrator role after dialog opens but before confirmation.
   await disable.click();await p.getByRole('dialog',{name:'Desativar banner público?'}).waitFor();role='USER'
   await p.getByRole('button',{name:'Desativar banner',exact:true}).click()
   await p.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(publishCount,2)
   eq(await p.locator('.managed-partner-admin').count(),0)
   await ctx.close();console.log('Managed partner viewport',width,'OK')
  }
  for(const denied of ['MODERATOR','USER']){reset();role=denied;const{ctx,p}=await make();await p.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(reads,0);eq(await p.locator('.managed-partner-admin').count(),0);await ctx.close()}
  reset();{const{ctx,p}=await make(390,true);await p.getByRole('heading',{name:'Área administrativa'}).waitFor();eq(reads,0);eq(await p.locator('.managed-partner-admin').count(),0);await ctx.close()}
  eq(otherWrites,0);eq(external,0);console.log('PASS',checks,'managed admin UI assertions; no real campaign writes')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
}
reset();main().catch(e=>{console.error(e);process.exitCode=1})
