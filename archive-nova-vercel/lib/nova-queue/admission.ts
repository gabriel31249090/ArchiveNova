import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { issueAdmissionToken } from './token'

export type QueueStatus =
  | { state: 'disabled' | 'processing' | 'finished' | 'expired' }
  | { state: 'rate_limited'; retryAfter: number }
  | { state: 'waiting'; position: number; etaSeconds?: number; paused?: boolean }
  | { state: 'admitted'; expiresAt: string; token: string }

// Internal only: callers must validate ticket ownership and rate limit first.
// Do not expose this helper as a public route without those controls.
export async function pollTrustedTicket(ticketId: string, resumeExisting = false): Promise<QueueStatus> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticketId)) {
    throw new Error('Invalid queue ticket')
  }
  const supabase = createAdminClient()
  if (!supabase) throw new Error('Queue backend unavailable')
  const { data, error } = await supabase.rpc(resumeExisting?'nova_queue_resume':'nova_queue_poll', { ticket_id: ticketId })
  if (error || !data || typeof data !== 'object') throw new Error('Queue backend unavailable')
  if (data.state === 'disabled' || data.state === 'processing' || data.state === 'finished' || data.state === 'expired') return { state: data.state }
  if (data.state === 'rate_limited' && Number.isSafeInteger(data.retry_after) && data.retry_after >= 8 && data.retry_after <= 60) {
    return { state: 'rate_limited', retryAfter: data.retry_after }
  }
  if (data.state === 'waiting' && Number.isSafeInteger(data.position) && data.position > 0) {
    const eta = data.eta_seconds
    return { state: 'waiting', position: data.position, ...(data.paused===true?{paused:true}:{}), ...(Number.isSafeInteger(eta) && eta >= 5 && eta <= 3600 ? { etaSeconds: eta } : {}) }
  }
  if (data.state === 'admitted' && typeof data.expires_at === 'string') {
    const ttl = Math.min(300, Math.floor((Date.parse(data.expires_at) - Date.now()) / 1000))
    if (Number.isFinite(ttl) && ttl > 0) {
      return { state: 'admitted', expiresAt: data.expires_at, token: issueAdmissionToken(ticketId, ttl) }
    }
  }
  throw new Error('Invalid or expired queue response')
}
