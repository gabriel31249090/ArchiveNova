import Link from 'next/link'
import {NOVA_MASCOT_PREVIEW} from '@/components/mascot/nova-mascot-teaser'
import {NovaQuietSurprise} from '@/components/shared/nova-quiet-surprise'
import { NovaHeader } from '@/components/shared/nova-header'

export default function NotFound() {
  return (
    <>
      <NovaHeader title="Página não encontrada" />
      <main className="support-page">
        <section className="profile-not-found nova-lost-page">
          {NOVA_MASCOT_PREVIEW?<div className="nova-mascot-lost nova-mascot-portrait"><img className="nova-mascot-poster" src="/nova-mascot/visit-lost-poster.webp" alt="" width={160} height={160} decoding="async"/><NovaQuietSurprise location="lost"/></div>:<span>✦</span>}
          <h1>Este caminho não existe no arquivo.</h1>
          <p>O link pode ter mudado, sido removido ou nunca ter existido.</p>
          <Link className="primary-button" href="/home">Voltar ao início</Link>
        </section>
      </main>
    </>
  )
}
