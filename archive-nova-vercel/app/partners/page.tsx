import type { Metadata } from 'next'
import Link from 'next/link'
import { UiText } from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'

export const metadata: Metadata = {
  title: 'Community partnerships',
  description: 'Learn about Archive Nova partnerships and our approach to community collaboration.',
  alternates: { canonical: '/partners' },
}

export default function PartnersPage() {
  return <>
    <NovaHeader title="Nova Partners" />
    <main className="trust-page nova-partner-details">
      <section className="trust-hero nova-aurora-surface nova-partner-details-hero">
        <div>
          <p className="eyebrow"><UiText message="✦ NOVA PARTNERS · PARCERIAS COMUNITÁRIAS"/></p>
          <h1><UiText message="Mais conexões."/><br/><em><UiText message="Mais histórias."/></em></h1>
          <p><UiText message="O Archive Nova trabalha com comunidades independentes para apoiar a criatividade, a narrativa e o crescimento comunitário."/></p>
          <div className="trust-hero-actions">
            <Link className="primary-button large" href="/explore"><UiText message="Explorar o Archive Nova →"/></Link>
            <Link className="secondary-button large" href="/"><UiText message="Voltar à página inicial"/></Link>
          </div>
        </div>
      </section>
      <section className="trust-section" aria-labelledby="nova-partners-notice">
        <div className="trust-section-heading">
          <p className="eyebrow"><UiText message="PARCERIA COMUNITÁRIA"/></p>
          <h2 id="nova-partners-notice">Archive Nova × The Lustice Empire</h2>
          <p><UiText message="Nossa parceria é sobre visibilidade recíproca e apoio a comunidades criativas independentes."/></p>
        </div>
        <div className="trust-principles nova-partner-details-cards">
          <article><span>✦</span><h2><UiText message="Informações da comunidade"/></h2><p><UiText message="A comunidade parceira é para maiores de 18 anos. Não exibimos seu convite nesta página pública enquanto não houver verificação de idade confiável."/></p></article>
          <article><span>✧</span><h2><UiText message="Tem alguma pergunta?"/></h2><p><UiText message="Saiba mais sobre o Archive Nova e nossas políticas comunitárias na Central de Ajuda."/></p><Link className="secondary-button" href="/faq"><UiText message="Visitar o FAQ →"/></Link></article>
        </div>
      </section>
    </main>
  </>
}
