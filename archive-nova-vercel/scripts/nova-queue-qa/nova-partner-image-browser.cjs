/** Local-only UI fixture. Never publishes an advertisement or contacts a live database. */
const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const {mkdirSync}=require('node:fs')
const origin='http://127.0.0.1:3140',db='http://127.0.0.1:3139'
const users=['aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'].map(id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}))
const tokens=users.map(user=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',role:'authenticated',session_id:user.id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.'))
const cookies=users.map((user,i)=>'base64-'+Buffer.from(JSON.stringify({access_token:tokens[i],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url'))
let role='ADMIN',writes=0,metrics=0,checks=0,external=0
let campaign={id:'qa-campaign',advertiser_name:'QA fixture',title:'Synthetic campaign',body:'Fixture text',image_url:null,target_url:'https://example.invalid/',placement:'FEED',status:'DRAFT',impressions:0,clicks:0}
const updated=[]
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname,actor=tokens.findIndex(t=>(req.headers.authorization||'').includes(t))
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,PATCH,DELETE');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(actor<0){res.statusCode=401;res.end(JSON.stringify({message:'No test session'}));return}res.end(JSON.stringify(users[actor]));return}
 if(p==='/rest/v1/profiles'){if(actor<0){res.statusCode=401;res.end(JSON.stringify({message:'No test session'}));return}res.end(JSON.stringify({...users[actor],role,username:'qa',status:'ACTIVE',display_name:'QA'}));return}
 if(p==='/rest/v1/ad_campaigns'&&req.method==='GET'){res.end(JSON.stringify([campaign]));return}
 if(p==='/rest/v1/ad_campaigns'&&req.method==='PATCH'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{const data=JSON.parse(body);assert.deepEqual(Object.keys(data),['image_url']);updated.push(data.image_url);campaign={...campaign,...data};res.end(JSON.stringify({id:campaign.id,image_url:campaign.image_url}))});return}
 if(p==='/rest/v1/rpc/platform_public_settings'){res.end('{}');return}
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
 const upload=await require('sharp')({create:{width:720,height:280,channels:3,background:'#f1a2bf'}}).png().toBuffer()
 for(const width of [320,390,1366]){
  role='ADMIN';const {ctx,page:p}=await make(width)
  await p.getByRole('heading',{name:'Banners e pop-ups'}).waitFor({timeout:20000})
  await p.getByRole('button',{name:'+ Novo',exact:true}).click()
  await p.getByLabel('Título',{exact:true}).fill('Imagem sintética QA')
  await p.getByLabel('Texto',{exact:true}).fill('Prévia local fictícia.')
  await p.locator('.partners-custom-image input[type=file]').setInputFiles({name:'qa.png',mimeType:'image/png',buffer:upload})
  await p.getByText('Imagem preparada apenas neste navegador.',{exact:false}).waitFor()
  const src=await p.locator('.partners-creative img').getAttribute('src')
  eq(src.startsWith('data:image/jpeg;base64,'),true)
  eq(await p.locator('.partners-creative img').evaluate(async img=>{await img.decode();return img.naturalWidth===720&&img.naturalHeight===280}),true)
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  await p.reload();await p.getByRole('button',{name:/Imagem sintética QA/}).click()
  eq(await p.locator('.partners-creative img').getAttribute('src'),src)
  for(const placement of ['LANDING_TOP','HOME','FEED','EXPLORE','READER','SIDEBAR']){
   await p.getByLabel('Posição').selectOption(placement)
   eq(await p.locator('.partners-creative img').getAttribute('src'),src)
  }
  await p.getByLabel('Formato').selectOption('POPUP')
  for(const placement of ['LANDING_TOP','HOME']){
   await p.getByLabel('Posição').selectOption(placement)
   await p.getByRole('button',{name:'Testar pop-up'}).click()
   const popup=p.getByRole('dialog',{name:'Pop-up de demonstração'})
   await popup.waitFor()
   eq(await popup.locator('img').getAttribute('src'),src)
   await p.keyboard.press('Escape')
  }
  eq(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
  await p.getByRole('button',{name:'Remover imagem personalizada'}).click()
  eq(await p.locator('.partners-creative img').count(),0)
  await p.getByRole('button',{name:'Salvar rascunho'}).click()
  await p.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
  await ctx.close();console.log('Image preview checks at',width)
 }
 const {ctx,page:p}=await make(390)
 await ctx.route('https://example.invalid/qa.png',route=>route.fulfill({status:200,contentType:'image/png',body:upload}))
 await p.goto(origin+'/advertise')
 await p.getByRole('heading',{name:'Campanhas e solicitações'}).waitFor()
 await p.getByRole('button',{name:'Adicionar imagem',exact:true}).click()
 const edit=p.locator('.campaign-image-edit')
 await edit.getByLabel('URL da imagem').fill('https://example.invalid/qa.png')
 await edit.getByRole('button',{name:'Visualizar imagem'}).click()
 await edit.locator('img').waitFor()
 eq(await edit.locator('img').evaluate(async img=>{await img.decode();return img.naturalWidth===720}),true)
 await edit.getByRole('button',{name:'Salvar imagem'}).click()
 await p.getByText('Imagem da campanha atualizada.',{exact:true}).waitFor()
 eq(updated,['https://example.invalid/qa.png'])
 await edit.getByRole('button',{name:'Editar imagem'}).click()
 eq(await edit.getByLabel('URL da imagem').inputValue(),'https://example.invalid/qa.png')
 await edit.getByLabel('URL da imagem').fill('')
 await edit.getByRole('button',{name:'Salvar imagem'}).click()
 await edit.getByRole('button',{name:'Adicionar imagem'}).waitFor()
 eq(updated,['https://example.invalid/qa.png',null])
 await ctx.close()
 eq(writes,0);eq(external,0)
 console.log('PASS',checks,'browser checks; no network or campaign publication')
 }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
