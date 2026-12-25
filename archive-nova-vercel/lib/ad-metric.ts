import 'server-only'
import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { InvalidRequest, privateReply, readBoundedJson, sameOrigin } from '@/lib/nova-queue/request'

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const noMetric=()=>new NextResponse(null,{status:204,headers:{'Cache-Control':'private, no-store'}})

export async function recordAdMetric(request:NextRequest,id:string){
  if(!UUID_RE.test(id))return privateReply({error:'invalid_id'},400)
  if(!sameOrigin(request))return privateReply({error:'forbidden'},403)
  let event:unknown
  try{event=(await readBoundedJson(request,128)).event}
  catch(error){return privateReply({error:'invalid_request'},error instanceof InvalidRequest?error.status:400)}
  if(event!=='IMPRESSION'&&event!=='CLICK')return privateReply({error:'invalid_event'},400)
  const admin=createAdminClient(),salt=process.env.HIT_HASH_SALT
  if(!admin||!salt)return noMetric()
  try{
    // Separate daily pseudonyms for sponsored metrics, not cross-site identifiers,
    // login state, cookies or raw network addresses. Only the deployment's trusted
    // header is accepted; local/unknown sources share a conservative bucket.
    const forwarded=process.env.VERCEL==='1'?request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim():null
    const network=forwarded&&isIP(forwarded)?forwarded:'local-or-unknown'
    const day=new Date().toISOString().slice(0,10)
    const ua=(request.headers.get('user-agent')||'unknown').slice(0,512)
    const digest=(value:string)=>createHmac('sha256',salt).update(value).digest('hex')
    const {error}=await admin.rpc('nova_record_ad_metric',{target_ad:id,event_name:event,
      network_key:digest('nova-ad-network:v1:'+day+':'+network),
      visitor_key:digest('nova-ad-visitor:v1:'+day+':'+network+':'+ua)})
    if(error)console.warn('Archive Nova sponsored metrics temporarily unavailable')
  }catch{console.warn('Archive Nova sponsored metrics temporarily unavailable')}
  return noMetric()
}
