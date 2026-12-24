'use client'

import { useEffect } from 'react'

/** Retain the user's existing choice across every route and browser reload. */
export function SiteTheme() {
  useEffect(() => {
    const apply = () => {
      try {
        document.documentElement.dataset.theme =
          window.localStorage.getItem('archiveNovaTheme') === 'dark' ? 'dark' : 'light'
      } catch { /* private/storage-disabled browsing keeps the light default */ }
    }
    apply()
    window.addEventListener('storage', apply)
    return () => window.removeEventListener('storage', apply)
  }, [])
  return null
}
