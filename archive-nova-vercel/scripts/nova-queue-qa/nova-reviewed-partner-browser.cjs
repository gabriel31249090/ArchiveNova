/** Local-only QA browser and synthetic RPC fixture; external navigation intercepted. */
const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const {mkdirSync}=require('node:fs')
const origin='http://127.0.0.1:3140',db='http://127.0.0.1:3139'
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const neutral={title:'More connections. More stories. Creative freedom.',body:'Neutral fictional partnership notice.',destination:'partners',enabled:true}
const url='https://www.gutenberg.org/ebooks/1342'
let role='ADMIN',state,reviewed=false,saves=0,publishes=0,externalAttempts=0,mockedNavigation=0,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const reset=()=>{role='ADMIN';state={revision:1,published:{...neutral},draft:{...neutral},external_reviewed:false};reviewed=false;saves=0;publishes=0}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,authenticated=(req.headers.authorization||'').includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json')
 const send=(code,data)=>{res.statusCode=code;res.end(JSON.stringify(data))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p==='/auth/v1/user')return authenticated?send(200,user):send(401,{message:'No test session'})
 if(p==='/rest/v1/profiles')return authenticated?send(200,{...user,role,status:'ACTIVE',username:'qa',display_name:'QA'}):send(401,{message:'No test session'})
 if(p==='/rest/v1/rpc/admin_dashboard')return send(200,{trust:{open_ad_requests:0,active_campaigns:0}})
 if(p==='/rest/v1/rpc/public_get_partner_notice')return send(200,state.published.enabled&&(state.published.destination!=='external'||reviewed)?state.published:null)
 if(p.includes('partner_notice')){
   if(!authenticated||role!=='ADMIN')return send(403,{message:'ADMIN_ONLY'})
   if(p.endsWith('/admin_get_partner_notice'))return send(200,state)
   let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw||'{}')
   if(b.expected_revision!==state.revision)return send(409,{message:'REVISION_CONFLICT'})
   if(p.endsWith('/admin_save_external_partner_notice')){
     eq(Object.keys(b).sort(),['expected_revision','p_body','p_enabled','p_external_url','p_title'])
     eq(b.p_external_url,url);saves++;state={...state,revision:state.revision+1,external_reviewed:false,draft:{title:b.p_title,body:b.p_body,destination:'external',external_url:b.p_external_url,enabled:b.p_enabled}};return send(200,state)
   }
   if(p.endsWith('/admin_publish_partner_notice')){
     if(state.draft.destination==='external'&&!reviewed)return send(403,{message:'PARTNER_URL_REVIEW_REQUIRED'})
     publishes++;state={...state,revision:state.revision+1,published:{...state.draft}};return send(200,state)
   }
 }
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
  for(const width of [320,390,1366]){
   reset();const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(r.request().url()===url){mockedNavigation++;return r.fulfill({status:200,contentType:'text/html',body:'<title>Local fictional book page</title>'})}
     if([origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();externalAttempts++;return r.abort()})
   const p=await ctx.newPage(),landing=await ctx.newPage()
   await landing.goto(origin);const initial=landing.locator('.nova-partner-notice-link')
   await initial.waitFor();eq(await initial.getAttribute('href'),'/partners');eq(await initial.getByText('Learn more →').count(),1);eq(await landing.locator('.nova-ad-preview-zone').count(),0)
   await p.goto(origin+'/admin/ads')
   const panel=p.locator('.managed-partner-admin'),destination=panel.getByLabel('Destino do banner'),save=panel.getByRole('button',{name:'Salvar rascunho do banner público'}),publish=panel.getByRole('button',{name:'Publicar alterações do banner'})
   await destination.waitFor();eq(await destination.locator('option').count(),8);await destination.selectOption('external')
   const input=panel.getByLabel('URL personalizada');await input.waitFor()
   for(const invalid of ['https://example.invalid/','https://www.gutenberg.org/ebooks/1342?utm=x','https://www.gutenberg.org@sample.invalid/ebooks/1342']){
    await input.fill(invalid);eq(await save.isDisabled(),true);eq(await panel.getByRole('link',{name:/Follow the link/}).count(),0)
   }
   await input.fill(url.slice(8));await panel.getByLabel('Título do banner').fill('QA literary resource');eq(await input.inputValue(),url)
   await panel.getByLabel('Texto do banner').fill('Neutral fictional resource notice.')
   const preview=panel.getByRole('link',{name:/Follow the link/})
   eq(await preview.getAttribute('href'),url);eq(await preview.getAttribute('target'),'_blank');eq(await preview.getAttribute('rel'),'noopener noreferrer')
   eq(await panel.getByText(url,{exact:true}).count(),1)
   const n=mockedNavigation;eq(await save.isEnabled(),true);eq(mockedNavigation,n)
   await save.click();await panel.getByText('Rascunho do banner salvo. O conteúdo publicado permanece inalterado.').waitFor()
   eq(saves,1);eq(publishes,0);eq(state.published,neutral);eq(await publish.isDisabled(),true)
   if(screenshots){await panel.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/draft-'+width+'.png'})}
   await landing.reload();await initial.waitFor();eq(await initial.getAttribute('href'),'/partners')
   // Synthetic operator review: never an actual hosted DB or external action.
   reviewed=true;state.external_reviewed=true
   await panel.getByRole('button',{name:'Recarregar revisão atual'}).click()
   await publish.waitFor();await p.waitForFunction(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Publicar alterações do banner')?.disabled===false)
   await publish.click();await p.getByRole('dialog',{name:'Publicar banner na página inicial?'}).waitFor();await p.getByRole('button',{name:'Cancelar',exact:true}).click();eq(publishes,0)
   await publish.click();await p.getByRole('button',{name:'Publicar banner',exact:true}).click();await panel.getByText('Banner publicado.',{exact:true}).waitFor();eq(publishes,1)
   await landing.reload();const cta=landing.getByRole('link',{name:/Follow the link/}).first();await cta.waitFor();eq(await cta.getAttribute('href'),url);eq(await cta.getAttribute('target'),'_blank');eq(await cta.getAttribute('rel'),'noopener noreferrer')
   eq(await cta.getByText('Follow the link ↗',{exact:true}).count(),1);eq(await landing.locator('.nova-ad-preview-zone').count(),0)
   eq(await landing.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
   if(screenshots)await landing.screenshot({path:screenshots+'/landing-'+width+'.png'})
   const tabPromise=ctx.waitForEvent('page');await cta.click();const tab=await tabPromise;await tab.waitForURL(url,{waitUntil:'domcontentloaded'})
   eq(await tab.evaluate(()=>window.opener===null),true);eq(landing.url(),origin+'/');eq(mockedNavigation,n+1);await tab.close()
   // Review revocation hides the external announcement on the next public read.
   reviewed=false;state.external_reviewed=false;await landing.reload();eq(await landing.locator('.nova-partner-notice-link').count(),0)
   await ctx.close();console.log('External reviewer-gated production-shaped viewport',width,'OK')
  }
  eq(externalAttempts,0);eq(mockedNavigation,3)
  console.log('PASS',checks,'external CTA browser assertions; external requests mocked, no hosted mutation')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
}
reset();main().catch(e=>{console.error(e);process.exitCode=1})
