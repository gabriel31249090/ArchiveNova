import type { EmailOtpType } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeSameOriginPath } from '@/lib/safe-return-path'

const allowedTypes = new Set<EmailOtpType>(['signup','invite','magiclink','recovery','email_change','email'])

function privateRedirect(target: URL) {
  // A relative Location stays on the browser's actual host, even when Next normalizes its internal origin.
  const response = new NextResponse(null, { status: 307, headers: { Location: target.pathname + target.search + target.hash } })
  response.headers.set('Cache-Control', 'private, no-store, max-age=0')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const origin = request.nextUrl.origin
  const next = safeSameOriginPath(searchParams.get('next'), origin) ?? '/'
  const redirectTo = new URL(next, origin)
  // Never carry credential-bearing callback parameters into a destination.
  redirectTo.hash = ''
  for (const key of ['token_hash','type','code','access_token','refresh_token','next','verified']) redirectTo.searchParams.delete(key)
  if (tokenHash && tokenHash.length <= 512 && type && allowedTypes.has(type)) {
    try {
      const supabase = await createClient()
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      if (!error) {
        redirectTo.searchParams.set('verified', '1')
        return privateRedirect(redirectTo)
      }
    } catch {
      // No token or provider error is leaked to the response.
    }
  }
  return privateRedirect(new URL('/auth/error', origin))
}
