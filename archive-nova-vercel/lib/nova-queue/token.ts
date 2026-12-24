// Server-only admission token primitives. Not an admission controller.
import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

const MAX_TTL_SECONDS = 300
const AUDIENCE = 'archive-nova:queue:v1'

function key() {
  const secret = process.env.NOVA_QUEUE_SECRET
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('NOVA_QUEUE_SECRET must contain at least 32 bytes')
  }
  return secret
}

function signature(body: string) {
  return createHmac('sha256', key()).update(body).digest()
}

export function issueAdmissionToken(ticketId: string, ttl = MAX_TTL_SECONDS) {
  if (!/^[a-f0-9-]{36}$/i.test(ticketId) || !Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL_SECONDS) {
    throw new Error('Invalid admission token parameters')
  }
  const now = Math.floor(Date.now() / 1000)
  const body = Buffer.from(JSON.stringify({ aud: AUDIENCE, sub: ticketId, iat: now, exp: now + ttl })).toString('base64url')
  return body + '.' + signature(body).toString('base64url')
}

export function verifyAdmissionToken(token: string): string | null {
  if (token.length > 1024) return null
  const parts = token.split('.')
  if (parts.length !== 2 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return null
  const [body, mac] = parts
  const expected = signature(body)
  const received = Buffer.from(mac, 'base64url')
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    const now = Math.floor(Date.now() / 1000)
    if (claims.aud !== AUDIENCE || typeof claims.sub !== 'string' || !/^[a-f0-9-]{36}$/i.test(claims.sub)
      || !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp)
      || claims.iat > now || claims.exp <= now || claims.exp <= claims.iat
      || claims.exp - claims.iat > MAX_TTL_SECONDS) return null
    return claims.sub
  } catch {
    return null
  }
}
