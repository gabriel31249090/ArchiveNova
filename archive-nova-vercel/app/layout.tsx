import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { JsonLd } from '@/components/seo/json-ld'
import { absoluteUrl, getSiteUrl } from '@/lib/site'
import { SiteTheme } from '@/components/shared/site-theme'
import { SiteWallpaper } from '@/components/shared/site-wallpaper'
import { NovaSkipLink } from '@/components/shared/nova-skip-link'
import { PwaRegistrar } from '@/components/pwa/pwa-registrar'
import './globals.css'
import './community-v4.css'
import './design-system.css'
import './novadrop-v48.css'
import './novadrop-v49-a.css'
import './novadrop-v49-b.css'
import './accessibility.css'
import './writer-images.css'
import './nova-appearance.css'
import './nova-mascot.css'
import './nova-surprises.css'
import './nova-context-visits.css'
import './nova-reader-related.css'
import './nova-author-polish.css'
import './nova-ad-preview.css'
import './nova-language.css'
import './nova-reference-polish.css'
import './nova-reader-writer-polish.css'
import { UiLocaleDocument } from '@/components/shared/ui-locale'

const siteUrl = getSiteUrl()
const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'Archive Nova',
  appleWebApp: { capable: true, title: 'Archive Nova', statusBarStyle: 'black-translucent' },
  title: { default: 'Archive Nova — Stories without algorithms', template: '%s | Archive Nova' },
  description: 'Read, write, publish and collaborate in a community archive with advanced search, Writer Cloud, posts, a transparent feed and tools for authors.',
  keywords: ['fanfic', 'fanfics', 'histórias', 'arquivo', 'escrita', 'fandom', 'leitura', 'Archive Nova'],
  alternates: { canonical: '/' },
  openGraph: { title: 'Archive Nova — Stories without algorithms', description: 'A community archive for reading, writing, publishing and collaborating on stories.', type: 'website', locale: 'en_US', siteName: 'Archive Nova', url: '/' },
  twitter: { card: 'summary', title: 'Archive Nova — Stories without algorithms', description: 'A community archive for reading, writing, publishing and collaborating on stories.' },
  icons: { icon: '/icon.svg' },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
  verification: googleVerification ? { google: googleVerification } : undefined,
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const websiteJsonLd = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Archive Nova', alternateName: 'ArchiveNova', url: absoluteUrl('/'), description: 'A community archive for reading, writing, publishing and collaborating on stories.', inLanguage: 'en' }
  return <html lang="en" suppressHydrationWarning><head><script src="/nova-theme-boot.js"></script></head><body><UiLocaleDocument/><NovaSkipLink/><SiteTheme/><SiteWallpaper/><JsonLd value={websiteJsonLd}/><PwaRegistrar/>{children}</body></html>
}
