const assert=require('node:assert/strict'),{createServer}=require('node:http'),{spawn}=require('node:child_process'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const secret='qa-maintenance-secret-long-enough-no-real-key',admin='qa-service-secret'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',work='cccccccc-cccc-4ccc-accc-cccccccccccc',asset='dddddddd-dddd-4ddd-addd-dddddddddddd',lease='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'
let checks=0,calls=[],removes=[],acks=[],mode='normal'
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 const parts=[];for await(const chunk of req)parts.push(chunk)
 const b=parts.length?JSON.parse(Buffer.concat(parts)):null
 const send=(status,data)=>{res.statusCode=status;res.setHeader('content-type','application/json');res.end(JSON.stringify(data))}
 if(p.startsWith('/auth/v1/'))return send(401,{message:'No fixture user'})
 if(!p.includes('/rpc/')&&!p.includes('/storage/'))return send(200,[])
 if(!(req.headers.authorization||'').includes(admin))return send(403,{message:'denied'})
 calls.push(p)
 if(p.endsWith('/nova_media_cleanup_owners')){
  eq(b.max_per_bucket,2)
  if(mode==='transport-error')return send(503,{message:'fixture unavailable'})
  if(mode==='duplicate')return send(200,[{media_kind:'profile',owner_id:owner},{media_kind:'profile',owner_id:owner}])
  if(mode==='bad-owner')return send(200,[{media_kind:'cover',owner_id:'../'}])
  if(mode==='over-cap')return send(200,Array.from({length:5},()=>({media_kind:'cover',owner_id:owner})))
  return send(200,[{media_kind:'profile',owner_id:owner},{media_kind:'cover',owner_id:other}])
 }
 if(p.endsWith('/nova_claim_retired_profile_media')){
  eq(b.target_owner,owner)
  return send(200,[{asset_id:asset,kind:'avatar',poster_path:owner+'/avatar/'+asset+'/poster.webp',animation_path:null,lease_id:lease}])
 }
 if(p.endsWith('/nova_claim_retired_work_cover')){
  eq(b.target_owner,other)
  const base=other+'/'+work+'/'+asset
  return send(200,[{asset_id:asset,work_id:work,face:'front',display_path:mode==='bad-lease'?owner+'/private/file.webp':base+'/display.webp',thumb_path:base+'/thumb.webp',lease_id:lease}])
 }
 if(p.includes('/storage/')&&req.method==='DELETE'){
  removes.push({p,keys:b.prefixes})
  if(mode==='storage-failure'&&p.includes('work-covers'))return send(503,{message:'fixture remove failure'})
  return send(200,[])
 }
 if(p.includes('/nova_ack_retired_')){acks.push({p,b});return send(200,true)}
 return send(404,{message:'unknown fixture'})
})
async function run(){
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const start=async(enabled,customSecret=secret)=>{
  const proc=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_MEDIA_MAINTENANCE_ENABLED:String(enabled),NOVA_MEDIA_MAINTENANCE_SECRET:customSecret,SUPABASE_URL:db,SUPABASE_SECRET_KEY:admin},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin+'/api/internal/media-maintenance',{method:'POST'})).status===404)return proc}catch{}await new Promise(r=>setTimeout(r,200))}
  proc.kill();throw Error('QA server unavailable')
 }
 const stop=async(proc)=>{await new Promise(resolve=>{proc.once('exit',resolve);proc.kill();setTimeout(resolve,2500)})}
 const call=(key,method='POST',body)=>fetch(origin+'/api/internal/media-maintenance',{method,headers:{...(key?{authorization:'Bearer '+key}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
 let app
 try{
  app=await start(false)
  eq((await call(secret)).status,404);eq(calls.length,0);await stop(app);app=null
  app=await start(true,'short')
  eq((await call('short')).status,404);eq(calls.length,0);await stop(app);app=null
  app=await start(true)
  for(const key of [undefined,'wrong',secret.slice(0,-1)+'x']){eq((await call(key)).status,404)}
  eq((await call(secret,'GET')).status,405);eq(calls.length,0)
  const good=await call(secret,'POST',{owner_id:'untrusted-client-owner',path:'untrusted-client-path'})
  eq(good.status,200);eq(good.headers.get('cache-control').includes('no-store'),true)
  eq(await good.json(),{state:'attempted',attempted:2,remaining:0})
  eq(removes.map(r=>r.keys),[[owner+'/avatar/'+asset+'/poster.webp'],[other+'/'+work+'/'+asset+'/display.webp',other+'/'+work+'/'+asset+'/thumb.webp']])
  eq(acks.map(r=>[r.b.target_owner,r.b.target_asset,r.b.target_lease]),[[owner,asset,lease],[other,asset,lease]])
  for(const bad of ['duplicate','bad-owner','over-cap','transport-error']){
   mode=bad;const prev=removes.length;eq((await call(secret)).status,503);eq(removes.length,prev)
  }
  mode='bad-lease';let prev=removes.length
  eq((await call(secret)).status,200);eq(removes.length-prev,1);eq(removes.at(-1).keys,[owner+'/avatar/'+asset+'/poster.webp'])
  mode='storage-failure';prev=acks.length
  const failure=await call(secret);eq(failure.status,200);eq(await failure.json(),{state:'attempted',attempted:2,remaining:0});eq(acks.length-prev,1)
  console.log('Media maintenance API assertions:',checks)
 }finally{if(app)await stop(app);stub.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
