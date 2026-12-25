import type { Metadata } from 'next'
import Link from 'next/link'
import { NovaHeader } from '@/components/shared/nova-header'

export const metadata: Metadata = {
  title: 'Community partnerships',
  description: 'Learn about Archive Nova partnerships and our approach to community collaboration.',
  alternates: { canonical: '/partners' },
}

export default function PartnersPage() {
  return <>
    <NovaHeader title="Nova Partners" />
    <main className="trust-page nova-partner-details" lang="en">
      <section className="trust-hero nova-aurora-surface nova-partner-details-hero">
        <div>
          <p className="eyebrow">✦ NOVA PARTNERS · COMMUNITY PARTNERSHIPS</p>
          <h1>More connections.<br/><em>More stories.</em></h1>
          <p>Archive Nova works with independent communities to support creativity, storytelling and community growth.</p>
          <div className="trust-hero-actions">
            <Link className="primary-button large" href="/explore">Explore Archive Nova →</Link>
            <Link className="secondary-button large" href="/">Back to the homepage</Link>
          </div>
        </div>
      </section>
      <section className="trust-section" aria-labelledby="nova-partners-notice">
        <div className="trust-section-heading">
          <p className="eyebrow">COMMUNITY PARTNERSHIP</p>
          <h2 id="nova-partners-notice">Archive Nova × The Lustice Empire</h2>
          <p>Our partnership is about reciprocal visibility and support for independent creative communities.</p>
        </div>
        <div className="trust-principles nova-partner-details-cards">
          <article><span>✦</span><h2>Community information</h2><p>The partner community is 18+. We are not displaying its invitation on this public page while reliable age verification is unavailable.</p></article>
          <article><span>✧</span><h2>Have a question?</h2><p>Learn about Archive Nova and our community policies in the Help Center.</p><Link className="secondary-button" href="/faq">Visit the FAQ →</Link></article>
        </div>
      </section>
    </main>
  </>
}
