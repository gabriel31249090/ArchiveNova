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

const siteUrl = getSiteUrl()
const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'Archive Nova',
  appleWebApp: { capable: true, title: 'Archive Nova', statusBarStyle: 'black-translucent' },
  title: { default: 'Archive Nova — Histórias sem algoritmo', template: '%s | Archive Nova' },
  description: 'Leia, escreva, publique e colabore em um arquivo comunitário com busca detalhada, Writer Cloud, posts, feed transparente e ferramentas para autores.',
  keywords: ['fanfic', 'fanfics', 'histórias', 'arquivo', 'escrita', 'fandom', 'leitura', 'Archive Nova'],
  alternates: { canonical: '/' },
  openGraph: { title: 'Archive Nova — Histórias sem algoritmo', description: 'Um arquivo comunitário para ler, escrever, publicar e colaborar em histórias.', type: 'website', locale: 'pt_BR', siteName: 'Archive Nova', url: '/' },
  twitter: { card: 'summary', title: 'Archive Nova — Histórias sem algoritmo', description: 'Um arquivo comunitário para ler, escrever, publicar e colaborar em histórias.' },
  icons: { icon: '/icon.svg' },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
  verification: googleVerification ? { google: googleVerification } : undefined,
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const websiteJsonLd = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Archive Nova', alternateName: 'ArchiveNova', url: absoluteUrl('/'), description: 'Arquivo comunitário para ler, escrever, publicar e colaborar em histórias.', inLanguage: 'pt-BR' }
  return <html lang="pt-BR" suppressHydrationWarning><head><script src="/nova-theme-boot.js"></script></head><body><NovaSkipLink/><SiteTheme/><SiteWallpaper/><JsonLd value={websiteJsonLd}/><PwaRegistrar/>{children}</body></html>
}
