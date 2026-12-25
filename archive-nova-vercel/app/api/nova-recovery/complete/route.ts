import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { InvalidRequest, privateReply, readBoundedJson, sameOrigin } from '@/lib/nova-queue/request'
import { RECOVERY_COOKIE, recoveryCookieOptions, recoveryEnabled, verifyRecoveryProof } from '@/lib/recovery-proof'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return privateReply({state:'forbidden'}, 403)
  if (!recoveryEnabled()) return privateReply({state:'unavailable'}, 503)
  let input: Record<string,unknown>
  try { input = await readBoundedJson(request, 2048) }
  catch (e) { return privateReply({state:'invalid_request'}, e instanceof InvalidRequest ? e.status : 400) }
  if (Object.keys(input).some(k=>k!=='password') || typeof input.password!=='string'
    || input.password.length<10 || input.password.length>120) return privateReply({state:'invalid_request'},400)
  const proof = request.cookies.get(RECOVERY_COOKIE)?.value
  if (!proof) return privateReply({state:'expired'},401)
  try {
    const client = await createClient()
    const {data,error} = await client.auth.getUser()
    if (error || !data.user) return privateReply({state:'expired'},401)
    const claims=await client.auth.getClaims()
    const sessionId=claims.data?.claims.session_id
    if(claims.error||claims.data?.claims.sub!==data.user.id||typeof sessionId!=='string'||!verifyRecoveryProof(proof,data.user.id,sessionId))return privateReply({state:'expired'},401)
    const update = await client.auth.updateUser({password:input.password})
    if (update.error) return privateReply({state:'rejected'},400)
    // Global sign-out revokes refresh tokens after password change. Do not promise immediate JWT invalidation.
    let signedOut = false
    try { signedOut = !(await client.auth.signOut({scope:'global'})).error } catch {}
    const response = privateReply({state:'changed',signedOut})
    response.cookies.set(RECOVERY_COOKIE,'',{...recoveryCookieOptions,maxAge:0,expires:new Date(0)})
    return response
  } catch {return privateReply({state:'unavailable'},503)}
}
