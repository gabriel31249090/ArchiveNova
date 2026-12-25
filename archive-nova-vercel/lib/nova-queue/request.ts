import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'

export function privateReply(body: object, status = 200, retryAfter?: number) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}) },
  })
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try {
    const parsed = new URL(origin)
    // Next may normalize its internal URL hostname to localhost. The browser cannot set an arbitrary Host.
    return parsed.origin === origin && parsed.host === request.headers.get('host')
      && (parsed.protocol === 'https:' || (process.env.VERCEL !== '1' && parsed.protocol === 'http:'))
  } catch {
    return false
  }
}

export class InvalidRequest extends Error {
  constructor(public status: number) { super('Invalid request') }
}

export async function readBoundedJson(request: NextRequest, size: number): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new InvalidRequest(415)
  let bytes = 0
  let raw = ''
  try {
    const reader = request.body?.getReader()
    if (!reader) throw new InvalidRequest(400)
    const decoder = new TextDecoder('utf-8', { fatal: true })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > size) {
        await reader.cancel()
        throw new InvalidRequest(413)
      }
      raw += decoder.decode(value, { stream: true })
    }
    raw += decoder.decode()
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new InvalidRequest(400)
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof InvalidRequest) throw error
    throw new InvalidRequest(400)
  }
}
