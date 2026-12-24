import { securityEvent } from '@/lib/nova-queue/security-events'
import { createHmac } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { pollTrustedTicket } from '@/lib/nova-queue/admission'
import { createVisitorIdentity, verifyVisitorIdentity, VISITOR_COOKIE, visitorCookieOptions } from '@/lib/nova-queue/visitor'
import { verifyQueueChallenge } from '@/lib/nova-queue/turnstile'
import { createPollThrottle } from '@/lib/nova-queue/isolate-poll-throttle'
import { privateReply as reply, sameOrigin, readBoundedJson, InvalidRequest } from '@/lib/nova-queue/request'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const ADMISSION_COOKIE = 'nova_queue_admission'
const localThrottle = createPollThrottle()

async function identityAllowed(request: NextRequest) {
  const secret = process.env.NOVA_QUEUE_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) return false
  // Only trust Vercel's overwritten forwarding header on its own runtime.
  // In local/unknown deployments use a shared conservative network bucket.
  const network = process.env.VERCEL === '1'
    ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    : 'local'
  const digest = createHmac('sha256', secret).update('nova-queue-net:v1:').update(network.slice(0, 128)).digest('hex')
  const admin = createAdminClient()
  if (!admin) throw new Error('Queue unavailable')
  const { data, error } = await admin.rpc('nova_queue_allow_identity', { network_key: digest })
  if (error) throw new Error('Queue rate limiter unavailable')
  return data === true
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) { securityEvent('queue_origin_rejected'); return reply({ state: 'forbidden' }, 403) }
  if (process.env.NOVA_QUEUE_ENABLED !== 'true') return reply({ state: 'disabled' })
  let body: Record<string, unknown>
  try {
    body = await readBoundedJson(request, 4096)
    if (Object.keys(body).some(key => !['challenge','resume'].includes(key)) || ('resume' in body && (body.resume!==true || 'challenge' in body))) throw new InvalidRequest(400)
  } catch (error) {
    securityEvent('queue_invalid_request')
    return reply({ state: 'invalid_request' }, error instanceof InvalidRequest ? error.status : 400)
  }
  try {
    const known = verifyVisitorIdentity(request.cookies.get(VISITOR_COOKIE)?.value)
    // Reload status does not create a ticket or consume an identity quota for new visitors.
    if(body.resume===true&&!known)return reply({state:'none'})
    let identity: ReturnType<typeof createVisitorIdentity> | undefined
    if (!known) {
      if (!(await identityAllowed(request))) { securityEvent('queue_identity_limited'); return reply({ state: 'rate_limited', retryAfter: 60 }, 429, 60) }
      if (process.env.NOVA_QUEUE_REQUIRE_CHALLENGE === 'true'
        && (typeof body.challenge !== 'string' || !(await verifyQueueChallenge(body.challenge)))) {
        securityEvent('queue_challenge_required')
        return reply({ state: 'challenge_required' }, 403)
      }
      identity = createVisitorIdentity()
    }
    const ticket = known || identity!.id
    if (!localThrottle.allow(ticket)) { securityEvent('queue_poll_limited'); return reply({ state: 'rate_limited', retryAfter: 8 }, 429, 8) }
    const status = await pollTrustedTicket(ticket,body.resume===true)
    if(status.state === 'rate_limited') securityEvent('queue_poll_limited')
    const response = status.state === 'admitted'
      ? reply({ state: 'admitted', expiresAt: status.expiresAt })
      : status.state === 'rate_limited'
        ? reply(status, 429, status.retryAfter)
        : reply(status)
    if (identity && status.state !== 'disabled') response.cookies.set(VISITOR_COOKIE, identity.value, visitorCookieOptions)
    if (status.state === 'admitted') {
      const ttl = Math.floor((Date.parse(status.expiresAt) - Date.now()) / 1000)
      response.cookies.set(ADMISSION_COOKIE, status.token, { ...visitorCookieOptions, maxAge: Math.max(0, Math.min(300, ttl)) })
    } else if (status.state === 'finished'||status.state==='expired') {
      response.cookies.set(ADMISSION_COOKIE, '', { ...visitorCookieOptions, maxAge: 0, expires: new Date(0) })
      response.cookies.set(VISITOR_COOKIE, '', { ...visitorCookieOptions, maxAge: 0, expires: new Date(0) })
    }
    return response
  } catch {
    // Do not reveal backend errors or fall back to bypassing a configured queue.
    securityEvent('queue_backend_unavailable')
    return reply({ state: 'unavailable', retryAfter: 30 }, 503, 30)
  }
}
