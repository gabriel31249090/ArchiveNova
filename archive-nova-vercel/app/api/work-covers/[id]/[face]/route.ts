import {randomUUID} from 'node:crypto'
import type {NextRequest} from 'next/server'
import {createClient} from '@/lib/supabase/server'
import {createAdminClient} from '@/lib/supabase/admin'
import {normalizeWorkCover,COVER_UPLOAD_MAX_BYTES,COVER_DISPLAY_MAX_BYTES,COVER_THUMB_MAX_BYTES} from '@/lib/nova-cover-normalize'
import {reclaimRetiredWorkCovers} from '@/lib/nova-work-cover-retired'
import {validateStaticCoverImage} from '@/lib/nova-cover-image'
import {privateReply,sameOrigin,InvalidRequest} from '@/lib/nova-queue/request'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const BUCKET='nova-work-covers-private'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const pathPattern=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/(display|thumb)\.webp$/
const mimeTypes=['image/png','image/jpeg','image/webp']
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
const missing=()=>new Response('Not found',{status:404,headers})
const enabled=()=>process.env.NOVA_WORK_COVERS_ENABLED==='true'
type Params={params:Promise<{id:string;face:string}>}
function valid(id:string,face:string){return uuid.test(id)&&['front','back','spine'].includes(face)}
async function readBytes(request:NextRequest){
 const length=request.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||Number(length)>COVER_UPLOAD_MAX_BYTES))throw new InvalidRequest(413)
 const reader=request.body?.getReader();if(!reader)throw new InvalidRequest(400)
 let size=0;const parts:Uint8Array[]=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>COVER_UPLOAD_MAX_BYTES){await reader.cancel();throw new InvalidRequest(413)}parts.push(value)}if(!size)throw new InvalidRequest(400);return Buffer.concat(parts,size)}
 catch(error){if(error instanceof InvalidRequest)throw error;throw new InvalidRequest(400)}
}
export async function GET(request:NextRequest,{params}:Params){
 const {id,face}=await params,variant=request.nextUrl.searchParams.get('variant')||'display'
 if(!enabled()||!valid(id,face)||!['display','thumb'].includes(variant))return missing()
 try{
  const caller=await createClient(),{data,error}=await caller.from('work_cover_assets').select('display_path,thumb_path').eq('work_id',id).eq('face',face).maybeSingle()
  const key=variant==='thumb'?data?.thumb_path:data?.display_path
  if(error||typeof key!=='string'||!pathPattern.test(key))return missing()
  const object=await caller.storage.from(BUCKET).download(key)
  const limit=variant==='thumb'?COVER_THUMB_MAX_BYTES:COVER_DISPLAY_MAX_BYTES
  if(object.error||!object.data||object.data.size>limit)return missing()
  const bytes=new Uint8Array(await object.data.arrayBuffer());validateStaticCoverImage(bytes,'image/webp')
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'inline'}})
 }catch{return missing()}
}
export async function POST(request:NextRequest,{params}:Params){
 const {id,face}=await params;if(!enabled()||!valid(id,face))return missing()
 if(!sameOrigin(request))return privateReply({error:'forbidden'},403)
 const mime=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||''
 if(!mimeTypes.includes(mime))return privateReply({error:'static_raster_only'},415)
 try{
  const caller=await createClient(),auth=await caller.auth.getUser(),owner=auth.data.user?.id
  if(auth.error||!owner||!uuid.test(owner))return privateReply({error:'auth_required'},401)
  const admin=createAdminClient(AbortSignal.any([request.signal,AbortSignal.timeout(20000)]));if(!admin)return privateReply({error:'unavailable'},503)
  await reclaimRetiredWorkCovers(owner,request.signal)
  const quota=await caller.rpc('nova_cover_upload_begin',{target_work:id})
  if(quota.error)return privateReply({error:quota.error.message.includes('RATE_LIMITED')||quota.error.message.includes('COVER_STORAGE_QUOTA')?'cover_limit':'forbidden'},quota.error.message.includes('RATE_LIMITED')||quota.error.message.includes('COVER_STORAGE_QUOTA')?429:403)
  const bytes=await readBytes(request)
  let raster;try{raster=await normalizeWorkCover(bytes,mime)}catch{return privateReply({error:'invalid_static_image'},400)}
  const asset=randomUUID(),base=owner+'/'+id+'/'+asset,display=base+'/display.webp',thumb=base+'/thumb.webp'
  const staged=await admin.rpc('nova_stage_work_cover',{actor:owner,target_work:id,target_face:face,target_asset:asset})
  if(staged.error||staged.data!==true)return privateReply({error:staged.error?.message.includes('WORK_COVER_STORAGE_LIMIT')?'cover_limit':'storage_unavailable'},staged.error?.message.includes('WORK_COVER_STORAGE_LIMIT')?429:503)
  const bucket=admin.storage.from(BUCKET)
  const upload=await bucket.upload(display,raster.display,{contentType:'image/webp',cacheControl:'0',upsert:false})
  if(upload.error)return privateReply({error:'storage_unavailable'},503)
  const second=await bucket.upload(thumb,raster.thumb,{contentType:'image/webp',cacheControl:'0',upsert:false})
  if(second.error)return privateReply({error:'storage_unavailable'},503)
  const bind=await admin.rpc('nova_bind_work_cover',{actor:owner,target_work:id,target_face:face,target_asset:asset,target_width:raster.width,target_height:raster.height,target_color:raster.spineColor})
  // On any ambiguous response, preserve the fresh namespace. An expired
  // unbound stage can be reclaimed; a committed bind cannot be claimed.
  if(bind.error)return privateReply({error:'binding_unavailable'},503)
  await reclaimRetiredWorkCovers(owner,request.signal)
  return privateReply({state:'saved',face,width:raster.width,height:raster.height,spineColor:raster.spineColor})
 }catch(error){return privateReply({error:error instanceof InvalidRequest?'invalid_request':'unavailable'},error instanceof InvalidRequest?error.status:503)}
}
export async function DELETE(request:NextRequest,{params}:Params){
 const {id,face}=await params;if(!enabled()||!valid(id,face))return missing()
 if(!sameOrigin(request))return privateReply({error:'forbidden'},403)
 try{
  const caller=await createClient(),auth=await caller.auth.getUser(),owner=auth.data.user?.id
  if(auth.error||!owner||!uuid.test(owner))return privateReply({error:'auth_required'},401)
  const admin=createAdminClient(AbortSignal.any([request.signal,AbortSignal.timeout(20000)]));if(!admin)return privateReply({error:'unavailable'},503)
  const result=await admin.rpc('nova_unbind_work_cover',{actor:owner,target_work:id,target_face:face})
  if(result.error)return privateReply({error:'forbidden'},403)
  await reclaimRetiredWorkCovers(owner,request.signal)
  return privateReply({state:'removed'})
 }catch{return privateReply({error:'unavailable'},503)}
}
