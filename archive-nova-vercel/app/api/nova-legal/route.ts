import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { InvalidRequest, privateReply, readBoundedJson, sameOrigin } from '@/lib/nova-queue/request'
import { reacceptanceVersion } from '@/lib/nova-legal'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function consent(version: string, accept: boolean) {
  try {
    const client = await createClient()
    const {data,error} = await client.auth.getUser()
    if (error || !data.user) return privateReply({state:'unauthorized'},401)
    const admin = createAdminClient()
    if (!admin) return privateReply({state:'unavailable'},503)
    const result = await admin.rpc(accept?'nova_legal_accept':'nova_legal_status',{account_id:data.user.id,expected_version:version})
    if(result.error || !['accepted','required'].includes(result.data)) return privateReply({state:'unavailable'},503)
    return privateReply({state:result.data,version})
  }catch{return privateReply({state:'unavailable'},503)}
}

export async function GET() {
  const version = reacceptanceVersion()
  if (!version) return privateReply({state:'unavailable'},503)
  return consent(version,false)
}

export async function POST(request: NextRequest) {
  if(!sameOrigin(request)) return privateReply({state:'forbidden'},403)
  const version = reacceptanceVersion()
  if(!version) return privateReply({state:'unavailable'},503)
  let input: Record<string,unknown>
  try{input=await readBoundedJson(request,1024)}catch(e){return privateReply({state:'invalid_request'},e instanceof InvalidRequest?e.status:400)}
  if(Object.keys(input).some(k=>!['acceptedTerms','termsVersion'].includes(k)) || input.acceptedTerms!==true || typeof input.termsVersion!=='string')return privateReply({state:'invalid_request'},400)
  if(input.termsVersion!==version)return privateReply({state:'version_changed'},409)
  return consent(version,true)
}
