const {randomUUID}=require('node:crypto'),{chromium}=require('playwright'),{mkdirSync}=require('node:fs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),sharp=require('sharp'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3139',db='http://127.0.0.1:3129',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',staff='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',admin='qa-profile-secret',bucket='nova-profile-media-private'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
function token(id){const c={sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'};return [Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(c)).toString('base64url'),'qa-fixture-signature'].join('.')}
const ownerToken=token(owner),otherToken=token(other),staffToken=token(staff)
const cookie=id=>'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:id===owner?ownerToken:id===staff?staffToken:otherToken,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:user(id)})).toString('base64url')
const objects=new Map(),assets=new Map(),history=new Map(),removeCalls=[],ackCalls=[],claimCalls=[]
let stageFailure=false,stageLimit=false,stageCommitThenFail=false,stagePartialUpload=false,removeFailure=false,partialRemove=false,malformedClaim=false,oversizedClaim=false,failSecondUpload=false,storageLimit=false,retiredChecks=0,delayRemove=0,unsafeRemoveCalls=0
const expireLeases=()=>{for(const item of history.values())if(item.retired&&!item.completed)item.lease_id=null}
const retire=old=>{if(old)history.set(old.asset_id,{...old,retired:true,completed:false,lease_id:null})}
const liveKeys=()=>Array.from(assets.values()).flatMap(item=>[item.poster_path,item.animation_path]).filter(Boolean)
const stagedKeys=()=>Array.from(history.values()).filter(item=>item.staged).flatMap(item=>[item.poster_path,item.animation_path]).filter(key=>key&&objects.has(key))
const unknownKeys=()=>Array.from(objects.keys()).filter(key=>!Array.from(history.values()).some(item=>item.poster_path===key||item.animation_path===key))
let blocked=false,hidden=false,limited=false,failBind=false,commitThenFail=false,checks=0,avatarManifestCalls=0,reportRate=false,reviewHidden=false,reviewQueueCalls=0
const reports=[],reportCalls=[],decisionCalls=[];const lockTime='2026-12-24T12:00:00Z'
const eq=(a,b)=>{assert.equal(a,b);checks++}
const draftId='10101010-1010-4010-8010-101010101010'
const publicId='20202020-2020-4020-8020-202020202020'
const profile={id:owner,username:'qa_author',display_name:'Autor QA',bio:'Perfil fictício para teste de mídia.',created_at:'2026-01-01T00:00:00Z',role:'USER',avatar_url:'https://example.invalid/legacy-avatar.jpg',banner_url:'https://example.invalid/legacy-banner.jpg',favorite_fandoms:['QA Fandom'],featured_work_id:draftId,location:'QA Local',website_url:'https://example.invalid/'}
const settingsCalls=[],settingsUpdates=[];let settingsFail=false,wrongSettingsOwner=false,rawProfileReads=0
const legacy=(kind,actor)=>hidden||reviewHidden&&kind==='banner'||blocked&&actor===other||assets.has(kind)?null:profile[kind+'_url']
const publicProfile=actor=>({...profile,avatar_url:legacy('avatar',actor),banner_url:legacy('banner',actor),featured_work_id:null})
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,auth=req.headers.authorization||'',isAdmin=auth.includes(admin),actor=auth.includes(ownerToken)?owner:auth.includes(otherToken)?other:auth.includes(staffToken)?staff:null
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS,HEAD')
 if(req.method==='OPTIONS'){res.end();return}
 const send=(status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
 if(p==='/auth/v1/user')return actor?send(200,user(actor)):send(401,{message:'No QA user'})
 if(p.endsWith('/get_taxonomy_page'))return send(200,{taxonomy:{id:'cccccccc-cccc-4ccc-accc-cccccccccccc',name:'Fandom QA',slug:'qa',description:'Índice fictício',kind:'FANDOM'},stats:{works:0,words:0,kudos:0,authors:2},works:[],related:[],fandoms:[],authors:[...(blocked&&actor===other?[]:[{id:owner,username:'qa_author',display_name:'Autor QA',avatar_url:legacy('avatar',actor),work_count:0}]),{id:other,username:'qa_second',display_name:'Outro QA',work_count:0}]})
 if(p.endsWith('/nova_profile_avatar_manifest')){avatarManifestCalls++;const ids=JSON.parse(body).target_ids||[];return send(200,ids.filter(id=>!(id===owner&&(hidden||blocked&&actor===other))).map(id=>({owner_id:id,asset_id:id===owner?assets.get('avatar')?.asset_id||null:null})))}
 if(p.endsWith('/get_public_profile'))return blocked&&actor===other?send(403,{message:'PROFILE_BLOCKED'}):send(200,{profile:publicProfile(actor),stats:{works:0,words:0,hits:0,kudos:0,followers:0,following:0},viewer:{is_self:actor===owner,following:false,blocked:false},works:[],series:[],collections:[]})
 if(p.endsWith('/nova_get_my_profile_settings')){
  settingsCalls.push({actor,parameters:body.length?JSON.parse(body.toString()):{}})
  if(!actor||settingsFail)return send(settingsFail?503:403,{message:'QA settings unavailable'})
  return send(200,actor===owner?{...profile,id:wrongSettingsOwner?other:owner}:{id:actor,username:'qa_second',display_name:'Outro QA',avatar_url:null,banner_url:null,featured_work_id:null})
 }
 if(p.endsWith('/update_profile_v2')){
  const values=JSON.parse(body.toString());settingsUpdates.push({actor,values})
  if(actor!==owner)return send(403,{message:'denied'})
  return send(200,profile)
 }
 if(p.endsWith('/profiles')){
  const cols=u.searchParams.get('select')||''
  if(cols.includes('avatar_url')||cols.includes('banner_url')||cols.includes('featured_work_id')||cols==='*'){rawProfileReads++;return send(403,{message:'QA protected profile column'})}
  const p={id:owner,username:profile.username,display_name:profile.display_name,bio:profile.bio,role:'USER',status:'ACTIVE'}
  return send(200,[actor===staff?{...p,id:staff,username:'qa_staff',role:'MODERATOR'}:p])
 }
 if(p.endsWith('/public_work_cards')){
  const filter=u.searchParams.get('creator_id')
  return send(200,actor===owner&&filter==='eq.'+owner?[{id:draftId,title:'QA private draft',status:'DRAFT',visibility:'PRIVATE'},{id:publicId,title:'QA published work',status:'COMPLETE',visibility:'PUBLIC'}]:[])
 }
 if(p.endsWith('/nova_profile_media_visibility'))return send(200,{avatar_allowed:!hidden&&!(blocked&&actor===other),banner_allowed:!hidden&&!reviewHidden&&!(blocked&&actor===other)})
 if(p.endsWith('/nova_report_profile_media')){
  const b=JSON.parse(body);reportCalls.push(b)
  if(actor!==other||blocked||assets.get(b.target_kind)?.asset_id!==b.target_asset)return send(403,{message:'MEDIA_NOT_AVAILABLE'})
  if(reportRate)return send(429,{message:'RATE_LIMITED',code:'P0001'})
  if(reports.some(x=>x.asset_id===b.target_asset))return send(200,'already_reported')
  const id='dddddddd-dddd-4ddd-addd-'+String(reports.length+1).padStart(12,'0')
  reports.push({id,owner_id:b.target_owner,kind:b.target_kind,asset_id:b.target_asset,reason:b.report_reason,details:b.report_details,status:'OPEN',created_at:lockTime,username:profile.username})
  return send(200,'reported')
 }
 if(p.endsWith('/moderation_queue'))return send(200,{items:[]})
 if(p.endsWith('/novashield_staff_queue'))return send(200,{pending:[],flagged:[]})
 if(p.endsWith('/nova_profile_media_review_queue')){
  reviewQueueCalls++
  if(actor!==staff)return send(403,{message:'STAFF_ONLY'})
  return send(200,{reports:reports.filter(x=>['OPEN','REVIEWING'].includes(x.status)).map(x=>({...x,is_current:assets.get(x.kind)?.asset_id===x.asset_id,hidden:x.kind==='banner'&&reviewHidden,owner_active:true})),locks:reviewHidden?[{owner_id:owner,kind:'banner',username:profile.username,updated_at:lockTime}]:[]})
 }
 if(p.endsWith('/nova_review_profile_media_report')){
  const b=JSON.parse(body);decisionCalls.push(b);const r=reports.find(x=>x.id===b.target_report)
  if(actor!==staff||!r)return send(403,{message:'denied'})
  if(b.decision==='HIDE'&&assets.get(r.kind)?.asset_id!==r.asset_id)return send(400,{message:'REPORT_STALE_ASSET'})
  if(b.decision==='HIDE'){r.status='RESOLVED';reviewHidden=true}
  else r.status=b.decision
  return send(200,b.decision)
 }
 if(p.endsWith('/nova_restore_profile_media_lock')){
  const b=JSON.parse(body);decisionCalls.push(b)
  if(actor!==staff||b.expected_updated_at!==lockTime)return send(403,{message:'denied'})
  reviewHidden=false;return send(200,null)
 }
 if(p.endsWith('/nova_profile_media_begin'))return actor===owner&&!hidden?(limited?send(429,{message:'RATE_LIMITED',code:'P0001'}):storageLimit?send(429,{message:'PROFILE_MEDIA_STORAGE_LIMIT',code:'P0001'}):send(200,null)):send(403,{message:'PROFILE_MEDIA_NOT_ALLOWED',code:'42501'})
 if(p.endsWith('/nova_stage_profile_media')){
  const b=JSON.parse(body);if(!isAdmin||b.actor!==owner||hidden||history.has(b.target_asset))return send(403,{message:'denied'})
  if(stageFailure)return send(503,{message:'QA stage failure'})
  if(stageLimit)return send(429,{message:'PROFILE_MEDIA_STORAGE_LIMIT'})
  const base=owner+'/'+b.target_kind+'/'+b.target_asset
  history.set(b.target_asset,{asset_id:b.target_asset,kind:b.target_kind,poster_path:base+'/poster.webp',animation_path:b.target_animated?base+'/animation.webp':null,staged:true,expired:false,retired:false,completed:false,lease_id:null})
  if(stageCommitThenFail)return send(503,{message:'QA lost stage response'})
  return send(200,true)
 }
 if(p.endsWith('/nova_claim_retired_profile_media')){
  const b=JSON.parse(body);claimCalls.push(b)
  if(!isAdmin||b.target_owner!==owner)return send(403,{message:'denied'})
  const leased=Array.from(history.values()).filter(item=>item.retired&&!item.completed&&item.lease_id).length
  for(const item of Array.from(history.values()).filter(item=>item.staged&&item.expired).slice(0,Math.max(0,2-leased))){item.staged=false;item.retired=true}
  const selected=Array.from(history.values()).filter(item=>item.retired&&!item.completed&&!item.lease_id&&!assets.has(item.asset_id)&&!Array.from(assets.values()).some(a=>a.asset_id===item.asset_id)).slice(0,Math.max(0,2-leased))
  const claims=selected.map(item=>{item.lease_id=randomUUID();return {asset_id:item.asset_id,kind:item.kind,poster_path:item.poster_path,animation_path:item.animation_path,lease_id:item.lease_id}})
  if(malformedClaim&&claims.length)claims[0].poster_path=other+'/avatar/'+claims[0].asset_id+'/poster.webp'
  if(oversizedClaim&&claims.length)return send(200,[...claims,claims[0],claims[0]])
  return send(200,claims)
 }
 if(p.endsWith('/nova_ack_retired_profile_media')){
  const b=JSON.parse(body);if(!isAdmin||b.target_owner!==owner)return send(403,{message:'denied'})
  const item=history.get(b.target_asset)
  const accepted=Boolean(item?.retired&&!item?.completed&&item?.lease_id===b.target_lease&&!liveKeys().includes(item.poster_path)&&!objects.has(item.poster_path)&&(!item.animation_path||!objects.has(item.animation_path)))
  ackCalls.push({...b,accepted})
  if(accepted){item.completed=true;item.lease_id=null}
  return send(200,accepted)
 }
 if(p.endsWith('/nova_bind_profile_media')){
  const b=JSON.parse(body);if(!isAdmin||b.actor!==owner||hidden)return send(403,{message:'denied'})
  if(failBind)return send(500,{message:'QA bind failure'})
  const base=owner+'/'+b.target_kind+'/'+b.target_asset,old=assets.get(b.target_kind)
  const stage=history.get(b.target_asset)
  if(!stage?.staged||stage.expired||stage.kind!==b.target_kind||(!!stage.animation_path)!==(b.target_frames>1))return send(403,{message:'PROFILE_MEDIA_ASSET_REUSE'})
  retire(old)
  assets.set(b.target_kind,{owner_id:owner,kind:b.target_kind,asset_id:b.target_asset,poster_path:base+'/poster.webp',animation_path:b.target_frames>1?base+'/animation.webp':null,frames:b.target_frames,width:b.target_width,height:b.target_height,duration_ms:b.target_duration})
  history.set(b.target_asset,{...assets.get(b.target_kind),retired:false,completed:false,lease_id:null})
  if(commitThenFail)return send(500,{message:'Lost committed response'})
  return send(200,{old_poster:old?.poster_path||null,old_animation:old?.animation_path||null})
 }
 if(p.endsWith('/nova_unbind_profile_media')){
  const b=JSON.parse(body);if(!isAdmin||b.actor!==owner)return send(403,{message:'denied'})
  const old=assets.get(b.target_kind);retire(old);assets.delete(b.target_kind);return send(200,{old_poster:old?.poster_path||null,old_animation:old?.animation_path||null})
 }
 if(p.endsWith('/profile_media_assets')){
  const filter=u.searchParams.get('kind')||'',kind=filter.replace('eq.','')
  return send(200,(isAdmin||(!hidden&&!(blocked&&actor===other)))?(filter.startsWith('eq.')?[assets.get(kind)].filter(Boolean):Array.from(assets.values())).filter(a=>isAdmin||!reviewHidden||a.kind!=='banner'):[])
 }
 const m=p.match(new RegExp('^/storage/v1/object/(?:authenticated/)?'+bucket+'(?:/(.*))?$'))
 if(m){
  const key=m[1]?decodeURIComponent(m[1]):null
  if(req.method==='POST'){
   if(!isAdmin||!key)return send(403,{message:'denied'});if(!Array.from(history.values()).some(item=>item.staged&&!item.expired&&[item.poster_path,item.animation_path].includes(key)))return send(403,{message:'missing stage'});if(stagePartialUpload&&key.endsWith('/animation.webp'))return send(503,{message:'QA partial upload'});objects.set(key,body)
   if(failSecondUpload&&key.endsWith('/animation.webp'))return send(500,{message:'Lost upload response'})
   return send(200,{Key:bucket+'/'+key})
  }
  if(req.method==='DELETE'){
   if(!isAdmin)return send(403,{message:'denied'})
   const keys=JSON.parse(body).prefixes||[];removeCalls.push(keys)
   // The mock fails tests if application code attempts to delete active,
   // never-bound, foreign or unleased keys, even if the API would succeed.
   for(const k of keys){
    if(liveKeys().includes(k)||!Array.from(history.values()).some(item=>item.retired&&!item.completed&&item.lease_id&&(item.poster_path===k||item.animation_path===k))){unsafeRemoveCalls++;return send(403,{message:'UNSAFE_TEST_REMOVE'})}
   }
   if(delayRemove){await new Promise(resolve=>setTimeout(resolve,delayRemove));return send(500,{message:'Mock Storage timeout'})}
   if(removeFailure)return send(500,{message:'Mock Storage failure'})
   for(const k of (partialRemove?keys.slice(0,1):keys))objects.delete(k)
   return send(200,[])
  }
  if(req.method==='GET'){if(!key||!objects.has(key)||hidden||reviewHidden&&key.includes('/banner/')||blocked&&actor===other||!Array.from(assets.values()).some(a=>a.poster_path===key||a.animation_path===key))return send(404,{message:'missing'});res.setHeader('Content-Type','image/webp');res.end(objects.get(key));return}
 }
 return send(200,[])
})
async function gif(){const width=64,h=48,frames=4,b=Buffer.alloc(width*h*frames*3);for(let frame=0;frame<frames;frame++)for(let i=0;i<width*h;i++){const o=(frame*width*h+i)*3;b[o]=frame*57;b[o+1]=i%70;b[o+2]=120}return sharp(b,{raw:{width,height:h*frames,channels:3,pageHeight:h}}).gif({delay:[250,250,250,250]}).toBuffer()}
;(async()=>{
 await new Promise(ok=>stub.listen(3129,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3139'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_PROFILE_MEDIA_ENABLED:'true',SUPABASE_URL:db,SUPABASE_SECRET_KEY:admin},stdio:'ignore'})
 const endpoint=origin+'/api/profile-media/'+owner+'/avatar',banner=origin+'/api/profile-media/'+owner+'/banner'
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  if(process.env.NOVA_QA_FLAG_OFF==='1'){
   const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
   try{
    for(const [who,route] of [[other,'/users/qa_author'],[staff,'/moderation']]){
     const ctx=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'})
     await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(who).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
     await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
     const p=await ctx.newPage();await p.goto(origin+route);await p.locator('main h1').waitFor()
     if(route==='/moderation')await p.getByText('Fila de moderação',{exact:true}).waitFor()
     else await p.getByRole('heading',{name:'Autor QA',exact:true}).waitFor()
     eq(await p.locator('.nova-media-report,.nova-media-review').count(),0);await ctx.close()
    }
    eq(reportCalls.length,0);eq(reviewQueueCalls,0)
    const ctx=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'})
    await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(owner).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const page=await ctx.newPage();await page.goto(origin+'/settings/profile')
    await page.getByLabel('Avatar por URL').waitFor()
    eq(await page.getByLabel('Avatar por URL').inputValue(),profile.avatar_url)
    eq(await page.getByLabel('Obra destacada').inputValue(),draftId)
    eq(settingsCalls.every(call=>call.actor===owner&&Object.keys(call.parameters).length===0),true)
    eq(rawProfileReads,0);await ctx.close()
   }finally{await browser.close()}
   console.log('Profile media flag-off assertions:',checks);return
  }
  const bytes=await gif(),png=await sharp({create:{width:640,height:320,channels:3,background:'#572541'}}).png().toBuffer()
  const put=(who,input=bytes,type='image/gif',site=origin,url=endpoint)=>fetch(url,{method:'POST',headers:{origin:site,'content-type':type,...(who?{cookie:cookie(who)}:{})},body:input})
  eq((await put(owner,bytes,'image/gif','https://example.invalid')).status,403)
  eq((await put(owner,bytes,'video/mp4')).status,415)
  eq((await put(null)).status,401);eq((await put(other)).status,403)
  eq((await put(owner,Buffer.from('<svg/>'),'image/png')).status,400)
  eq((await put(owner,Buffer.alloc(4*1024*1024+1))).status,413)
  limited=true;eq((await put(owner)).status,429);limited=false
  const good=await put(owner);if(good.status!==200)console.error(await good.clone().text());eq(good.status,200);const info=await good.json();eq(info.state,'saved');eq(info.frames,4);eq(objects.size,2)
  const old=assets.get('avatar').poster_path,poster=await fetch(endpoint),animation=await fetch(endpoint+'?variant=animation');eq(poster.status,200);eq(animation.status,200);eq(poster.headers.get('content-type'),'image/webp');eq(poster.headers.get('cache-control').includes('no-store'),true)
  eq((await sharp(Buffer.from(await poster.arrayBuffer())).metadata()).pages,undefined)
  eq((await sharp(Buffer.from(await animation.arrayBuffer()),{animated:true}).metadata()).pages,4)
  eq((await fetch(endpoint+'?v='+info.asset_id)).status,200);eq((await fetch(endpoint+'?v=malformed')).status,404)
  blocked=true;eq((await fetch(endpoint,{headers:{cookie:cookie(other)}})).status,404);blocked=false;hidden=true;eq((await fetch(endpoint)).status,404);hidden=false
  const cleanupBefore=checks
  // Never-bound uploads are not evidence of retirement. Do not attempt
  // deletion after upload or bind errors (even if the response is lost).
  const removesBefore=removeCalls.length
  failBind=true;eq((await put(owner)).status,503);eq(assets.get('avatar').poster_path,old);eq(objects.size,4);failBind=false
  eq(removeCalls.length,removesBefore);eq(stagedKeys().length,2)
  failSecondUpload=true;eq((await put(owner)).status,503);failSecondUpload=false
  eq(assets.get('avatar').poster_path,old);eq(removeCalls.length,removesBefore);eq(stagedKeys().length,4)
  const unknownBefore=stagedKeys()
  // Lost committed response: only the transactionally retired old UUID
  // can be collected; keep the new currently bound UUID and every unknown.
  commitThenFail=true;eq((await put(owner)).status,503);commitThenFail=false
  eq(objects.has(assets.get('avatar').poster_path),true);eq(objects.has(old),false)
  eq(ackCalls.at(-1).accepted,true);eq(history.get(info.asset_id).completed,true)
  eq(unknownBefore.every(key=>objects.has(key)),true)
  eq((await fetch(endpoint+'?v='+info.asset_id)).status,404);eq((await fetch(endpoint+'?v='+assets.get('avatar').asset_id)).status,200)
  // Storage failure leaves durable lease and never acknowledges; a later
  // storage-quota rejection runs bounded retry before the next upload.
  let retired=assets.get('avatar');let ackBefore=ackCalls.length
  removeFailure=true;eq((await put(owner)).status,200);removeFailure=false
  eq(history.get(retired.asset_id).completed,false);eq(objects.has(retired.poster_path),true);eq(ackCalls.length,ackBefore)
  eq(liveKeys().every(key=>objects.has(key)),true)
  expireLeases();storageLimit=true;eq((await put(owner)).status,429);storageLimit=false
  eq(history.get(retired.asset_id).completed,true);eq(objects.has(retired.poster_path),false);eq(liveKeys().every(key=>objects.has(key)),true)
  // A Storage success that leaves one exact key readable is not enough;
  // DB ack rejects and a fresh lease completes the deletion.
  retired=assets.get('avatar');partialRemove=true;eq((await put(owner)).status,200);partialRemove=false
  eq(objects.has(retired.poster_path),false);eq(objects.has(retired.animation_path),true);eq(ackCalls.at(-1).accepted,false)
  eq(history.get(retired.asset_id).completed,false)
  expireLeases();storageLimit=true;eq((await put(owner)).status,429);storageLimit=false
  eq(objects.has(retired.animation_path),false);eq(history.get(retired.asset_id).completed,true)
  // Fail closed if a forged/buggy claim contains a foreign exact-key path
  // or a batch larger than the server-defined two asset bound.
  retired=assets.get('avatar');let removeBefore=removeCalls.length
  malformedClaim=true;eq((await put(owner)).status,200);malformedClaim=false
  eq(removeCalls.length,removeBefore);eq(objects.has(retired.poster_path),true)
  expireLeases();storageLimit=true;oversizedClaim=true;eq((await put(owner)).status,429);oversizedClaim=false;storageLimit=false
  eq(removeCalls.length,removeBefore);eq(objects.has(retired.poster_path),true)
  expireLeases();storageLimit=true;eq((await put(owner)).status,429);storageLimit=false
  eq(history.get(retired.asset_id).completed,true);eq(objects.has(retired.poster_path),false)
  eq(unknownBefore.every(key=>objects.has(key)),true);eq(liveKeys().every(key=>objects.has(key)),true)
  // A hung Storage API must not indefinitely block a successful profile
  // update. The cleanup client's whole-operation deadline is four seconds.
  retired=assets.get('avatar');ackBefore=ackCalls.length;delayRemove=5000
  const began=Date.now();eq((await put(owner)).status,200);const elapsed=Date.now()-began;delayRemove=0
  eq(elapsed>=3300&&elapsed<4900,true)
  eq(history.get(retired.asset_id).completed,false);eq(ackCalls.length,ackBefore)
  eq(liveKeys().every(key=>objects.has(key)),true)
  await new Promise(resolve=>setTimeout(resolve,1200))
  expireLeases();storageLimit=true;eq((await put(owner)).status,429);storageLimit=false
  eq(history.get(retired.asset_id).completed,true)
  eq(unsafeRemoveCalls,0)
  // Only expired staged records may be collected; untracked legacy keys survive.
  const stageCheckStart=checks,legacyKey=owner+'/avatar/'+randomUUID()+'/poster.webp'
  objects.set(legacyKey,bytes)
  const stageIds=Array.from(history.values()).filter(item=>item.staged).map(item=>item.asset_id)
  eq(stageIds.length,2);eq(unknownKeys().includes(legacyKey),true)
  stageFailure=true;const beforeStageObjects=objects.size;eq((await put(owner)).status,503);stageFailure=false;eq(objects.size,beforeStageObjects)
  for(const id of stageIds)history.get(id).expired=true
  stageLimit=true;eq((await put(owner)).status,429);stageLimit=false
  eq(stageIds.every(id=>history.get(id).completed),true)
  eq(unknownBefore.every(key=>!objects.has(key)),true)
  eq(objects.has(legacyKey),true);eq(liveKeys().every(key=>objects.has(key)),true)
  const stageBefore=objects.size;stageCommitThenFail=true;eq((await put(owner)).status,503);stageCommitThenFail=false
  eq(objects.size,stageBefore);eq(Array.from(history.values()).filter(item=>item.staged).length,1)
  stagePartialUpload=true;eq((await put(owner)).status,503);stagePartialUpload=false
  eq(stagedKeys().length,1);eq(liveKeys().every(key=>objects.has(key)),true)
  const moreStages=Array.from(history.values()).filter(item=>item.staged)
  eq(moreStages.length,2);for(const item of moreStages)item.expired=true
  stageLimit=true;eq((await put(owner)).status,429);stageLimit=false
  eq(moreStages.every(item=>item.completed),true);eq(objects.size,stageBefore)
  eq(unsafeRemoveCalls,0)
  console.log('Staged media HTTP assertions:',checks-stageCheckStart)
  retiredChecks=stageCheckStart-cleanupBefore
  console.log('Retired media HTTP failure/claim/retry assertions:',retiredChecks)
  eq((await put(owner,png,'image/png',origin,banner)).status,200);eq(assets.has('banner'),true)
  eq((await fetch(banner+'?variant=animation')).status,404)
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  try{
   const editor=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:2,serviceWorkers:'block',reducedMotion:'reduce'})
   await editor.addCookies([{name:'sb-127-auth-token',value:cookie(owner).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
   await editor.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const ep=await editor.newPage();await ep.goto(origin+'/settings/profile')
   const file=ep.getByLabel('Enviar avatar',{exact:true});await file.waitFor()
   const legacyChecksBefore=checks
   eq(await ep.getByLabel('Avatar por URL').inputValue(),profile.avatar_url)
   eq(await ep.getByLabel('Banner por URL').inputValue(),profile.banner_url)
   eq(await ep.getByLabel('Obra destacada').inputValue(),draftId)
   eq(await ep.getByLabel('Obra destacada').locator('option[value="'+draftId+'"]').count(),1)
   eq(settingsCalls.length>=1,true)
   eq(settingsCalls.every(call=>call.actor===owner&&Object.keys(call.parameters).length===0),true)
   eq(rawProfileReads,0)
   await ep.getByRole('button',{name:'Salvar perfil'}).click()
   await ep.getByText('Perfil atualizado.',{exact:true}).waitFor()
   eq(settingsUpdates.length,1)
   eq(settingsUpdates[0].actor,owner)
   eq(settingsUpdates[0].values.next_avatar_url,profile.avatar_url)
   eq(settingsUpdates[0].values.next_banner_url,profile.banner_url)
   eq(settingsUpdates[0].values.next_featured_work,draftId)
   console.log('Owner settings stored link/draft/own-only RPC assertions:',checks-legacyChecksBefore)
   const before=assets.get('avatar').asset_id
   await file.setInputFiles({name:'synthetic-avatar.gif',mimeType:'image/gif',buffer:bytes})
   eq(assets.get('avatar').asset_id,before)
   await ep.getByRole('button',{name:'Enviar ao perfil público',exact:true}).first().click()
   await ep.getByRole('status').filter({hasText:'Imagem pública atualizada'}).waitFor()
   eq(assets.get('avatar').asset_id!==before,true)
   eq(assets.get('avatar').frames,4)
   eq(await ep.getByRole('button',{name:'Denunciar imagem do perfil'}).count(),0)
   eq(await ep.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await ep.locator('[aria-label="Imagens do perfil"]').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/profile-media-settings-390.png'})
   await editor.close()
   for(const scenario of ['wrong-owner','read-error']){
    wrongSettingsOwner=scenario==='wrong-owner';settingsFail=scenario==='read-error'
    const gate=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'})
    await gate.addCookies([{name:'sb-127-auth-token',value:cookie(owner).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
    await gate.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const page=await gate.newPage();await page.goto(origin+'/settings/profile')
    await page.getByRole('heading',{name:'Não foi possível carregar seu perfil.'}).waitFor()
    eq(await page.getByRole('button',{name:'Salvar perfil'}).count(),0)
    eq(await page.getByLabel('Avatar por URL').count(),0)
    eq(await page.getByRole('button',{name:'Tentar novamente'}).count(),1)
    await gate.close()
   }
   settingsFail=false;wrongSettingsOwner=false
   eq(settingsUpdates.length,1)
   for(const width of [320,390,1366]){
    const ctx=await browser.newContext({viewport:{width,height:width<500?850:960},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'no-preference'})
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const page=await ctx.newPage(),requests=[],errs=[];page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errs.push(e.message))
    await page.goto(origin+'/users/qa_author');const img=page.getByAltText('Avatar de Autor QA');await img.waitFor();await page.waitForFunction(()=>document.querySelector('.profile-avatar-large img')?.naturalWidth>0)
    const toggle=page.getByRole('button',{name:'Reproduzir animações deste perfil'});await toggle.waitFor()
    eq(requests.some(x=>x.includes('variant=animation')),false)
    eq(requests.some(x=>x.includes('example.invalid/legacy')),false)
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    eq(await page.evaluate(()=>document.querySelector('.profile-identity .eyebrow').getBoundingClientRect().top>=document.querySelector('.profile-cover').getBoundingClientRect().bottom),true)
    await toggle.click();await page.waitForFunction(()=>document.querySelector('.profile-avatar-large img')?.getAttribute('src')?.includes('variant=animation'))
    eq(requests.some(x=>x.includes('variant=animation')),true)
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('.profile-avatar-large img')?.getAttribute('src')?.includes('variant=poster'))
    eq(await page.getByRole('button',{name:'Pausar animações'}).count(),0)
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/profile-media-'+width+'.png'})}
    eq(await page.getByRole('button',{name:'Denunciar imagem do perfil'}).count(),0);eq(errs.length,0);await ctx.close()
   }
   const asPage=async (who,width=390)=>{
    const ctx=await browser.newContext({viewport:{width,height:850},deviceScaleFactor:width<500?2:1,serviceWorkers:'block'})
    await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(who).split('=').slice(1).join('='),url:origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    return {ctx,page:await ctx.newPage()}
   }
   const reader=await asPage(other);await reader.page.goto(origin+'/users/qa_author')
   const reportButton=reader.page.getByRole('button',{name:'Denunciar imagem do perfil'});await reportButton.click()
   const form=reader.page.locator('.nova-media-report form');await form.waitFor()
   eq(await form.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>=280&&r.left>=0&&r.right<=innerWidth&&e.scrollWidth<=e.clientWidth+1}),true)
   eq(await reader.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   eq(await form.getByLabel('Imagem').locator('option').count(),2)
   await form.getByLabel('Detalhes (opcional)').fill('Relato fictício cancelado');await form.getByRole('button',{name:'Cancelar'}).click();eq(reportCalls.length,0)
   await reportButton.click();await form.getByLabel('Motivo').selectOption('SPAM');await form.getByLabel('Detalhes (opcional)').fill('Relato QA sobre avatar')
   reportRate=true;await form.getByRole('button',{name:'Enviar denúncia'}).click();await reader.page.getByRole('status').filter({hasText:'Limite temporário'}).waitFor();eq(await form.getByLabel('Detalhes (opcional)').inputValue(),'Relato QA sobre avatar')
   reportRate=false;if(process.env.NOVA_QA_SCREENSHOTS)await form.scrollIntoViewIfNeeded(),await reader.page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/profile-report-390.png'})
   await form.getByRole('button',{name:'Enviar denúncia'}).click();await reader.page.getByRole('status').filter({hasText:'Denúncia enviada'}).waitFor();eq(reports.length,1);eq(reportCalls.at(-1).target_asset,assets.get('avatar').asset_id)
   await reportButton.click();await form.getByLabel('Imagem').selectOption('banner');await form.getByLabel('Motivo').selectOption('OTHER');await form.getByRole('button',{name:'Enviar denúncia'}).click();await reader.page.getByRole('status').filter({hasText:'Denúncia enviada'}).waitFor();eq(reports.length,2)
   await reader.page.goto(origin+'/moderation');await reader.page.getByText('Você não tem acesso à moderação.').waitFor();eq(reviewQueueCalls,0);await reader.ctx.close()
   await put(owner);const mod=await asPage(staff,1366);await mod.page.goto(origin+'/moderation')
   const panel=mod.page.getByRole('region',{name:'Moderação de imagens de perfil'});await panel.waitFor()
   eq(reviewQueueCalls,0);await panel.getByRole('button',{name:'Abrir fila de imagens'}).click()
   const stale=panel.locator('article').filter({hasText:'A versão denunciada foi substituída ou removida.'});await stale.waitFor()
   eq(await stale.getByRole('button',{name:'Ocultar imagem'}).isDisabled(),true)
   eq(await stale.locator('img').count(),0)
   const bannerCard=panel.locator('article').filter({hasText:'Banner de'});await bannerCard.waitFor()
   await mod.page.waitForFunction(()=>Array.from(document.querySelectorAll('.nova-media-review-poster')).some(e=>e.naturalWidth>0))
   eq(await bannerCard.getByRole('button',{name:'Ocultar imagem'}).isEnabled(),true)
   eq(await bannerCard.locator('img').getAttribute('src'),'/api/profile-media/'+owner+'/banner?variant=poster&v='+assets.get('banner').asset_id)
   if(process.env.NOVA_QA_SCREENSHOTS){await panel.scrollIntoViewIfNeeded();await mod.page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/media-review-1366.png'})}
   await bannerCard.getByRole('button',{name:'Ocultar imagem'}).click();await mod.page.getByRole('dialog',{name:'Ocultar esta imagem?'}).getByRole('button',{name:'Cancelar'}).click()
   eq(decisionCalls.length,0);await bannerCard.getByRole('button',{name:'Ocultar imagem'}).click();await mod.page.getByRole('dialog',{name:'Ocultar esta imagem?'}).getByRole('button',{name:'Ocultar imagem'}).click()
   await panel.getByRole('button',{name:'Restaurar permissão'}).waitFor();eq(reviewHidden,true);eq(decisionCalls.length,1);eq((await fetch(banner)).status,404)
   await panel.getByRole('button',{name:'Restaurar permissão'}).click();await mod.page.getByRole('dialog',{name:'Restaurar banner?'}).getByRole('button',{name:'Restaurar permissão'}).click()
   await panel.getByText('Nenhum bloqueio ativo.').waitFor();eq(reviewHidden,false);eq((await fetch(banner)).status,200)
   await stale.getByRole('button',{name:'Descartar denúncia'}).click();await panel.getByText('Nenhuma denúncia pendente.').waitFor();eq(reports.every(x=>!['OPEN','REVIEWING'].includes(x.status)),true)
   await mod.ctx.close()
   const ctx=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'})
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage(),avatarReq=[];page.on('request',r=>avatarReq.push(r.url()))
   const count=avatarManifestCalls
   await page.goto(origin+'/fandoms/qa')
   const section=page.locator('.taxonomy-authors-v47');await section.waitFor();await section.scrollIntoViewIfNeeded()
   await page.waitForFunction(()=>document.querySelector('.taxonomy-authors-v47 img')?.naturalWidth>0)
   eq(avatarManifestCalls-count,1);eq(avatarReq.some(x=>x.includes('/api/profile-media/')&&x.includes('variant=poster')),true)
   eq(avatarReq.some(x=>x.includes('variant=animation')),false);eq(avatarReq.some(x=>x.includes('example.invalid/legacy')),false)
   if(process.env.NOVA_QA_SCREENSHOTS)await section.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/taxonomy-avatar-390.png'})
   hidden=true;await page.reload();await section.waitFor();await section.scrollIntoViewIfNeeded();await page.waitForTimeout(250)
   eq(await section.locator('img').count(),0);eq(avatarReq.some(x=>x.includes('example.invalid/legacy')),false);hidden=false
   await ctx.close()
   eq(rawProfileReads,0)
  }finally{await browser.close()}
  const del=who=>fetch(endpoint,{method:'DELETE',headers:{origin,...(who?{cookie:cookie(who)}:{})}})
  const deleted=assets.get('avatar'),beforeDelete=removeCalls.length
  eq((await del(other)).status,403);eq(removeCalls.length,beforeDelete)
  eq((await del(owner)).status,200);eq(assets.has('avatar'),false);eq((await fetch(endpoint)).status,404)
  eq(history.get(deleted.asset_id).completed,true);eq(objects.has(deleted.poster_path),false);eq(objects.has(deleted.animation_path),false)
  eq(objects.has(legacyKey),true);eq(liveKeys().every(key=>objects.has(key)),true);eq(unsafeRemoveCalls,0)
  console.log('Profile media API + public UI mock assertions:',checks)
 }finally{app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
