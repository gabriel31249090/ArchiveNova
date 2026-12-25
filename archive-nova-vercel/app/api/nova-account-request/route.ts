import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { InvalidRequest, privateReply, readBoundedJson, sameOrigin } from '@/lib/nova-queue/request'
export const runtime='nodejs'
export const dynamic='force-dynamic'

async function accountRequest(action:'status'|'request'|'cancel',expected:string|null) {
  if(process.env.NOVA_PRIVACY_REQUESTS_ENABLED!=='true')return privateReply({state:'unavailable'},503)
  try{
    const client=await createClient()
    const {data,error}=await client.auth.getUser()
    if(error||!data.user)return privateReply({state:'unauthorized'},401)
    // A confirmation belongs to the account that displayed it, never a later cookie session.
    if(expected!==data.user.id)return privateReply({state:'session_changed'},409)
    const admin=createAdminClient()
    if(!admin)return privateReply({state:'unavailable'},503)
    const result=await admin.rpc('nova_account_deletion_request',{account_id:data.user.id,request_action:action})
    if(result.error||!['none','requested','canceled','in_review'].includes(result.data))return privateReply({state:'unavailable'},503)
    return privateReply({state:result.data})
  }catch{return privateReply({state:'unavailable'},503)}
}
export async function GET(request:NextRequest){return accountRequest('status',request.headers.get('x-nova-viewer'))}
export async function POST(request:NextRequest){
  if(!sameOrigin(request))return privateReply({state:'forbidden'},403)
  let input:Record<string,unknown>
  try{input=await readBoundedJson(request,512)}catch(e){return privateReply({state:'invalid_request'},e instanceof InvalidRequest?e.status:400)}
  if(Object.keys(input).some(k=>!['action','confirmed'].includes(k))||input.confirmed!==true||!(input.action==='request'||input.action==='cancel'))return privateReply({state:'invalid_request'},400)
  return accountRequest(input.action,request.headers.get('x-nova-viewer'))
}
