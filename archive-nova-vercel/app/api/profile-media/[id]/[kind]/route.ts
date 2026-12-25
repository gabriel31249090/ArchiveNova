import {randomUUID} from 'node:crypto'
import type {NextRequest} from 'next/server'
import {createClient} from '@/lib/supabase/server'
import {createAdminClient} from '@/lib/supabase/admin'
import {reclaimRetiredProfileMedia} from '@/lib/nova-profile-media-retired'
import {normalizeProfileMedia,validateProfileAnimatedWebp,PROFILE_MEDIA_MIMES,PROFILE_MEDIA_UPLOAD_BYTES,PROFILE_POSTER_BYTES,PROFILE_ANIMATION_BYTES,type ProfileMediaKind} from '@/lib/nova-profile-media-normalize'
import {validateStaticCoverImage} from '@/lib/nova-cover-image'
import {privateReply,sameOrigin,InvalidRequest} from '@/lib/nova-queue/request'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const BUCKET='nova-profile-media-private'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
const missing=()=>new Response('Not found',{status:404,headers})
const enabled=()=>process.env.NOVA_PROFILE_MEDIA_ENABLED==='true'
type Params={params:Promise<{id:string;kind:string}>}
function valid(id:string,kind:string):kind is ProfileMediaKind{return uuid.test(id)&&['avatar','banner'].includes(kind)}
function matchesKey(key:unknown,id:string,kind:string,variant?:string):key is string{
 if(typeof key!=='string')return false
 const s=key.split('/')
 return s.length===4&&s[0]===id&&s[1]===kind&&uuid.test(s[2])&&['poster.webp','animation.webp'].includes(s[3])&&(!variant||s[3]===variant+'.webp')
}
async function readBytes(req:NextRequest){
 const len=req.headers.get('content-length');if(len&&(!/^\d+$/.test(len)||Number(len)>PROFILE_MEDIA_UPLOAD_BYTES))throw new InvalidRequest(413)
 const reader=req.body?.getReader();if(!reader)throw new InvalidRequest(400)
 let size=0;const chunks:Uint8Array[]=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>PROFILE_MEDIA_UPLOAD_BYTES){await reader.cancel();throw new InvalidRequest(413)}chunks.push(value)}if(!size)throw new InvalidRequest(400);return Buffer.concat(chunks,size)}
 catch(e){if(e instanceof InvalidRequest)throw e;throw new InvalidRequest(400)}
}
export async function GET(req:NextRequest,{params}:Params){
 const {id,kind}=await params,variant=req.nextUrl.searchParams.get('variant')||'poster',version=req.nextUrl.searchParams.get('v')
 if(!enabled()||!valid(id,kind)||!['poster','animation'].includes(variant)||(version!==null&&!uuid.test(version)))return missing()
 try{
  const caller=await createClient(),m=await caller.from('profile_media_assets').select('asset_id,poster_path,animation_path,frames').eq('owner_id',id).eq('kind',kind).maybeSingle()
  const key=variant==='poster'?m.data?.poster_path:m.data?.animation_path
  if(m.error||(version!==null&&m.data?.asset_id!==version)||!matchesKey(key,id,kind,variant)||key.split('/')[2]!==m.data?.asset_id)return missing()
  const obj=await caller.storage.from(BUCKET).download(key),limit=variant==='poster'?PROFILE_POSTER_BYTES:PROFILE_ANIMATION_BYTES
  if(obj.error||!obj.data||obj.data.size>limit)return missing()
  const bytes=new Uint8Array(await obj.data.arrayBuffer())
  if(variant==='poster')validateStaticCoverImage(bytes,'image/webp')
  else if(validateProfileAnimatedWebp(bytes)!==m.data?.frames)return missing()
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'inline'}})
 }catch{return missing()}
}
export async function POST(req:NextRequest,{params}:Params){
 const {id,kind}=await params;if(!enabled()||!valid(id,kind))return missing()
 if(!sameOrigin(req))return privateReply({error:'forbidden'},403)
 const mime=req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||''
 if(!PROFILE_MEDIA_MIMES.some(x=>x===mime))return privateReply({error:'raster_or_gif_only'},415)
 try{
  const caller=await createClient(),auth=await caller.auth.getUser()
  if(auth.error||!auth.data.user?.id)return privateReply({error:'auth_required'},401)
  if(auth.data.user.id!==id)return privateReply({error:'forbidden'},403)
  const quota=await caller.rpc('nova_profile_media_begin',{target_kind:kind})
  if(quota.error){
   if(/PROFILE_MEDIA_STORAGE_LIMIT/i.test(quota.error.message))await reclaimRetiredProfileMedia(id,req.signal)
   const limited=/RATE_LIMITED|PROFILE_MEDIA_STORAGE_LIMIT|RATE_LIMIT/i.test(quota.error.message)
   return privateReply({error:limited?'media_limit':'forbidden'},limited?429:403)
  }
  const bytes=await readBytes(req)
  let result;try{result=await normalizeProfileMedia(bytes,mime,kind)}catch{return privateReply({error:'invalid_image'},400)}
  const asset=randomUUID(),base=id+'/'+kind+'/'+asset,poster=base+'/poster.webp',animation=base+'/animation.webp'
  // Bound all staging, upload and bind transport to the same deadline;
  // the durable staging lease is deliberately far longer (24h).
  const admin=createAdminClient(AbortSignal.any([req.signal,AbortSignal.timeout(20000)]))
  if(!admin)return privateReply({error:'unavailable'},503)
  const staged=await admin.rpc('nova_stage_profile_media',{actor:id,target_kind:kind,target_asset:asset,target_animated:!!result.animation})
  if(staged.error||staged.data!==true){
   const limited=/PROFILE_MEDIA_STORAGE_LIMIT/i.test(staged.error?.message||'')
   if(limited)await reclaimRetiredProfileMedia(id,req.signal)
   return privateReply({error:limited?'media_limit':'storage_unavailable'},limited?429:503)
  }
  const bucket=admin.storage.from(BUCKET),opts={contentType:'image/webp',cacheControl:'0',upsert:false}
  const upload=await bucket.upload(poster,result.poster,opts)
  if(upload.error)return privateReply({error:'storage_unavailable'},503)
  if(result.animation){const second=await bucket.upload(animation,result.animation,opts);if(second.error)return privateReply({error:'storage_unavailable'},503)}
  // If an upload or bind response is lost, the new UUID may be in-flight
  // or live. Never delete it from a read-after-error heuristic. The
  // stage expires conservatively; the bind trigger consumes it atomically.
  const bind=await admin.rpc('nova_bind_profile_media',{actor:id,target_kind:kind,target_asset:asset,target_width:result.width,target_height:result.height,target_frames:result.frames,target_duration:result.duration})
  await reclaimRetiredProfileMedia(id,req.signal)
  if(bind.error)return privateReply({error:'binding_unavailable'},503)
  return privateReply({state:'saved',kind,asset_id:asset,frames:result.frames,duration_ms:result.duration,width:result.width,height:result.height})
 }catch(error){return privateReply({error:error instanceof InvalidRequest?'invalid_request':'unavailable'},error instanceof InvalidRequest?error.status:503)}
}
export async function DELETE(req:NextRequest,{params}:Params){
 const {id,kind}=await params;if(!enabled()||!valid(id,kind))return missing()
 if(!sameOrigin(req))return privateReply({error:'forbidden'},403)
 try{
  const caller=await createClient(),auth=await caller.auth.getUser()
  if(auth.error||!auth.data.user?.id)return privateReply({error:'auth_required'},401)
  if(auth.data.user.id!==id)return privateReply({error:'forbidden'},403)
  const admin=createAdminClient();if(!admin)return privateReply({error:'unavailable'},503)
  const unbind=await admin.rpc('nova_unbind_profile_media',{actor:id,target_kind:kind})
  await reclaimRetiredProfileMedia(id,req.signal)
  if(unbind.error)return privateReply({error:'forbidden'},403)
  return privateReply({state:'removed'})
 }catch{return privateReply({error:'unavailable'},503)}
}
