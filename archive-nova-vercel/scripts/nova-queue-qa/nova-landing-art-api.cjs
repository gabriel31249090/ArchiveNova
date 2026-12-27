/** Loopback-only schema/identity fixture. No live credentials or database. */
const assert=require('node:assert/strict'),{createServer}=require('node:http'),{spawn}=require('node:child_process'),path=require('node:path')
const origin='http://127.0.0.1:3170',db='http://127.0.0.1:3169'
const users=['aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'].map(id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}))
const tokens=users.map(user=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',role:'authenticated',session_id:user.id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.'))
const cookies=users.map((user,i)=>'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:tokens[i],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url'))
let revision=1,notice={title:'Synthetic published notice',body:'Text only',destination:'partners',enabled:true},saved=null,writes=0,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname,actor=tokens.findIndex(t=>(req.headers.authorization||'').includes(t))
 res.setHeader('Content-Type','application/json');res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS')
 if(req.method==='OPTIONS'){res.end();return}
 const reply=v=>res.end(JSON.stringify(v))
 if(p==='/auth/v1/user'){if(actor<0){res.statusCode=401;return reply({message:'No fixture session'})}return reply(users[actor])}
 if(p==='/rest/v1/profiles'){if(actor<0){res.statusCode=401;return reply({message:'No fixture session'})}return reply({...users[actor],role:actor===0?'ADMIN':'USER',username:'qa',status:'ACTIVE',display_name:'QA'})}
 if(p==='/rest/v1/rpc/admin_dashboard')return reply({trust:{open_ad_requests:0,active_campaigns:0}})
 if(p==='/rest/v1/rpc/is_admin')return reply(actor===0)
 if(p==='/rest/v1/rpc/public_get_partner_notice')return reply(notice.enabled?notice:null)
 if(p==='/rest/v1/rpc/nova_landing_art_read'||p==='/rest/v1/rpc/nova_landing_art_write'){
  // Synthetic service-only contract. The production SQL itself is not executed here.
  if(req.headers.apikey!=='sb_secret_fixture'){res.statusCode=403;return reply({message:'service only'})}
  let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
   const a=JSON.parse(body||'{}'),current=saved?.revision===revision&&notice.enabled?saved:null
   if(p.endsWith('_read'))return reply({revision,notice,art:current?{id:current.id,alt:current.alt,...(a.include_bytes?{image:current.image}:{})}:null})
   if(a.actor_id!==users[0].id||a.expected_revision!==revision||!notice.enabled||a.expected_art!==(current?.id||null))return reply(false)
   saved=a.new_art?{revision,id:a.new_art,alt:a.new_alt,image:a.new_image}:null;writes++;return reply(true)
  });return
 }
 if(p==='/rest/v1/rpc/platform_stats')return reply({works:0,fandoms:0,users:0,words:0})
 return reply(p.includes('/rpc/')?{}:[])
})
async function main(){
 await new Promise(ok=>stub.listen(3169,'127.0.0.1',ok))
 const root=path.resolve(__dirname,'../..')
 const disabled=process.env.NOVA_TEST_DISABLED==='true'
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3170'],{cwd:root,env:{...process.env,NOVA_LANDING_ART_ENABLED:disabled?'false':'true',NEXT_PUBLIC_NOVA_LANDING_ART_ENABLED:disabled?'false':'true',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_SECRET_KEY:'sb_secret_fixture'},stdio:'ignore'})
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const endpoint=origin+'/api/nova-landing-art',img=id=>endpoint+'/image?id='+id
  if(disabled){eq((await fetch(endpoint,{headers:{cookie:cookies[0]}})).status,404);eq((await fetch(endpoint,{method:'POST',headers:{cookie:cookies[0],origin},body:'no'})).status,404);eq((await fetch(img('cccccccc-cccc-4ccc-accc-cccccccccccc'))).status,404);eq((await(await fetch(origin)).text()).includes('/api/nova-landing-art/image?id='),false);eq(writes,0);console.log('PASS',checks,'disabled feature assertions');return}
  const ctx=(account=0)=>({cookie:cookies[account],origin,'x-notice-revision':String(revision),'x-art-id':saved?.revision===revision?saved.id:'','x-art-rights':'confirmed','x-art-alt':'Pink%20rectangle','Content-Type':'image/png'})
  const raster=await require('sharp')({create:{width:900,height:450,channels:3,background:'#e28fb3'}}).png().toBuffer()
  eq((await fetch(endpoint)).status,403)
  eq((await fetch(endpoint,{headers:{cookie:cookies[1]}})).status,403)
  let r=await fetch(endpoint,{headers:{cookie:cookies[0]}})
  eq(r.status,200);eq((await r.json()).art,null)
  eq((await fetch(endpoint,{method:'POST',headers:ctx(1),body:raster})).status,403)
  eq((await fetch(endpoint,{method:'POST',headers:{...ctx(),'x-art-rights':'no'},body:raster})).status,400)
  eq((await fetch(endpoint,{method:'POST',headers:{...ctx(),'Content-Type':'image/svg+xml'},body:raster})).status,415)
  eq((await fetch(endpoint,{method:'POST',headers:ctx(),body:'bad image'})).status,400)
  eq(writes,0)
  r=await fetch(endpoint,{method:'POST',headers:ctx(),body:raster})
  eq(r.status,200);const {art}=await r.json();eq(art.alt,'Pink rectangle');eq(writes,1)
  r=await fetch(img(art.id));eq(r.status,200);eq(r.headers.get('content-type'),'image/webp');eq((await require('sharp')(Buffer.from(await r.arrayBuffer())).metadata()).width,900)
  eq(r.headers.get('cache-control'),'private, no-store, max-age=0')
  const landing=await(await fetch(origin)).text()
  eq(landing.includes('/api/nova-landing-art/image?id='+art.id),true)
  eq((await fetch(endpoint,{method:'POST',headers:{...ctx(),'x-art-id':''},body:raster})).status,409)
  // Any changed notice revision hides both old image and stale page asset URL.
  revision++;notice={...notice,title:'Replacement notice'}
  eq((await fetch(img(art.id))).status,404)
  eq((await(await fetch(origin)).text()).includes('/api/nova-landing-art/image?id='+art.id),false)
  revision++;notice={...notice,title:'Synthetic published notice'}
  eq((await fetch(img(art.id))).status,404)
  r=await fetch(endpoint,{method:'POST',headers:ctx(),body:raster});eq(r.status,200);const second=(await r.json()).art;eq(second.id!==art.id,true)
  eq((await fetch(img(second.id))).status,200)
  r=await fetch(endpoint,{method:'DELETE',headers:ctx()});eq(r.status,200)
  eq((await fetch(img(second.id))).status,404);eq(writes,3)
  console.log('PASS',checks,'loopback API and rendered landing assertions; synthetic schema contract only.')
  if(process.env.NOVA_CHROMIUM){
   const {chromium}=require('playwright')
   const browser=await chromium.launch({headless:true,executablePath:process.env.NOVA_CHROMIUM})
   try{
    for(const width of [320,1366]){
     const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
     await context.addCookies([{name:'sb-127-auth-token',value:cookies[0].slice(cookies[0].indexOf('=')+1),url:origin,sameSite:'Lax'}])
     await context.route('**/*',r=>{const url=new URL(r.request().url());return [origin,db].includes(url.origin)||['blob:','data:'].includes(url.protocol)?r.continue():r.abort()})
     const page=await context.newPage();await page.goto(origin+'/admin/ads')
     const panel=page.locator('.managed-partner-art');await panel.getByRole('heading',{name:'Imagem do aviso público'}).waitFor({timeout:20000})
     await panel.getByText(notice.title,{exact:true}).waitFor()
     await panel.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:raster})
     await panel.getByLabel('Descrição da imagem (vazia se decorativa)').fill('Pink sample')
     await panel.getByRole('checkbox').check()
     await panel.getByRole('button',{name:'Publicar imagem'}).click()
     await panel.getByText('Imagem publicada no aviso atual.',{exact:true}).waitFor()
     eq(await panel.locator('img').evaluate(async el=>{await el.decode();return el.naturalWidth===900}),true)
     const guest=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
     await guest.route('**/*',r=>{const url=new URL(r.request().url());return [origin,db].includes(url.origin)||['blob:','data:'].includes(url.protocol)?r.continue():r.abort()})
     const visitor=await guest.newPage();await visitor.goto(origin)
     const image=visitor.locator('.nova-landing-notice-art');await image.waitFor()
     eq(await image.evaluate(async el=>{await el.decode();return el.naturalWidth===900}),true)
     eq(await image.getAttribute('alt'),'Pink sample')
     eq(await visitor.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
     if(process.env.NOVA_ART_SCREENSHOTS){require('fs').mkdirSync(process.env.NOVA_ART_SCREENSHOTS,{recursive:true});await panel.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_ART_SCREENSHOTS+'/admin-'+width+'.png'});await image.scrollIntoViewIfNeeded();await visitor.screenshot({path:process.env.NOVA_ART_SCREENSHOTS+'/landing-'+width+'.png'})}
     await panel.getByRole('button',{name:'Remover imagem'}).click()
     await panel.getByText('Imagem removida.',{exact:true}).waitFor()
     await visitor.reload();eq(await visitor.locator('.nova-landing-notice-art').count(),0)
     await context.close();await guest.close()
     console.log('Browser verified public image workflow at',width)
    }
   }finally{await browser.close()}
   console.log('PASS',checks,'combined local API/browser assertions')
  }
 }finally{app.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
