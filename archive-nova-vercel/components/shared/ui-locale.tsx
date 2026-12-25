'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { DEFAULT_UI_LOCALE, UI_LOCALE_STORAGE_KEY, normalizeUiLocale, type UiLocale } from '@/lib/ui-locale'
import { UI_ENGLISH, type UiMessage } from '@/lib/ui-dictionary'

let current: UiLocale = DEFAULT_UI_LOCALE
const changeEvent = 'archive-nova:ui-locale-change'

function subscribe(notify: () => void) {
  const listener = (event: StorageEvent) => {
    if (event.key === UI_LOCALE_STORAGE_KEY || event.key === null) {
      current = normalizeUiLocale(event.newValue)
      notify()
    }
  }
  window.addEventListener('storage', listener)
  window.addEventListener(changeEvent, notify)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener(changeEvent, notify)
  }
}

function browserLocale(): UiLocale {
  try {
    const value = localStorage.getItem(UI_LOCALE_STORAGE_KEY)
    if (value !== null) current = normalizeUiLocale(value)
  } catch { /* In-memory preference remains available when storage is disabled. */ }
  return current
}
function serverLocale(): UiLocale { return DEFAULT_UI_LOCALE }

export function useUiLocale() {
  const locale = useSyncExternalStore(subscribe, browserLocale, serverLocale)
  const setLocale = (value: UiLocale) => {
    current = normalizeUiLocale(value)
    try { localStorage.setItem(UI_LOCALE_STORAGE_KEY, current) } catch {}
    window.dispatchEvent(new Event(changeEvent))
  }
  return { locale, setLocale, t: (message: UiMessage) => locale === 'en' ? UI_ENGLISH[message] : message, translateKnownMessage: (message: string) => locale === 'en' && Object.hasOwn(UI_ENGLISH, message) ? UI_ENGLISH[message as UiMessage] : message }
}

// Static interface-page titles only. Author-provided names and metadata on
// dynamic routes are not touched. URLs, return paths and canonical metadata
// stay unchanged.
const STATIC_UI_TITLES: Readonly<Record<string, readonly [string, string]>> = {
  '/': ['Archive Nova — Stories without algorithms', 'Archive Nova — Histórias sem algoritmo'],
  '/explore': ['Explore stories', 'Explorar histórias'],
  '/home': ['Home', 'Início'],
  '/faq': ['Frequently asked questions', 'Perguntas frequentes'],
  '/feed': ['Your feed', 'Seu feed'],
  '/posts': ['Community posts', 'Posts da comunidade'],
  '/library': ['My library', 'Minha biblioteca'],
  '/settings/profile': ['Profile settings', 'Configurações do perfil'],
  '/settings/appearance': ['Appearance and customization', 'Aparência e personalização'],
  '/mascot': ['Archive Nova mascot', 'Mascote do Archive Nova'],
  '/notifications': ['Notifications', 'Notificações'],
  '/write': ['Writer', 'Writer'],
  '/partners': ['Community partnerships', 'Parcerias comunitárias'],
  '/cover-studio': ['Nova Cover Studio', 'Nova Cover Studio'],
}
export function UiLocaleDocument() {
  const { locale } = useUiLocale()
  const pathname = usePathname()
  useEffect(() => {
    document.documentElement.lang = locale
    const entry = pathname && STATIC_UI_TITLES[pathname]
    if (entry) document.title = entry[locale === 'en' ? 0 : 1] + (pathname === '/' ? '' : ' | Archive Nova')
  }, [locale, pathname])
  return null
}

export function UiText({ message }: { message: UiMessage }) {
  const { t } = useUiLocale()
  return <>{t(message)}</>
}

/** Explicit language choices are equally accessible, without flags or guessing
 * a person's preferred language from their location. */
export function UiLanguageSwitch() {
  const { locale, setLocale } = useUiLocale()
  return <div className="nova-language-switch" role="group" aria-label={locale === 'en' ? 'Site language' : 'Idioma do site'}>
    <button type="button" lang="en" aria-label="English" title="English" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>EN</button>
    <button type="button" lang="pt-BR" aria-label="Português (Brasil)" title="Português (Brasil)" aria-pressed={locale === 'pt-BR'} onClick={() => setLocale('pt-BR')}>PT</button>
  </div>
}
