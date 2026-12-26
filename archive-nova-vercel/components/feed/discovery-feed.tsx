'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient,getVerifiedBrowserUser } from '@/lib/supabase/client'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import {normalizeWorkCard} from '@/lib/work-normalize'
import { NovaHeader } from '@/components/shared/nova-header'
import { SponsoredCard } from '@/components/ads/sponsored-card'
import { WorkCard } from '@/components/work-card'
import { NovaIcon } from '@/components/ui/nova-icon'
import type { DiscoveryItem, WorkCardData } from '@/lib/types'

type Mode = 'RECOMMENDED' | 'RECENT'

type FeedRow={work?:Record<string,unknown>;reason?:string}

export function DiscoveryFeed() {
  const { t, locale, translateKnownMessage } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [mode, setMode] = useState<Mode>('RECOMMENDED')
  const args=useMemo(()=>({feed_mode:mode,limit_count:30,offset_count:0}),[mode])
  const {payload,loading,error,update,viewerIs}=useAuthorizedListPayload<FeedRow[]>(supabase,'discovery_feed',args,'Não foi possível carregar o feed.')
  const items:DiscoveryItem[]=Array.isArray(payload)?payload.map(item=>({work:normalizeWorkCard(item.work||{}),reason:String(item.reason||'')})):[]
  const [actionError,setActionError]=useState('')
  useEffect(()=>{setActionError('')},[payload,mode])

  async function toggleBookmark(work: WorkCardData) {
    if (!supabase) return
    const user = (await getVerifiedBrowserUser(supabase)).data.user
    if (!user) { window.location.href = `/explore?auth=login&return=${encodeURIComponent('/feed')}`; return }
    if(!viewerIs(user.id))return
    const { data, error: bookmarkError } = await supabase.rpc('toggle_bookmark', { target_work: work.id })
    if(!viewerIs(user.id))return
    if (bookmarkError) { setActionError('Não foi possível atualizar sua biblioteca.'); return }
    const bookmarked = Boolean(data)
    update(current=>current.map(item=>item.work?.id===work.id?{...item,work:{...item.work,bookmarked,bookmarks_count:Math.max(0,Number(item.work?.bookmarks_count||0)+(bookmarked?1:-1))}}:item))
  }

  return (
    <>
      <NovaHeader title="Feed" />
      <main className="discovery-page nova-community-polish">
        <section className="discovery-hero"><div><p className="eyebrow">{t("Descoberta")}</p><h1>{t("Seu próximo arquivo favorito.")}</h1><p>{t("Descubra histórias e saiba por que elas aparecem.")}</p></div><div className="feed-philosophy"><span>✦</span><div><strong>{t("Por que isto apareceu?")}</strong><p>{t("Tags, fandoms, autores que você segue ou destaque da comunidade.")}</p></div></div></section>
        <nav className="discovery-tabs" aria-label={t("Ordenar histórias")}><button className={mode === 'RECOMMENDED' ? 'active' : ''} aria-pressed={mode==='RECOMMENDED'} onClick={() => setMode('RECOMMENDED')}>{t("Para você")}</button><button className={mode === 'RECENT' ? 'active' : ''} aria-pressed={mode==='RECENT'} onClick={() => setMode('RECENT')}>{t("Recém-publicadas")}</button><Link prefetch={false} href="/posts">{t("Posts da comunidade")}</Link></nav>
        {loading ? <div className="feed-skeleton">{Array.from({ length: 6 }).map((_, index) => <div key={index} />)}</div> : null}
        {error||actionError ? <div className="community-message error" role="status">{translateKnownMessage(error||actionError)}</div> : null}
        {!loading && !error ? <section className="discovery-grid">{items.map((item, index) => <div className="discovery-item" key={item.work.id}><div className="recommendation-reason"><span>✦</span>{item.reason}</div><WorkCard work={item.work} onOpen={(id) => { window.location.href = `/works/${id}` }} onBookmark={(work) => void toggleBookmark(work)} />{index === 4 ? <SponsoredCard placement="FEED" /> : null}</div>)}</section> : null}
        {!loading && !error && !items.length ? <div className="studio-empty large"><span><NovaIcon name="search" size={30} /></span><h2>{t("Ainda estamos conhecendo seus gostos")}</h2><p>{t("Leia, salve e siga autores. O feed fica melhor conforme você usa o Archive Nova.")}</p><Link prefetch={false} className="primary-button" href="/explore">{t("Explorar histórias")}</Link></div> : null}
      </main>
    </>
  )
}
