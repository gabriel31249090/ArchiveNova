import type { Metadata } from 'next'
import { NovaHeader } from '@/components/shared/nova-header'
import { JsonLd } from '@/components/seo/json-ld'
import { absoluteUrl } from '@/lib/site'
import { TrustGuide } from './trust-guide'
import './trust-guide.css'

export const metadata: Metadata = {
  title: 'Trust & Safety',
  description: 'Understand how Archive Nova uses automated triage and human review, and find help with reporting and appeals.',
  alternates: { canonical: '/trust' },
  openGraph: {
    title: 'Trust & Safety · Archive Nova',
    description: 'NovaShield, human review, reporting and appeals at Archive Nova.',
    url: '/trust',
  },
  robots: { index: true, follow: true },
}

export default function TrustPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Trust & Safety · Archive Nova',
    url: absoluteUrl('/trust'),
    description: 'How Archive Nova uses NovaShield and human review to prioritize moderation.',
    isPartOf: { '@type': 'WebSite', name: 'Archive Nova', url: absoluteUrl('/') },
  }
  return <><JsonLd value={jsonLd}/><NovaHeader title="Trust & Safety"/><TrustGuide/></>
}
