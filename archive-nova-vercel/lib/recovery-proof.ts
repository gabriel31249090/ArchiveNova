import { createHmac, timingSafeEqual } from 'node:crypto'
export const RECOVERY_COOKIE = 'nova_recovery_proof'
export const RECOVERY_TTL = 600

export function recoveryEnabled() {
  return process.env.NOVA_RECOVERY_ENABLED === 'true' && (process.env.NOVA_RECOVERY_SECRET?.length ?? 0) >= 32
}
function sign(payload: string) {
  const secret = process.env.NOVA_RECOVERY_SECRET
  if (!secret || secret.length < 32) throw new Error('Recovery not configured')
  return createHmac('sha256', secret).update('nova-recovery-v1:' + payload).digest('base64url')
}
// The caller must only supply a token returned by a successful Auth provider response.
export function sessionIdFromVerifiedToken(accessToken: string): string | null {
  try {
    const claims=JSON.parse(Buffer.from(accessToken.split('.')[1],'base64url').toString('utf8'))
    return typeof claims.session_id==='string'&&/^[0-9a-f-]{36}$/i.test(claims.session_id)?claims.session_id:null
  } catch{return null}
}
export function makeRecoveryProof(userId: string, sessionId: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, sid: sessionId, exp: now + RECOVERY_TTL * 1000 })).toString('base64url')
  return payload + '.' + sign(payload)
}
export function verifyRecoveryProof(value: string | undefined, userId: string, sessionId: string, now = Date.now()) {
  if (!value || value.length > 512) return false
  try {
    const parts = value.split('.')
    if (parts.length !== 2) return false
    const [payload, signature] = parts
    const decoded = Buffer.from(signature, 'base64url')
    const expected = Buffer.from(sign(payload), 'base64url')
    if (decoded.length !== expected.length || !timingSafeEqual(decoded, expected)) return false
    const token = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return token.sub === userId && token.sid === sessionId && Number.isSafeInteger(token.exp) && token.exp > now && token.exp <= now + RECOVERY_TTL * 1000
  } catch {
    return false
  }
}
export const recoveryCookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: true, path: '/', maxAge: RECOVERY_TTL }
