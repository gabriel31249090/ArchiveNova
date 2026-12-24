import 'server-only'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'

export const VISITOR_COOKIE = 'nova_queue_visitor'
const TTL = 86400
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function sign(body: string) {
  const secret = process.env.NOVA_QUEUE_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Queue secret unavailable')
  return createHmac('sha256', secret).update('nova-queue-visitor:v1:').update(body).digest()
}

export function createVisitorIdentity() {
  const id = randomUUID()
  const body = id + '.' + (Math.floor(Date.now() / 1000) + TTL)
  return { id, value: body + '.' + sign(body).toString('base64url') }
}

export function verifyVisitorIdentity(value: string | undefined): string | null {
  if (!value || value.length > 128) return null
  const parts = value.split('.')
  if (parts.length !== 3) return null
  const [id, expiry, mac] = parts
  if (!UUID.test(id) || !/^\d{10}$/.test(expiry) || !/^[A-Za-z0-9_-]{43}$/.test(mac)) return null
  const now = Math.floor(Date.now() / 1000)
  if (Number(expiry) <= now || Number(expiry) > now + TTL) return null
  const expected = sign(id + '.' + expiry)
  const actual = Buffer.from(mac, 'base64url')
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? id : null
}

export const visitorCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: TTL,
}
