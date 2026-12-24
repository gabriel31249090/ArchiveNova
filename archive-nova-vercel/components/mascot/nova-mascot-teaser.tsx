import Link from 'next/link'
import {NovaQuietSurprise} from '@/components/shared/nova-quiet-surprise'
export const NOVA_MASCOT_PREVIEW=process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW==='true'
export function NovaMascotTeaser({compact=false}:{compact?:boolean}){
 if(!NOVA_MASCOT_PREVIEW)return null
 return <section className={'nova-mascot-teaser '+(compact?'nova-mascot-compact':'')} aria-label="Conheça o mascote do Archive Nova">
  <div className="nova-mascot-portrait"><img className="nova-mascot-poster" src={compact?"/nova-mascot/sticker-happy-poster.webp":"/nova-mascot/mascot.webp"} width={512} height={512} loading="lazy" decoding="async" alt={compact?"Rosto feliz do mascote do Archive Nova":"Mascote encapuzado do Archive Nova com sua estrela rosa e um livro"}/><NovaQuietSurprise location={compact?'home-teaser':'teaser'}/></div>
  <div><p className="eyebrow">✦ Um novo companheiro de histórias</p><h2>Conheça o mascote do Archive Nova.</h2><p>Um pequeno guardião de histórias. Gire o personagem, veja suas animações e descubra um pouco do universo Nova.</p><Link prefetch={false} href="/mascot" className="secondary-button">Conhecer em 3D ↗</Link></div>
 </section>
}
