// Public pages without an Auth cookie may remain cacheable. Any response associated
// with a session, or serving an inherently private route, must not be shared.
const privatePrefixes=['/auth','/settings','/dashboard','/library','/notifications','/write','/publish','/collaboration','/moderation','/admin','/sac/staff']
export function hasAuthCookie(names: Iterable<string>) {
  for (const name of names) if (/^sb-.+-auth-token(?:-code-verifier)?(?:\.\d+)?$/.test(name) || name==='supabase-auth-token') return true
  return false
}
export function needsPrivateCache(pathname:string,cookieNames:Iterable<string> = []) {
  return hasAuthCookie(cookieNames)
    || privatePrefixes.some(p=>pathname===p||pathname.startsWith(p+'/'))
    || /^\/works\/[^/]+\/(manage|versions|schedule|contribute|export)(?:\/|$)/.test(pathname)
    || /^\/api\/(?:nova-(?:queue|signup|recovery|legal|account-request)|import-document|qa-status|post-media|writer-media)(?:\/|$)/.test(pathname)
    || /^\/api\/works\/[^/]+\/export(?:\/|$)/.test(pathname)
}
export function markPrivate(headers: Headers) {
  headers.set('Cache-Control','private, no-cache, no-store, must-revalidate, max-age=0')
  headers.set('Expires','0')
  headers.set('Pragma','no-cache')
}
