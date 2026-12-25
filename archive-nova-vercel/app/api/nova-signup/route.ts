import { securityEvent } from '@/lib/nova-queue/security-events'
import type { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { privateReply as reply, sameOrigin, readBoundedJson, InvalidRequest } from '@/lib/nova-queue/request'
import { withSignupReservation, QueueAdmissionError } from '@/lib/nova-queue/signup'
import { configuredLegalVersion } from '@/lib/nova-legal'
import { QA_SIGNUP_VERSION, qaSignupTestEnabled } from '@/lib/qa-preview-config'
import { VISITOR_COOKIE, visitorCookieOptions } from '@/lib/nova-queue/visitor'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ADMISSION_COOKIE = 'nova_queue_admission'

function validate(body: Record<string, unknown>, version: string) {
  if (Object.keys(body).some(key => !['username','displayName','email','password','acceptedTerms','termsVersion'].includes(key))) return null
  const username = typeof body.username === 'string' ? body.username.trim() : ''
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!/^[A-Za-z0-9_]{3,40}$/.test(username) || displayName.length > 80
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || password.length < 10 || password.length > 120
    || body.acceptedTerms !== true || body.termsVersion !== version) return null
  return { username, displayName, email, password }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) { securityEvent('signup_origin_rejected'); return reply({ state: 'forbidden' }, 403) }
  const qaOnly = qaSignupTestEnabled(process.env)
  const version = qaOnly ? QA_SIGNUP_VERSION : configuredLegalVersion()
  if (process.env.NOVA_QA_SIGNUP_TEST === 'true' && !qaOnly) return reply({ state: 'unavailable' }, 503)
  if (process.env.NOVA_SIGNUP_ENABLED !== 'true' || process.env.NOVA_QUEUE_ENABLED !== 'true' || !version) {
    return reply({ state: 'unavailable' }, 503)
  }
  let body: Record<string, unknown>
  try { body = await readBoundedJson(request, 8192) }
  catch (err) { securityEvent('signup_invalid_request'); return reply({ state: 'invalid_request' }, err instanceof InvalidRequest ? err.status : 400) }
  const input = validate(body, version)
  if (input && qaOnly && (!input.email.endsWith('@example.invalid') || !input.username.startsWith('nova_qa_'))) return reply({ state: 'invalid_request' }, 400)
  if (!input) { securityEvent('signup_invalid_request'); return reply({ state: 'invalid_request' }, 400) }
  const admission = request.cookies.get(ADMISSION_COOKIE)?.value
  if (!admission) { securityEvent('signup_reservation_rejected'); return reply({ state: 'reservation_required' }, 409) }
  const admin = createAdminClient()
  if (!admin) { securityEvent('signup_backend_unavailable'); return reply({ state: 'unavailable' }, 503) }
  try {
    const outcome = await withSignupReservation(request.cookies.get(VISITOR_COOKIE)?.value, admission, async (reservation) => {
      const availability = await admin.rpc('is_username_available', { candidate: input.username })
      if (availability.error) return { state: 'unavailable', status: 503 }
      if (availability.data !== true) return { state: 'username_unavailable', status: 409 }
      // Consent data is server-authored, not mutable user metadata. E-mail ownership is NOT verified.
      // The queue stores neither credentials nor account data.
      const { data, error } = await admin.auth.admin.createUser({
        id: reservation.authUserId, email: input.email, password: input.password, email_confirm: true,
        user_metadata: { username: input.username, display_name: input.displayName || null },
        app_metadata: {
          nova_legal: { terms_version: version, accepted_at: new Date().toISOString(), email_ownership_verified: false },
        },
      })
      if (error || !data.user) return { state: 'signup_failed', status: 400 }
      return { state: 'created', status: 201 }
    })
    if(outcome.state === 'unavailable') securityEvent('signup_backend_unavailable')
    if(outcome.state === 'signup_failed') securityEvent('signup_auth_rejected')
    const response = reply({ state: outcome.state }, outcome.status)
    // A consumed ticket never authorizes another signup, regardless of the outcome.
    response.cookies.set(ADMISSION_COOKIE, '', { ...visitorCookieOptions, maxAge: 0, expires: new Date(0) })
    response.cookies.set(VISITOR_COOKIE, '', { ...visitorCookieOptions, maxAge: 0, expires: new Date(0) })
    return response
  } catch (error) {
    if (error instanceof QueueAdmissionError) { securityEvent('signup_reservation_rejected'); return reply({ state: 'reservation_required' }, 409) }
    // Do not log input, password, e-mail or raw backend errors.
    securityEvent('signup_backend_unavailable')
    return reply({ state: 'unavailable' }, 503)
  }
}
