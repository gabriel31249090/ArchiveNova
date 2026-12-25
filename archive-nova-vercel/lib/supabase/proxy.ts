import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { hasAuthCookie, markPrivate, needsPrivateCache } from '@/lib/session-cache'

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const cookieNames = request.cookies.getAll().map(c=>c.name)
  const privateRequest = needsPrivateCache(request.nextUrl.pathname,cookieNames)
  if (privateRequest) markPrivate(response.headers)

  // No session exists to refresh on anonymous requests; never call Auth for those.
  // PKCE callbacks exchange tokens themselves in their route handlers.
  if (!url || !key || !hasAuthCookie(cookieNames)) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        const priorCookies=response.cookies.getAll()
        const priorHeaders=new Headers(response.headers)
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        priorCookies.forEach(cookie=>response.cookies.set(cookie))
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        for (const [name,value] of priorHeaders) {
          if (['cache-control','expires','pragma'].includes(name.toLowerCase())) response.headers.set(name,value)
        }
        // Supabase SSR supplies mandatory no-cache headers on the first cookie write.
        for (const [name,value] of Object.entries(headers)) response.headers.set(name,value)
        markPrivate(response.headers)
      },
    },
  })

  // Refresh verified session credentials when necessary. An upstream outage must not
  // turn a public page into an error or grant access: private routes still use Auth/RLS.
  try { await supabase.auth.getClaims() } catch {}
  if (privateRequest) markPrivate(response.headers)
  return response
}
