/** Local-only UI fixture. Never publishes an advertisement or contacts a live database. */
const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const {mkdirSync}=require('node:fs')
const origin='http://127.0.0.1:3140',db='http://127.0.0.1:3139'
const users=['aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'].map(id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}))
const tokens=users.map(user=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',role:'authenticated',session_id:user.id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.'))
const cookies=users.map((user,i)=>'base64-'+Buffer.from(JSON.stringify({access_token:tokens[i],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url'))
let role='ADMIN',writes=0,metrics=0,checks=0,external=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname,actor=tokens.findIndex(t=>(req.headers.authorization||'').includes(t))
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,PATCH,DELETE');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(actor<0){res.statusCode=401;res.end(JSON.stringify({message:'No test session'}));return}res.end(JSON.stringify(users[actor]));return}
 if(p==='/rest/v1/profiles'){if(actor<0){res.statusCode=401;res.end(JSON.stringify({message:'No test session'}));return}res.end(JSON.stringify({...users[actor],role,username:'qa',status:'ACTIVE',display_name:'QA'}));return}
 if(p==='/rest/v1/rpc/admin_dashboard'){metrics++;res.end(JSON.stringify({trust:{open_ad_requests:0,active_campaigns:0}}));return}
 if(['POST','PATCH','PUT','DELETE'].includes(req.method)&&(p.includes('/ad_campaigns')||p.includes('/ad_requests')||p.includes('/ads/')))writes++
 res.end(p.includes('/rpc/')?'{}':'[]')
})
async function main(){
 await new Promise(ok=>stub.listen(3139,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3140'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_QA_AD_PREVIEW:'false',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'ignore'})
 let browser
 const screenshots=process.env.NOVA_QA_SCREENSHOTS
 if(screenshots)mkdirSync(screenshots,{recursive:true})
 try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 const make=async(width=390,idx=0)=>{
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
  if(idx>=0)await ctx.addCookies([{name:'sb-127-auth-token',value:cookies[idx],url:origin,sameSite:'Lax'}])
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();external++;return r.abort()})
  const page=await ctx.newPage();await page.goto(origin+'/admin/ads');return{ctx,page}
 }
 for(const width of [320,390,1366]){
  role='ADMIN';const {ctx,page:p}=await make(width)
  await p.getByRole('heading',{name:'Banners e pop-ups'}).waitFor({timeout:20000})
  eq(await p.getByText('Prévia privada · sem publicação',{exact:true}).count(),1)
  eq(await p.getByRole('link',{name:'Gerenciar publicidade'}).getAttribute('href'),'/advertise')
  await p.getByRole('button',{name:'+ Novo',exact:true}).click()
  eq(await p.locator('.partners-creative-link').count(),0)
  await p.getByLabel('Título',{exact:true}).fill('Anúncio de teste')
  await p.getByLabel('Texto',{exact:true}).fill('Apenas conteúdo fictício para QA.')
  await p.getByLabel('Imagem (acervo local)').selectOption('reading')
  await p.getByLabel('Destino interno').selectOption('write')
  await p.getByLabel('Texto do botão').fill('Conhecer')
  const writerLink=p.getByRole('link',{name:'Testar destino: Writer (abre em nova aba)',exact:true})
  eq(await writerLink.getAttribute('href'),'/write')
  eq(await writerLink.getAttribute('target'),'_blank')
  eq(await writerLink.getAttribute('rel'),'noopener noreferrer')
  const writerTabPromise=ctx.waitForEvent('page')
  await writerLink.click()
  const writerTab=await writerTabPromise
  await writerTab.waitForURL(origin+'/write',{waitUntil:'domcontentloaded'})
  eq(new URL(writerTab.url()).pathname,'/write')
  eq(await writerTab.evaluate(()=>window.opener===null),true)
  eq(p.url(),origin+'/admin/ads')
  await writerTab.close()

  await p.getByLabel('Início (hora local)').fill('2027-01-01T10:00')
  await p.getByLabel('Fim (hora local)').fill('2026-01-01T10:00')
  eq(await p.getByRole('button',{name:'Salvar rascunho'}).isDisabled(),true)
  await p.getByLabel('Fim (hora local)').fill('2027-02-01T10:00')
  eq(await p.getByRole('button',{name:'Salvar rascunho'}).isEnabled(),true)
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  eq(await p.locator('.partners-creative img').getAttribute('src'),'/nova-mascot/visit-read-context-poster.webp')
  await p.getByRole('button',{name:'Preparar prévia privada'}).click()
  await p.getByRole('button',{name:'Preparar prévia',exact:true}).click()
  await p.getByText('Prévia privada preparada. Nada está publicado.',{exact:true}).waitFor()
  eq(await p.getByText('Banner · Prévia preparada',{exact:true}).count(),1)
  if(screenshots){await p.locator('.partners-admin').scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/editor-'+width+'.png'});await p.locator('.partners-preview').scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/banner-'+width+'.png'})}
  eq(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
  await p.reload();await p.getByRole('button',{name:/Anúncio de teste/}).click()
  eq(await p.getByLabel('Título',{exact:true}).inputValue(),'Anúncio de teste')
  eq(await p.getByLabel('Texto do botão').inputValue(),'Conhecer')
  await p.getByLabel('Formato').selectOption('POPUP')
  eq(await p.getByLabel('Posição').locator('option').count(),2)
  await p.getByRole('button',{name:'Celular',exact:true}).click()
  await p.getByRole('button',{name:'Testar pop-up'}).click()
  await p.getByRole('dialog',{name:'Pop-up de demonstração'}).waitFor()
  const popupWriterLink=p.getByRole('dialog',{name:'Pop-up de demonstração'}).getByRole('link',{name:'Testar destino: Writer (abre em nova aba)',exact:true})
  eq(await popupWriterLink.getAttribute('href'),'/write')
  eq(await popupWriterLink.getAttribute('rel'),'noopener noreferrer')

  if(screenshots)await p.screenshot({path:screenshots+'/popup-'+width+'.png'})
  await p.keyboard.press('Escape')
  eq(await p.getByRole('dialog',{name:'Pop-up de demonstração'}).count(),0)
  eq(await p.getByRole('button',{name:'Testar pop-up'}).evaluate(e=>document.activeElement===e),true)
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  await p.getByRole('button',{name:'Duplicar',exact:true}).click()
  eq(await p.getByLabel('Título',{exact:true}).inputValue(),'Anúncio de teste (cópia)')
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  eq(await p.locator('.partners-draft-row').count(),2)
  await p.getByRole('button',{name:'Excluir rascunho'}).click()
  await p.getByRole('button',{name:'Excluir',exact:true}).click()
  await p.getByText('Rascunho local excluído.',{exact:true}).waitFor()
  eq(await p.locator('.partners-draft-row').count(),1)
  await p.getByRole('button',{name:'Usar modelo de apresentação'}).click()
  eq(await p.getByLabel('Título',{exact:true}).inputValue(),'Conheça o Nova Partners')
  eq(await p.getByLabel('Destino interno').inputValue(),'partners')
  eq(await p.getByLabel('Posição').inputValue(),'LANDING_TOP')
  await p.getByText('Modelo local criado. Edite e salve o rascunho; o anúncio público não muda.',{exact:true}).waitFor()
  const modelLink=p.getByRole('link',{name:'Testar destino: Parcerias (abre em nova aba)',exact:true})
  eq(await modelLink.getAttribute('href'),'/partners')
  eq(await modelLink.getAttribute('target'),'_blank')
  eq(await modelLink.getAttribute('rel'),'noopener noreferrer')
  // Verify the real, same-origin Partners page (no external invite).
  const modelTabPromise=ctx.waitForEvent('page')
  await modelLink.click()
  const modelTab=await modelTabPromise
  await modelTab.waitForURL(origin+'/partners',{waitUntil:'domcontentloaded'})
  eq(new URL(modelTab.url()).pathname,'/partners')
  await modelTab.getByRole('heading',{name:/More connections/}).waitFor()
  eq(await modelTab.locator('.nova-partner-details a[href^="http"]').count(),0)
  eq(await modelTab.locator('.partners-admin').count(),0)
  eq(await modelTab.evaluate(()=>window.opener===null),true)
  eq(p.url(),origin+'/admin/ads')
  await modelTab.close()
  await p.getByLabel('Destino interno').selectOption('faq')
  eq(await p.getByRole('link',{name:'Testar destino: FAQ (abre em nova aba)',exact:true}).getAttribute('href'),'/faq')
  await p.getByLabel('Destino interno').selectOption('none')
  eq(await p.locator('.partners-creative-link').count(),0)
  eq(await p.getByRole('button',{name:'Salvar rascunho'}).isDisabled(),true)
  await p.getByLabel('Destino interno').selectOption('partners')
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  eq(await p.locator('.partners-draft-row').count(),2)
  if(screenshots){await p.locator('.partners-preview').scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/model-'+width+'.png'})}
  // Change to another fictional admin in the same browser storage.
  await ctx.clearCookies();await ctx.addCookies([{name:'sb-127-auth-token',value:cookies[1],url:origin,sameSite:'Lax'}]);await p.reload()
  await p.getByText('Nenhum rascunho salvo.',{exact:true}).waitFor()
  eq(await p.locator('.partners-draft-row').count(),0)
  for(const path of ['/','/home','/advertise']){await p.goto(origin+path);eq(await p.locator('.partners-admin').count(),0);eq(await p.getByText('Anúncio de teste',{exact:true}).count(),0);eq(await p.getByText('Conheça o Nova Partners',{exact:true}).count(),0)}
  await ctx.close()
  console.log('Private admin viewport',width,'OK')
 }
 role='MODERATOR';{const{ctx,page}=await make();await page.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(await page.locator('.partners-admin').count(),0);await ctx.close()}
 role='USER';{const{ctx,page}=await make();await page.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(await page.locator('.partners-admin').count(),0);await ctx.close()}
 role='ADMIN';{const{ctx,page}=await make(390,-1);await page.getByRole('heading',{name:'Área administrativa'}).waitFor();eq(await page.locator('.partners-admin').count(),0);await ctx.close()}
 eq(writes,0);eq(external,0)
 console.log('PASS',checks,'UI assertions; zero campaign or external requests')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
