import { sanitizeStoryHtml, safeStoryPlainText } from './safe-story-html'
export { sanitizeStoryHtml }

export const DRAFT_STORAGE_KEY = 'archive-nova:writer:draft:v1'

export type LocalWriterDraft = {
  version: 1
  title: string
  chapterTitle: string
  content: string
  updatedAt: string
}

export function readLocalWriterDraft(): LocalWriterDraft | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LocalWriterDraft>
    if (parsed.version !== 1) return null

    return {
      version: 1,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      chapterTitle: typeof parsed.chapterTitle === 'string' ? parsed.chapterTitle : '',
      content: typeof parsed.content === 'string' ? parsed.content : '<p></p>',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function clearLocalWriterDraft() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(DRAFT_STORAGE_KEY)
}

export function htmlToPlainText(value: string) { return safeStoryPlainText(value) }
