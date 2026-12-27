import {type NextRequest} from 'next/server'
import {sameOrigin,privateReply,InvalidRequest} from '@/lib/nova-queue/request'
import {artEnabled,readArt,verifiedArtAdmin} from '@/lib/nova-landing-art-server'
import {createAdminClient} from '@/lib/supabase/admin'
import {ART_INPUT_MAX,ART_MIMES,artAlt,artId,artRevision,normalizeLandingArt} from '@/lib/nova-landing-art'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const off=()=>privateReply({error:'unavailable'},404)
async function readBytes(request:NextRequest){
 const length=request.headers.get('content-length')
 if(length&&(!/^\d+$/.test(length)||Number(length)>ART_INPUT_MAX))throw new InvalidRequest(413)
 const reader=request.body?.getReader();if(!reader)throw new InvalidRequest(400)
 let size=0;const parts:Uint8Array[]=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>ART_INPUT_MAX){await reader.cancel();throw new InvalidRequest(413)}parts.push(value)}
 if(!size)throw new InvalidRequest(400);return Buffer.concat(parts,size)}finally{reader.releaseLock()}
}
export async function GET(){
 if(!artEnabled())return off()
 try{if(!await verifiedArtAdmin())return privateReply({error:'forbidden'},403)
 const state=await readArt();return state?privateReply({revision:state.revision,title:state.notice?.title||null,art:state.art}):privateReply({error:'unavailable'},503)
 }catch{return privateReply({error:'unavailable'},503)}
}
async function write(request:NextRequest,remove:boolean){
 if(!artEnabled())return off()
 if(!sameOrigin(request))return privateReply({error:'forbidden'},403)
 try{
  const actor=await verifiedArtAdmin();if(!actor)return privateReply({error:'forbidden'},403)
  const revision=Number(request.headers.get('x-notice-revision')),previous=request.headers.get('x-art-id')||null
  if(!artRevision(revision)||previous!==null&&!artId(previous))return privateReply({error:'invalid_request'},400)
  const state=await readArt()
  if(!state||!state.notice||state.revision!==revision||(state.art?.id||null)!==previous)return privateReply({error:'notice_changed'},409)
  let alt:string|null=null,media:{id:string;image:string}|null=null
  if(!remove){
   if(request.headers.get('x-art-rights')!=='confirmed')return privateReply({error:'rights_required'},400)
   const mime=request.headers.get('content-type')?.split(';')[0].trim()||''
   if(!ART_MIMES.includes(mime))return privateReply({error:'static_raster_only'},415)
   try{alt=decodeURIComponent(request.headers.get('x-art-alt')||'')}catch{return privateReply({error:'invalid_request'},400)}
   if(!artAlt(alt))return privateReply({error:'invalid_request'},400)
   const bytes=await readBytes(request)
   try{media=await normalizeLandingArt(bytes,mime)}catch{return privateReply({error:'invalid_static_image'},400)}
  }
  const client=createAdminClient(AbortSignal.timeout(5000));if(!client)return privateReply({error:'unavailable'},503)
  const {data,error}=await client.rpc('nova_landing_art_write',{actor_id:actor,expected_revision:revision,expected_art:previous,new_art:media?.id||null,new_alt:alt,new_image:media?.image||null})
  if(error||data!==true)return privateReply({error:'notice_changed_or_unavailable'},409)
  return privateReply({state:remove?'removed':'saved',art:media?{id:media.id,alt}:null})
 }catch(error){return privateReply({error:'unavailable'},error instanceof InvalidRequest?error.status:503)}
}
export function POST(request:NextRequest){return write(request,false)}
export function DELETE(request:NextRequest){return write(request,true)}
