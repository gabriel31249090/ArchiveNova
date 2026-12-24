import type { Metadata } from 'next'
import Link from 'next/link'
import { NovaIcon } from '@/components/ui/nova-icon'

export const metadata: Metadata = {
  title: 'Nova Queue · Archive Nova',
  robots: { index: false, follow: false },
}

export default function QueuePage() {
  return (
    <main className="trust-page">
      <section className="trust-hero nova-aurora-surface">
        <div>
          <p className="eyebrow">Archive Nova · Nova Queue</p>
          <h1>Sua próxima história<br /><em>está esperando.</em></h1>
          <p>Esta é a prévia da sala de espera do Archive Nova. O controle de entrada ainda não está ativo.</p>
          <div className="trust-hero-actions">
            <Link className="primary-button large" href="/">Voltar ao Archive Nova</Link>
          </div>
        </div>
        <div className="trust-orbit" aria-hidden="true">
          <span className="trust-core"><NovaIcon name="shield" size={38} /></span>
          <i className="ring r1" /><i className="ring r2" />
        </div>
      </section>
      <section className="trust-section">
        <div className="trust-section-heading">
          <p className="eyebrow">Nova Edges</p>
          <h2>Uma entrada organizada</h2>
          <p>A sala de espera será usada para controlar a admissão durante períodos de alta demanda.</p>
        </div>
      </section>
    </main>
  )
}
