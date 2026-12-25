const {chromium}=require('playwright'),{mkdirSync}=require('node:fs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),sharp=require('sharp'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',work='cccccccc-cccc-4ccc-accc-cccccccccccc',admin='qa-cover-secret',bucket='nova-work-covers-private'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
function token(id){const claims={sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'};return [Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')}
const ownerToken=token(owner),otherToken=token(other)
const cookie=id=>'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:id===owner?ownerToken:otherToken,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:user(id)})).toString('base64url')
const objects=new Map(),assets=new Map(),stages=new Map(),retired=new Map();let visibility='private',failBind=false,lostBind=false,failRemove=false,failThumb=false,failStage=false,checks=0
const {randomUUID}=require('node:crypto')
const retire=a=>{if(a)retired.set(a.asset_id,{...a,lease_id:null})}
const eq=(a,b)=>{assert.equal(a,b);checks++}
let coverBackendRequests=0
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,auth=req.headers.authorization||'',isAdmin=auth.includes(admin),actor=auth.includes(ownerToken)?owner:auth.includes(otherToken)?other:null
 if(p.includes('work_cover')||p.includes('cover_upload')||p.includes(bucket))coverBackendRequests++
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD')
 if(req.method==='OPTIONS'){res.end();return}
 const send=(status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
 if(p==='/auth/v1/user')return actor?send(200,user(actor)):send(401,{message:'No QA user'})
 if(p.endsWith('/get_work_detail'))return (actor===owner||visibility==='public')?send(200,{work:{id:work,creator_id:owner,title:'O Arquivo das Estrelas',summary:'Uma história fictícia sobre uma biblioteca entre mundos.',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',author_username:'autorqa',author_display_name:'Autor QA',chapter_count:1,word_count:800,published_at:'2026-01-01',fandoms:[],tags:[]},chapters:[{id:'dddddddd-dddd-4ddd-addd-dddddddddddd',work_id:work,chapter_number:1,title:'Primeiro capítulo',content:'<p>Uma história fictícia de teste.</p>',status:'PUBLISHED',word_count:800}]}):send(200,null)
 if(p.endsWith('/nova_cover_upload_begin'))return actor===owner&&JSON.parse(body).target_work===work?send(200,null):send(403,{message:'COVER_NOT_ALLOWED',code:'42501'})
 if(p.endsWith('/nova_stage_work_cover')){
  const b=JSON.parse(body);if(!isAdmin||b.actor!==owner||b.target_work!==work)return send(403,{message:'denied'})
  if(failStage)return send(400,{message:'WORK_COVER_STORAGE_LIMIT'})
  const base=owner+'/'+work+'/'+b.target_asset
  stages.set(b.target_asset,{asset_id:b.target_asset,work_id:work,face:b.target_face,display_path:base+'/display.webp',thumb_path:base+'/thumb.webp'})
  return send(200,true)
 }
 if(p.endsWith('/nova_claim_retired_work_cover')){
  if(!isAdmin||JSON.parse(body).target_owner!==owner)return send(403,{message:'denied'})
  const limit=2-Array.from(retired.values()).filter(x=>x.lease_id).length
  const selected=Array.from(retired.values()).filter(x=>!x.lease_id).slice(0,Math.max(0,limit))
  for(const row of selected)row.lease_id=randomUUID()
  return send(200,selected)
 }
 if(p.endsWith('/nova_ack_retired_work_cover')){
  const b=JSON.parse(body),row=retired.get(b.target_asset)
  if(!isAdmin||b.target_owner!==owner||!row||b.target_lease!==row.lease_id||objects.has(row.display_path)||objects.has(row.thumb_path))return send(200,false)
  retired.delete(row.asset_id);return send(200,true)
 }
 if(p.endsWith('/nova_bind_work_cover')){
  if(!isAdmin||JSON.parse(body).actor!==owner)return send(403,{message:'denied'})
  if(failBind)return send(500,{message:'QA bind failure'})
  const b=JSON.parse(body),base=owner+'/'+work+'/'+b.target_asset,old=assets.get(b.target_face)
  if(!stages.has(b.target_asset))return send(403,{message:'missing stage'})
  stages.delete(b.target_asset);retire(old)
  assets.set(b.target_face,{asset_id:b.target_asset,face:b.target_face,work_id:work,display_path:base+'/display.webp',thumb_path:base+'/thumb.webp',spine_color:b.target_color})
  if(lostBind)return send(500,{message:'QA committed response lost'})
  return send(200,{old_display:old?.display_path||null,old_thumb:old?.thumb_path||null})
 }
 if(p.endsWith('/nova_unbind_work_cover')){
  const b=JSON.parse(body);if(!isAdmin||b.actor!==owner)return send(403,{message:'denied'});const old=assets.get(b.target_face);assets.delete(b.target_face);retire(old);return send(200,{old_display:old?.display_path||null,old_thumb:old?.thumb_path||null})
 }
 if(p.endsWith('/work_cover_assets')){
  const filter=u.searchParams.get('face')||'',face=filter.replace('eq.','')
  return send(200,(isAdmin||actor===owner||visibility==='public')?(filter.startsWith('eq.')?[assets.get(face)].filter(Boolean):Array.from(assets.values())):[])
 }
 const m=p.match(new RegExp('^/storage/v1/object/(?:authenticated/)?'+bucket+'(?:/(.*))?$'))
 if(m){
  const key=m[1]?decodeURIComponent(m[1]):null
  if(req.method==='POST'){if(!isAdmin||!key)return send(403,{message:'denied'});if(failThumb&&key.endsWith('/thumb.webp'))return send(500,{message:'QA interrupted thumbnail'});objects.set(key,body);return send(200,{Key:bucket+'/'+key})}
  if(req.method==='DELETE'){if(!isAdmin)return send(403,{message:'denied'});if(failRemove)return send(500,{message:'QA remove failure'});const b=JSON.parse(body);for(const k of b.prefixes||[])objects.delete(k);return send(200,[])}
  if(req.method==='GET'){if(!key||!objects.has(key)||!(actor===owner||visibility==='public'))return send(404,{message:'missing'});res.setHeader('Content-Type','image/webp');res.end(objects.get(key));return}
 }
 return send(200,[])
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const off=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3110'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_WORK_COVERS_ENABLED:'false',SUPABASE_URL:db,SUPABASE_SECRET_KEY:admin},stdio:'ignore'})
 try{
  for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:3110')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const before=coverBackendRequests
  for(const method of ['GET','POST','DELETE']){
   const res=await fetch('http://127.0.0.1:3110/api/work-covers/'+work+'/front',{method,headers:{origin:'http://127.0.0.1:3110','content-type':'image/png',cookie:cookie(owner)},...(method==='POST'?{body:Buffer.from('fixture')}: {})})
   eq(res.status,404);eq(res.headers.get('cache-control').includes('no-store'),true)
  }
  eq(coverBackendRequests,before)
 }finally{off.kill()}
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_WORK_COVERS_ENABLED:'true',SUPABASE_URL:db,SUPABASE_SECRET_KEY:admin},stdio:'ignore'})
 const endpoint=origin+'/api/work-covers/'+work+'/front'
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const bytes=await sharp({create:{width:400,height:600,channels:3,background:'#274061'}}).png().toBuffer()
  const put=(who,input=bytes,contentType='image/png',site=origin)=>fetch(endpoint,{method:'POST',headers:{origin:site,'content-type':contentType,...(who?{cookie:cookie(who)}:{})},body:input})
  eq((await put(owner,bytes,'image/png','https://example.invalid')).status,403)
  eq((await put(owner,bytes,'image/gif')).status,415)
  eq((await put(null)).status,401)
  eq((await put(other)).status,403)
  eq((await put(owner,Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status,400)
  eq((await put(owner,Buffer.alloc(4*1024*1024+1))).status,413)
  const good=await put(owner);if(good.status!==200)console.error(await good.clone().text());eq(good.status,200);eq((await good.json()).state,'saved');eq(objects.size,2)
  const old=assets.get('front').display_path
  eq((await fetch(endpoint)).status,404);eq((await fetch(endpoint,{headers:{cookie:cookie(other)}})).status,404)
  const mine=await fetch(endpoint,{headers:{cookie:cookie(owner)}});eq(mine.status,200);eq(mine.headers.get('content-type'),'image/webp');assert(mine.headers.get('cache-control').includes('no-store'));checks++
  eq((await sharp(Buffer.from(await mine.arrayBuffer())).metadata()).format,'webp')
  visibility='public';eq((await fetch(endpoint+'?variant=thumb')).status,200);visibility='private';eq((await fetch(endpoint)).status,404)
  failStage=true;eq((await put(owner)).status,429);eq(objects.size,2);failStage=false
  failThumb=true;eq((await put(owner)).status,503);eq(assets.get('front').display_path,old);eq(objects.size,3);failThumb=false
  failBind=true;eq((await put(owner)).status,503);eq(assets.get('front').display_path,old);eq(objects.size,5);failBind=false
  // Fixture time advances past the conservative stage expiry; SQL validates actual expiry separately.
  for(const [id,row] of stages){stages.delete(id);retire(row)}
  failRemove=true;eq((await put(owner)).status,200);eq(objects.has(old),true);failRemove=false
  for(const row of retired.values())row.lease_id=null
  lostBind=true;eq((await put(owner)).status,503);lostBind=false
  const committed=assets.get('front').display_path
  eq(objects.has(committed),true);eq((await fetch(endpoint,{headers:{cookie:cookie(owner)}})).status,200)
  eq((await put(owner)).status,200);assert.notEqual(assets.get('front').display_path,old);checks++
  eq(objects.has(old),false);eq(objects.has(committed),false);eq(objects.size,2)
  const del=who=>fetch(endpoint,{method:'DELETE',headers:{origin,...(who?{cookie:cookie(who)}:{})}})
  eq((await del(other)).status,403);eq((await del(owner)).status,200);eq(assets.size,0);eq(objects.size,0);eq((await fetch(endpoint,{headers:{cookie:cookie(owner)}})).status,404)
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  try{
   // Use actual Cover Studio UI with mock authenticated API and real image encoding.
   const editor=await browser.newContext({viewport:{width:1440,height:1050},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'})
   await editor.addCookies([{name:'sb-127-auth-token',value:cookie(owner).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
   await editor.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const ep=await editor.newPage();await ep.goto(origin+'/cover-studio?work='+work)
   await ep.getByRole('textbox',{name:'Título',exact:true}).fill('O Arquivo das Estrelas')
   await ep.getByRole('textbox',{name:'Autor',exact:true}).fill('Autor QA')
   await ep.getByRole('textbox',{name:'Sinopse da contracapa'}).fill('Uma biblioteca entre mundos. Uma história fictícia de teste.')
   await ep.getByRole('button',{name:'Vincular capa',exact:true}).click()
   await ep.getByRole('status').filter({hasText:'vinculada'}).waitFor()
   eq(assets.has('front'),true)
   await ep.getByRole('button',{name:'Vincular contracapa',exact:true}).click()
   await ep.getByRole('status').filter({hasText:'vinculada'}).waitFor()
   await ep.waitForFunction(()=>!document.querySelector('.nova-cover-binding button')?.disabled)
   eq(assets.has('back'),true)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await ep.locator('.nova-cover-preview-panel').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/cover-studio-detail.png'})}
   await editor.close()
   visibility='public'
   for(const width of [320,390,1440]){
    const ctx=await browser.newContext({viewport:{width,height:width<500?900:1050},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message))
    await p.goto(origin+'/works/'+work);const art=p.getByAltText('Capa de O Arquivo das Estrelas')
    await art.waitFor();await p.waitForFunction(()=>document.querySelector('.nova-public-cover img')?.complete&&document.querySelector('.nova-public-cover img')?.naturalWidth>0);await p.locator('.nova-public-cover img').evaluate(el=>el.decode());await p.waitForTimeout(100)
    eq(await art.evaluate(el=>el.naturalWidth),1600)
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await p.getByRole('button',{name:'Contracapa',exact:true}).click()
    await p.getByAltText('Contracapa de O Arquivo das Estrelas').waitFor()
    await p.waitForFunction(()=>document.querySelector('.nova-public-cover img')?.complete&&document.querySelector('.nova-public-cover img')?.naturalWidth>0);await p.locator('.nova-public-cover img').evaluate(el=>el.decode());await p.waitForTimeout(100)
    eq(await p.locator('.nova-public-cover img').evaluate(el=>el.naturalWidth),1600)
    await p.getByRole('button',{name:'Capa',exact:true}).click()
    await p.waitForFunction(()=>document.querySelector('.nova-public-cover img')?.complete&&document.querySelector('.nova-public-cover img')?.naturalWidth>0);await p.locator('.nova-public-cover img').evaluate(el=>el.decode());await p.waitForTimeout(100)
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/reader-public-cover-'+width+'.png'})}
    eq(errors.length,0)
    visibility='private';await p.reload();await p.getByText('Esta obra não existe',{exact:false}).waitFor({timeout:10000});eq(await p.locator('.nova-public-cover img').count(),0);visibility='public'
    await ctx.close()
   }
  }finally{await browser.close()}
  console.log('Work cover API + public reader + owner studio mock assertions:',checks)
 }finally{app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
