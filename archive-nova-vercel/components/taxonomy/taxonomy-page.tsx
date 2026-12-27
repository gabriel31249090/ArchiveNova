'use client'

import { useUiLocale } from '@/components/shared/ui-locale'
import { useVisibleProfileAvatars } from '@/components/profile/nova-profile-avatars'

import Link from 'next/link'
import { useMemo, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import { NovaWorkViewPicker, DISCOVERY_SHELVES_ENABLED, type NovaWorkView } from '@/components/shared/nova-work-view-picker'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import { WorkCard } from '@/components/work-card'
import { normalizeWorkCard } from '@/lib/work-normalize'
import { useFeatureFlags } from '@/hooks/use-feature-flags'
import type { WorkCardData } from '@/lib/types'

type Kind='FANDOM'|'TAG'|'CHARACTER'|'RELATIONSHIP'
type Related={id:string;name:string;slug:string;type?:string;work_count:number}
type Author={id:string;username:string;display_name:string;avatar_url?:string|null;work_count:number}
type Stats={works?:number;words?:number;kudos?:number;authors?:number}
type Payload={
  taxonomy?:{id:string;name:string;slug:string;description:string|null;kind:string}
  stats?:Stats
  works?:Array<Record<string,unknown>>
  related?:Related[]
  authors?:Author[]
  fandoms?:Related[]
}

function pathForTaxonomy(item:Related){
  if(item.type==='CHARACTER')return '/characters/'+encodeURIComponent(item.slug)
  if(item.type==='RELATIONSHIP')return '/relationships/'+encodeURIComponent(item.slug)
  return '/tags/'+encodeURIComponent(item.slug)
}

export function TaxonomyPage({slug,kind}:{slug:string;kind:Kind}){
  const {t,locale,translateKnownMessage}=useUiLocale()
  const number=(value:number,compact=false)=>new Intl.NumberFormat(locale,compact?{notation:'compact',maximumFractionDigits:1}:{}).format(value)
  const supabase=useMemo(()=>createClient(),[])
  const args=useMemo(()=>({target_slug:decodeURIComponent(slug),target_kind:kind}),[slug,kind])
  const {payload,loading,error,update,viewerIs}=useAuthorizedListPayload<Payload>(supabase,'get_taxonomy_page',args,'Este índice não existe ou ainda não tem conteúdo público.')
  const [layout,setLayout]=useState<NovaWorkView>('grid')
  const authorArea=useRef<HTMLElement>(null)
  const authorAvatar=useVisibleProfileAvatars(supabase,(payload?.authors||[]).map(a=>a.id),authorArea)
  const { flags }=useFeatureFlags()
  const hubsEnabled=flags.fandom_hubs!==false

  if(loading)return <><NovaHeader/><main className="taxonomy-public-page"><div className="studio-loading"><span/><h1>{t("Montando o hub…")}</h1></div></main></>
  if(!payload?.taxonomy)return <><NovaHeader/><main className="taxonomy-public-page"><section className="library-empty"><h1>{translateKnownMessage(error||'Índice não encontrado.')}</h1><Link className="primary-button" href="/explore">{t("Explorar")}</Link></section></main></>

  const works=(payload.works||[]).map(normalizeWorkCard)
  const label=t(kind==='FANDOM'?'Fandom':kind==='CHARACTER'?'Personagem':kind==='RELATIONSHIP'?'Relacionamento':'Tag')
  const stats=payload.stats||{}
  const related=payload.related||[]
  const fandoms=payload.fandoms||[]
  const authors=payload.authors||[]

  function openWork(id:string){window.location.href='/works/'+id}
  async function bookmark(work:WorkCardData){
    const user=(await supabase.auth.getUser()).data.user
    if(!user){window.location.href='/explore?auth=login&return='+encodeURIComponent(window.location.pathname);return}
    if(!viewerIs(user.id))return
    const result=await supabase.rpc('toggle_bookmark',{target_work:work.id})
    if(!result.error&&viewerIs(user.id)){
     const bookmarked=Boolean(result.data)
     update(current=>({...current,works:current.works?.map(row=>row.id===work.id?{...row,bookmarked,bookmarks_count:Math.max(0,Number(row.bookmarks_count||0)+(bookmarked?1:-1))}:row)}))
    }
  }

  return <>
    <NovaHeader/>
    <main className="taxonomy-public-page taxonomy-hub-v47 nova-taxonomy-polished">
      <header className="taxonomy-public-hero taxonomy-hub-hero-v47">
        <div><p className="eyebrow">{label} Hub</p><h1>{payload.taxonomy.name}</h1><p>{payload.taxonomy.description||t('Índice comunitário do Archive Nova, construído a partir das histórias publicadas.')}</p></div>
        {hubsEnabled?<div className="taxonomy-hub-stats-v47">
          <div><strong>{number(stats.works??works.length,true)}</strong><span>{t("obras")}</span></div>
          <div><strong>{number(stats.words||0,true)}</strong><span>{t("palavras")}</span></div>
          <div><strong>{number(stats.kudos||0,true)}</strong><span>{t("kudos")}</span></div>
          {stats.authors!=null?<div><strong>{number(stats.authors,true)}</strong><span>{t("autores")}</span></div>:null}
        </div>:null}
      </header>

      <section className="taxonomy-hub-works-v47">
        <header><div><p className="eyebrow">{t("Histórias")}</p><h2>{number(works.length)} {t(works.length===1?'obra publicada':'obras publicadas')}</h2></div><NovaWorkViewPicker value={layout} onChange={setLayout}/></header>
        {works.length?(DISCOVERY_SHELVES_ENABLED&&layout==='shelf'?<NovaBookShelf works={works} title={t("Estante deste índice")} alwaysOpen discoveryDetails localized onBookmark={id=>{const item=works.find(w=>w.id===id);if(item)void bookmark(item)}}/>:<div className={'work-grid '+(layout==='list'?'list':'')}>{works.map(work=><WorkCard key={work.id} work={work} onOpen={openWork} onBookmark={item=>void bookmark(item)}/>)}</div>):<section className="studio-empty large"><span>✦</span><h2>{t("Nenhuma obra pública ainda")}</h2><p>{t("Quando novas histórias usarem este índice, elas aparecerão aqui.")}</p></section>}
      </section>

      {hubsEnabled&&related.length?<section className="taxonomy-hub-strip-v47"><header><p className="eyebrow">{t("Conexões")}</p><h2>{t("Tags relacionadas")}</h2></header><div>{related.map(item=><Link key={item.id} href={pathForTaxonomy(item)}><strong>{item.name}</strong><small>{number(item.work_count)} {t(item.work_count===1?"obra":"obras")}</small></Link>)}</div></section>:null}

      {hubsEnabled&&fandoms.length?<section className="taxonomy-hub-strip-v47"><header><p className="eyebrow">{t("Universos relacionados")}</p><h2>{t("Fandoms onde aparece")}</h2></header><div>{fandoms.map(item=><Link key={item.id} href={'/fandoms/'+encodeURIComponent(item.slug)}><strong>{item.name}</strong><small>{number(item.work_count)} {t(item.work_count===1?"obra":"obras")}</small></Link>)}</div></section>:null}

      {hubsEnabled&&authors.length?<section ref={authorArea} className="taxonomy-authors-v47"><header><p className="eyebrow">{t("Criadores")}</p><h2>{t("Autores recentes neste fandom")}</h2></header><div>{authors.map(author=>{const source=authorAvatar(author.id,author.avatar_url);return <Link href={'/users/'+encodeURIComponent(author.username)} key={author.id}>{source?<img src={source} alt="" width={38} height={38} loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<span>{author.display_name.slice(0,1).toUpperCase()}</span>}<div><strong>{author.display_name}</strong><small>@{author.username} · {number(author.work_count)} {t(author.work_count===1?"obra":"obras")}</small></div><NovaIcon name="arrowRight" size={15}/></Link>})}</div></section>:null}


    </main>
  </>
}
