import type { WorkDetail } from './types'

const PREFIX = 'archive-nova:offline-work:'
const TTL_MS = 24 * 60 * 60 * 1000
const key = (id: string) => PREFIX + id + ':v2'
const legacyKey = (id: string) => PREFIX + id + ':v1'
const safeRating = (rating: unknown) => rating === 'GENERAL' || rating === 'TEEN'
const publicStatus = (status: unknown) => status === 'ONGOING' || status === 'COMPLETE' || status === 'HIATUS'

export function offlineStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function purgeLegacyOfflineWorks(storage: Storage | null) {
  if (!storage) return
  // v1 stored entire authenticated RPC payloads, including private chapters.
  // Never migrate those records; the user can save a newly verified public copy.
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const name = storage.key(i)
      if (name?.startsWith(PREFIX) && name.endsWith(':v1')) storage.removeItem(name)
      else if (name?.startsWith(PREFIX) && name.endsWith(':v2')) readOfflineCopy(storage, name.slice(PREFIX.length,-3))
    }
  } catch { /* storage may be unavailable */ }
}

export function makePublicOfflineCopy(
  targetId: string,
  raw: { work: Record<string, unknown>; chapters: Record<string, unknown>[] },
  normalized: WorkDetail,
): WorkDetail | null {
  const w = raw.work
  // Require affirmative server values, never defaults added by the response normalizer.
  if (!w || w.id !== targetId || w.visibility !== 'PUBLIC' || !publicStatus(w.status)
      || !safeRating(w.rating) || typeof w.published_at !== 'string' || !w.published_at
      || !Array.isArray(raw.chapters) || normalized.work.id !== targetId) return null
  const published = new Set(raw.chapters
    .filter(ch => ch.work_id === targetId && ch.status === 'PUBLISHED' && typeof ch.id === 'string')
    .map(ch => ch.id))
  const chapters = normalized.chapters.filter(ch => ch.work_id === targetId && ch.status === 'PUBLISHED' && published.has(ch.id))
  if (!chapters.length) return null
  // The original response carries account-specific flags and may include private series.
  return {
    work: { ...normalized.work, visibility: 'PUBLIC', kudosed: false, bookmarked: false, subscribed: false, series: [],
      chapter_count: chapters.length, word_count: chapters.reduce((sum, ch) => sum + ch.word_count, 0) },
    chapters,
  }
}

function isPublicSnapshot(targetId: string, value: unknown): value is WorkDetail {
  if (!value || typeof value !== 'object') return false
  const detail = value as WorkDetail
  const w = detail.work
  return Boolean(w && w.id === targetId && w.visibility === 'PUBLIC' && publicStatus(w.status) && safeRating(w.rating)
    && typeof w.published_at === 'string' && w.published_at && typeof w.title === 'string'
    && Array.isArray(w.fandoms) && Array.isArray(w.tags) && Array.isArray(w.series) && !w.series.length
    && w.kudosed === false && w.bookmarked === false && w.subscribed === false
    && Array.isArray(detail.chapters) && detail.chapters.length
    && detail.chapters.every(ch => ch.work_id === targetId && ch.status === 'PUBLISHED'
      && typeof ch.id === 'string' && typeof ch.content === 'string'))
}

export function removeOfflineCopy(storage: Storage | null, targetId: string) {
  if (!storage) return
  try { storage.removeItem(key(targetId)); storage.removeItem(legacyKey(targetId)) } catch { /* unavailable */ }
}

export function readOfflineCopy(storage: Storage | null, targetId: string, now = Date.now()): WorkDetail | null {
  if (!storage) return null
  try {
    storage.removeItem(legacyKey(targetId))
    const raw = storage.getItem(key(targetId))
    if (!raw) return null
    const entry = JSON.parse(raw) as { version?: number; savedAt?: number; detail?: unknown }
    if (entry.version !== 2 || typeof entry.savedAt !== 'number' || !Number.isFinite(entry.savedAt)
      || entry.savedAt > now || now - entry.savedAt >= TTL_MS || !isPublicSnapshot(targetId, entry.detail)) {
      removeOfflineCopy(storage, targetId)
      return null
    }
    return entry.detail
  } catch {
    removeOfflineCopy(storage, targetId)
    return null
  }
}

export function saveOfflineCopy(storage: Storage | null, targetId: string, detail: WorkDetail, now = Date.now()) {
  if (!storage || !isPublicSnapshot(targetId, detail)) return false
  try {
    storage.setItem(key(targetId), JSON.stringify({ version: 2, savedAt: now, detail }))
    return true
  } catch { return false }
}

// PostgREST status 0 is a transport failure, not a server denial or missing work.
// Never let a cached copy override an HTTP response from the server.
export function canUseOfflineFallback(status: number | undefined, hasServerData: boolean) {
  return status === 0 && !hasServerData
}
