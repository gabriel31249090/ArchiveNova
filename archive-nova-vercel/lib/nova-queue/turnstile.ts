import 'server-only'

export async function verifyQueueChallenge(token: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  const hostname = process.env.NOVA_QUEUE_EXPECTED_HOSTNAME
  if (!secret || !hostname || !token || token.length > 2048) return false
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return false
    const result = await response.json()
    return result.success === true && result.hostname === hostname && result.action === 'nova_queue'
  } catch {
    return false
  }
}
