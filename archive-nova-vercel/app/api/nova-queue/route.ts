import { createHmac } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { pollTrustedTicket } from '@/lib/nova-queue/admission'
import { createVisitorIdentity, verifyVisitorIdentity, VISITOR_COOKIE, visitorCookieOptions } from '@/lib/nova-queue/visitor'
import { verifyQueueChallenge } from '@/lib/nova-queue/turnstile'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const ADMISSION_COOKIE = 'nova_queue_admission'

function reply(body: object, status = 200, retryAfter?: number) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}) },
  })
}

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

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try {
    const parsed = new URL(origin)
    // Next may normalize its internal URL hostname to localhost. Compare the
    // public HTTP Host instead; the browser cannot choose another Host header.
    return parsed.origin === origin && parsed.host === request.headers.get('host')
      && (parsed.protocol === 'https:' || (process.env.VERCEL !== '1' && parsed.protocol === 'http:'))
  } catch {
    return false
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ state: 'forbidden' }, 403)
  if (process.env.NOVA_QUEUE_ENABLED !== 'true') return reply({ state: 'disabled' })
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return reply({ state: 'invalid_request' }, 415)
  }
  // No credentials are accepted at this endpoint. Bound the actual streamed body.
  let bytes = 0
  let raw = ''
  try {
    const reader = request.body?.getReader()
    if (!reader) return reply({ state: 'invalid_request' }, 400)
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > 4096) {
        await reader.cancel()
        return reply({ state: 'invalid_request' }, 413)
      }
      raw += decoder.decode(value, { stream: true })
    }
    raw += decoder.decode()
  } catch {
    return reply({ state: 'invalid_request' }, 400)
  }
  let body: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
    body = parsed as Record<string, unknown>
    if (Object.keys(body).some(key => key !== 'challenge')) throw new Error()
  } catch {
    return reply({ state: 'invalid_request' }, 400)
  }
  try {
    const known = verifyVisitorIdentity(request.cookies.get(VISITOR_COOKIE)?.value)
    let identity: ReturnType<typeof createVisitorIdentity> | undefined
    if (!known) {
      if (!(await identityAllowed(request))) return reply({ state: 'rate_limited', retryAfter: 60 }, 429, 60)
      if (process.env.NOVA_QUEUE_REQUIRE_CHALLENGE === 'true'
        && (typeof body.challenge !== 'string' || !(await verifyQueueChallenge(body.challenge)))) {
        return reply({ state: 'challenge_required' }, 403)
      }
      identity = createVisitorIdentity()
    }
    const status = await pollTrustedTicket(known || identity!.id)
    const response = status.state === 'admitted'
      ? reply({ state: 'admitted', expiresAt: status.expiresAt })
      : status.state === 'rate_limited'
        ? reply(status, 429, status.retryAfter)
        : reply(status)
    if (identity && status.state !== 'disabled') response.cookies.set(VISITOR_COOKIE, identity.value, visitorCookieOptions)
    if (status.state === 'admitted') {
      const ttl = Math.floor((Date.parse(status.expiresAt) - Date.now()) / 1000)
      response.cookies.set(ADMISSION_COOKIE, status.token, { ...visitorCookieOptions, maxAge: Math.max(0, Math.min(300, ttl)) })
    } else if (status.state === 'finished') {
      response.cookies.set(ADMISSION_COOKIE, '', { ...visitorCookieOptions, maxAge: 0 })
      response.cookies.set(VISITOR_COOKIE, '', { ...visitorCookieOptions, maxAge: 0 })
    }
    return response
  } catch {
    // Do not reveal backend errors or fall back to bypassing a configured queue.
    return reply({ state: 'unavailable', retryAfter: 30 }, 503, 30)
  }
}
