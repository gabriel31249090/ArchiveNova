/**
 * Bounded privacy-preserving operational signal, not an audit trail.
 * No request objects, user IDs, network addresses, cookies or error details.
 * Process/instance resets lose suppressed counts. Never query the DB to log.
 */
const kinds = [
  'queue_origin_rejected', 'queue_invalid_request', 'queue_identity_limited',
  'queue_challenge_required', 'queue_poll_limited', 'queue_backend_unavailable',
  'signup_origin_rejected', 'signup_invalid_request', 'signup_reservation_rejected',
  'signup_backend_unavailable', 'signup_auth_rejected',
] as const

type SecurityEvent = typeof kinds[number]
const allowed = new Set<string>(kinds)
const interval = 60_000
const maxSuppressed = 1_000_000

export function createSecurityEvents(write: (line: string) => void, clock: () => number = Date.now) {
  const records = new Map<SecurityEvent, { emitted: number; suppressed: number }>()
  return (kind: SecurityEvent) => {
    // Runtime allowlist as well as TypeScript, including against untyped callers.
    if (!allowed.has(kind)) return
    const now = clock()
    if (!Number.isFinite(now)) return
    const prior = records.get(kind)
    if (prior && now - prior.emitted < interval) {
      prior.suppressed = Math.min(maxSuppressed, prior.suppressed + 1)
      return
    }
    records.set(kind, { emitted: now, suppressed: 0 })
    try {
      write(JSON.stringify({
        component: 'nova_security', version: 1, event: kind,
        suppressed_since_previous: prior?.suppressed ?? 0,
        count_capped: prior?.suppressed === maxSuppressed,
      }))
    } catch {
      // Logging failures must never break registration or change authorization.
    }
  }
}

export const securityEvent = createSecurityEvents(line => console.warn(line))
