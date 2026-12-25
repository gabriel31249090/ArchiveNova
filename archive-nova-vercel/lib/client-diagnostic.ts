/**
 * A bounded, local diagnostic for handled UI failures. Never take an Error,
 * request, response, user ID, route parameter, file name or other payload.
 * These category-only messages are useful in a support screenshot without
 * exposing draft contents, provider details or credentials. No telemetry.
 */
const operations = [
  'admin-load','ad-create','legacy-profile','legacy-stats','legacy-featured',
  'legacy-search','legacy-library','legacy-history','legacy-work-open',
  'legacy-comment-load','legacy-bookmark','legacy-comment-write','signup-provider',
  'signup-unexpected','collaboration-invite','collaboration-submit','collaboration-accept',
  'community-publish','reader-load','reader-comments','creator-dashboard','writer-load',
  'writer-sync','writer-image-insert','writer-fullscreen','taxonomy-load','local-draft-save','local-draft-restore',
  'local-editor-fullscreen','writer-start','writer-dock-load','writer-dock-import',
  'explore-search','faq-load','faq-save','landing-stats','work-update','chapter-update',
  'chapter-delete','chapter-reorder','chapter-add','work-delete','moderation-load','root-error',
] as const
export type ClientIssue = typeof operations[number]
const allowed = new Set<string>(operations)
const intervalMs = 60_000

export function createClientDiagnostics(write: (message: string) => void, clock: () => number = Date.now) {
  const last = new Map<ClientIssue, number>()
  return (operation: ClientIssue): void => {
    if (!allowed.has(operation)) return
    const now = clock()
    if (!Number.isFinite(now)) return
    const previous = last.get(operation)
    if (previous !== undefined && now >= previous && now - previous < intervalMs) return
    last.set(operation, now)
    try { write('[Archive Nova] UI operation failed: ' + operation) } catch { /* A diagnostic cannot interrupt the UI. */ }
  }
}

export const reportClientIssue = createClientDiagnostics(message => console.warn(message))
