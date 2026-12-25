import 'server-only'
import { randomUUID } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyAdmissionToken } from './token'
import { verifyVisitorIdentity } from './visitor'

export class QueueAdmissionError extends Error {}

export async function withSignupReservation<T>(
  visitorCookie: string | undefined,
  admissionToken: string,
  signup: (reservation: { ticketId: string; executionId: string; authUserId: string }) => Promise<T>,
): Promise<T> {
  const visitor = verifyVisitorIdentity(visitorCookie)
  const ticket = verifyAdmissionToken(admissionToken)
  if (!visitor || !ticket || visitor !== ticket) {
    throw new QueueAdmissionError('Invalid or expired signup reservation')
  }
  const admin = createAdminClient()
  if (!admin) throw new QueueAdmissionError('Queue unavailable')
  const executionId = randomUUID()
  const authUserId = randomUUID()
  const claim = await admin.rpc('nova_queue_claim_signup_v3', { ticket_id: ticket, execution_id: executionId, auth_user_id: authUserId })
  if (claim.error || claim.data !== true) {
    throw new QueueAdmissionError('Signup reservation unavailable or already used')
  }
  try {
    // Caller must await the actual upstream signup, not race it against a local timer.
    return await signup({ ticketId: ticket, executionId, authUserId })
  } finally {
    try {
      const release = await admin.rpc('nova_queue_finish_signup_v2', { ticket_id: ticket, execution_id: executionId })
      if (release.error || release.data !== true) console.warn('Nova Queue: reservation release not confirmed')
    } catch {
      console.warn('Nova Queue: reservation release failed')
    }
  }
}
