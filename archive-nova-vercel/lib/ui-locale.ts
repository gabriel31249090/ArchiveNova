export type UiLocale = 'en' | 'pt-BR'
export const DEFAULT_UI_LOCALE: UiLocale = 'en'
export const UI_LOCALE_STORAGE_KEY = 'archive-nova:ui-locale:v1'
export function normalizeUiLocale(value: unknown): UiLocale {
  return value === 'pt-BR' ? 'pt-BR' : DEFAULT_UI_LOCALE
}

/** The UI locale must not override the declared language of a story. */
export function contentLanguage(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value || value.length > 50) return undefined
  try { return Intl.getCanonicalLocales(value)[0] } catch { return undefined }
}
