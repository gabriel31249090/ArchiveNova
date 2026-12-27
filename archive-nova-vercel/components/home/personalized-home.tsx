'use client'

import { useUiLocale } from '@/components/shared/ui-locale'
import { NovaQuietSurprise } from '@/components/shared/nova-quiet-surprise'
import { NovaMascotTeaser } from '@/components/mascot/nova-mascot-teaser'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { NovaAdPreviewHome } from '@/components/ads/nova-ad-preview'
import { WorkspaceShell } from '@/components/shared/workspace-shell'
import { WorkCard } from '@/components/work-card'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import { RootCommunityLink } from '@/components/shared/root-community-link'
import { NovaIcon } from '@/components/ui/nova-icon'
import { normalizeWorkCard } from '@/lib/work-normalize'
import { useFeatureFlags } from '@/hooks/use-feature-flags'
import { fullNumber } from '@/lib/format'
import type { FandomStat, PlatformStats, WorkCardData } from '@/lib/types'

type Recommendation={work:WorkCardData;reason:string;reason_code?:string}
type ContinueWork=WorkCardData&{last_chapter_id?:string|null;progress?:number;last_read_at?:string}
type HomePayload={
  viewer?:{authenticated?:boolean;library_count?:number;unread_notifications?:number}
  stats?:PlatformStats
  continue_reading?:Array<Record<string,unknown>>
  recommended?:Array<Record<string,unknown>>
  following?:Array<Record<string,unknown>>
  recent?:Array<Record<string,unknown>>
  fandoms?:FandomStat[]
}

function displayMetric(value:number|undefined,format:(value:number)=>string=fullNumber){
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?format(value):'—'
}

function normalizeRecommendations(rows:Array<Record<string,unknown>>|undefined):Recommendation[]{
  return (rows||[]).map(row=>({
    work:normalizeWorkCard((row.work||{}) as Record<string,unknown>),
    reason:String(row.reason||'Do arquivo para você'),
    reason_code:row.reason_code?String(row.reason_code):undefined,
  }))
}

export function PersonalizedHome(){
  const { t, locale, translateKnownMessage } = useUiLocale()
  const formatMetric=(n:number)=>new Intl.NumberFormat(locale).format(n)
  const formatCompact=(n:number)=>new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1}).format(n)

  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const [payload,setPayload]=useState<HomePayload>({})
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const { enabled }=useFeatureFlags()

  const viewer=useRef<string|null|undefined>(undefined),viewerEpoch=useRef(0),request=useRef<AbortController|null>(null)
  const [viewerVersion,setViewerVersion]=useState(0)

  useEffect(()=>{
    if(!supabase){setError('Supabase não configurado.');setLoading(false);return}
    let active=true,authEpoch=0
    function receive(id:string|null){
      if(!active||viewer.current===id)return
      viewer.current=id;viewerEpoch.current++;request.current?.abort();request.current=null
      setPayload({});setError('');setLoading(true);setViewerVersion(v=>v+1)
    }
    const first=++authEpoch
    void getVerifiedBrowserUser(supabase).then(({data})=>{if(first===authEpoch)receive(data.user?.id||null)}).catch(()=>{if(first===authEpoch)receive(null)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++authEpoch;receive(session?.user.id||null)
    })
    return()=>{active=false;++authEpoch;viewer.current=undefined;viewerEpoch.current++;request.current?.abort();subscription.unsubscribe()}
  },[supabase])

  const load=useCallback(async()=>{
    if(!supabase||viewer.current===undefined)return
    request.current?.abort()
    const id=viewer.current,epoch=viewerEpoch.current,controller=new AbortController();request.current=controller
    setLoading(true);setError('')
    const {data,error:homeError}=await supabase.rpc('personalized_home',{limit_count:8}).abortSignal(controller.signal)
    if(controller.signal.aborted||epoch!==viewerEpoch.current||id!==viewer.current)return
    if(homeError){setError('Não foi possível montar sua página inicial.');setLoading(false);return}
    const next=(data||{}) as HomePayload
    if(!id&&next.viewer?.authenticated){setError('Não foi possível confirmar sua sessão.');setLoading(false);return}
    // A public response must never carry previous-personal account fields.
    if(!id){next.continue_reading=[];next.following=[];next.viewer={authenticated:false}}
    setPayload(next);setLoading(false)
  },[supabase])

  useEffect(()=>{if(viewerVersion>0)void load();return()=>request.current?.abort()},[load,viewerVersion])

  const stats=payload.stats
  const fandoms=(payload.fandoms||[]).map(row=>({
    id:String(row.id),name:String(row.name),slug:String(row.slug),
    work_count:Number(row.work_count||0),total_words:Number(row.total_words||0),
  }))
  const continueReading=(payload.continue_reading||[]).map(row=>Object.assign(normalizeWorkCard(row),{
    last_chapter_id:row.last_chapter_id?String(row.last_chapter_id):null,
    progress:Number(row.progress||0),
    last_read_at:row.last_read_at?String(row.last_read_at):undefined,
  })) as ContinueWork[]
  const recommended=normalizeRecommendations(payload.recommended)
  const following=normalizeRecommendations(payload.following)
  const recent=normalizeRecommendations(payload.recent)

  async function toggleBookmark(work:WorkCardData){
    if(!supabase)return
    const id=viewer.current,epoch=viewerEpoch.current
    const user=(await supabase.auth.getUser()).data.user
    if(epoch!==viewerEpoch.current||id!==viewer.current||(user?.id??null)!==id)return
    if(!user){window.location.href='/explore?auth=login&return=%2Fhome';return}
    const {data,error:bookmarkError}=await supabase.rpc('toggle_bookmark',{target_work:work.id})
    if(epoch!==viewerEpoch.current||id!==viewer.current)return
    if(bookmarkError){setError('Não foi possível atualizar o bookmark.');return}
    const bookmarked=Boolean(data)
    const patch=(items:Recommendation[])=>items.map(item=>item.work.id===work.id?{
      ...item,work:{...item.work,bookmarked,bookmarks_count:Math.max(0,item.work.bookmarks_count+(bookmarked?1:-1))}
    }:item)
    setPayload(current=>({
      ...current,
      recommended:patch(normalizeRecommendations(current.recommended)).map(item=>({work:item.work,reason:item.reason,reason_code:item.reason_code})),
      following:patch(normalizeRecommendations(current.following)).map(item=>({work:item.work,reason:item.reason,reason_code:item.reason_code})),
      recent:patch(normalizeRecommendations(current.recent)).map(item=>({work:item.work,reason:item.reason,reason_code:item.reason_code})),
    }))
  }

  const openWork=(id:string)=>{window.location.href='/works/'+id}

  return <WorkspaceShell active="home" fandoms={fandoms}>
    <section className="view active home-v47">
      <section className="home-v47-hero">
        <div className="home-editorial-intro">
          <p className="eyebrow home-editorial-eyebrow"><span aria-hidden="true">✦</span> {t("Archive Nova · Início")}</p>
          <h1>{payload.viewer?.authenticated?t("Sua próxima história começa aqui."):t("Encontre sua próxima história.")}</h1>
          <p>{payload.viewer?.authenticated?t('Retome sua leitura, acompanhe seus autores e explore novas histórias no seu ritmo.'):t('Descubra obras originais, fanfics e clássicos. Explore o arquivo e encontre novas histórias sem ranking secreto.')}</p>
          <div className="home-v47-actions">
            <Link className="primary-button large nova-home-primary" href="/explore"><NovaIcon name="search" size={19}/>{t("Explorar histórias")}<NovaIcon name="arrowRight" size={17}/></Link>
            <Link className="secondary-button large" href="/feed"><NovaIcon name="feed" size={17}/>{t("Abrir meu feed")}</Link>
            <Link className="ghost-button large nova-home-write" href="/write"><NovaIcon name="write" size={17}/>{t("Escrever agora")}</Link>
          </div>
          <div className="home-community-link"><RootCommunityLink compact className="root-community-button"/></div>
          <NovaQuietSurprise location="home"/>
        </div>
        <aside className="home-v47-pulse" aria-label={t("Estatísticas do arquivo")} aria-busy={loading}>
          <div><span><NovaIcon name="book" size={17}/>{t("ARQUIVO")}</span><strong>{displayMetric(stats?.works,formatMetric)}</strong><small>{t("obras públicas")}</small></div>
          <div><span><NovaIcon name="user" size={17}/>{t("COMUNIDADE")}</span><strong>{displayMetric(stats?.users,formatMetric)}</strong><small>{t("contas ativas")}</small></div>
          <div><span><NovaIcon name="write" size={17}/>{t("PALAVRAS")}</span><strong>{displayMetric(stats?.words,formatCompact)}</strong><small>{t("publicadas")}</small></div>
          {payload.viewer?.authenticated?<div><span><NovaIcon name="bookmark" size={17}/>{t("SUA BIBLIOTECA")}</span><strong>{displayMetric(payload.viewer.library_count,formatMetric)}</strong><small>{displayMetric(payload.viewer.unread_notifications,formatMetric)} {t("notificações não lidas")}</small></div>:<div><span><NovaIcon name="archive" size={17}/>{t("FANDOMS")}</span><strong>{displayMetric(stats?.fandoms,formatMetric)}</strong><small>{t("com obras públicas")}</small></div>}
        </aside>
      </section>

      {error?<div className="community-message error">{translateKnownMessage(error)}<button type="button" onClick={()=>void load()}>{t("Tentar novamente")}</button></div>:null}
      {loading?<div className="feed-skeleton home-v47-skeleton">{Array.from({length:6}).map((_,i)=><div key={i}/>)}</div>:null}


      {!loading&&enabled('personalized_home')&&continueReading.length?<section className="home-v47-section">
        <header><div><p className="eyebrow">{t("Continue lendo")}</p><h2>{t("Volte exatamente de onde parou.")}</h2></div><Link href="/library">{t("Abrir biblioteca →")}</Link></header>
        <div className="continue-reading-grid">
          {continueReading.map(work=><Link className="continue-reading-card" href={`/works/${work.id}${work.last_chapter_id?`?chapter=${work.last_chapter_id}`:''}`} key={work.id}>
            <div><span>{Math.round(work.progress||0)}%</span><strong>{work.title}</strong><small>{t("por @")}{work.author_username}</small></div>
            <div className="continue-progress" role="progressbar" aria-label={t("Progresso do capítulo")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(100,Math.round(work.progress||0)))}><i style={{width:`${Math.max(2,Math.min(100,work.progress||0))}%`}}/></div>
            <b><NovaIcon name="arrowRight" size={18}/></b>
          </Link>)}
        </div>
      </section>:null}

      <NovaAdPreviewHome />
      <NovaMascotTeaser compact/>

      {!loading&&enabled('personalized_home')&&enabled('discovery_v2')&&recommended.length?<section className="home-v47-section">
        <header><div><p className="eyebrow">{t("Para você")}</p><h2>{t("Recomendações que explicam o porquê.")}</h2><p>{t("Interesses vêm das suas leituras, fandoms, tags e autores seguidos — com espaço reservado para obras menores.")}</p></div><Link href="/feed">{t("Ver feed completo →")}</Link></header>
        <div className="discovery-grid home-v47-work-grid">
          {recommended.slice(0,6).map(item=><div className="discovery-item" key={item.work.id}>
            <div className={`recommendation-reason reason-${(item.reason_code||'community').toLowerCase()}`}><span>✦</span>{item.reason}</div>
            <WorkCard work={item.work} onOpen={openWork} onBookmark={work=>void toggleBookmark(work)}/>
          </div>)}
        </div>
      </section>:null}

      {!loading&&enabled('personalized_home')&&following.length?<section className="home-v47-section">
        <header><div><p className="eyebrow">{t("Autores que você segue")}</p><h2>{t("Atualizações do seu círculo.")}</h2></div><Link href="/feed">{t("Mais atualizações →")}</Link></header>
        <div className="work-grid">
          {following.slice(0,3).map(item=><WorkCard key={item.work.id} work={item.work} onOpen={openWork} onBookmark={work=>void toggleBookmark(work)}/>)}
        </div>
      </section>:null}

      {!loading&&enabled('fandom_hubs')&&fandoms.length?<section className="home-v47-section">
        <header><div><p className="eyebrow">Fandom Hubs</p><h2>{t("Entre pelos universos que estão em movimento.")}</h2></div><Link href="/explore">{t("Explorar tudo →")}</Link></header>
        <div className="category-grid home-v47-fandoms">
          {fandoms.slice(0,8).map((fandom,index)=><Link className="category-card" href={`/fandoms/${encodeURIComponent(fandom.slug)}`} key={fandom.id}>
            <span className="home-v4-fandom-index">{String(index+1).padStart(2,'0')}</span>
            <span className="category-icon">✦</span>
            <strong>{fandom.name}</strong>
            <span>{formatMetric(fandom.work_count)} {t("obras")} · {formatCompact(fandom.total_words)} {t("palavras")}</span>
          </Link>)}
        </div>
      </section>:null}

      {!loading&&recent.length?<NovaBookShelf works={recent.map(item=>item.work)} title={t("Estante de novidades")}/>:null}

      {!loading&&recent.length?<section className="home-v47-section">
        <header><div><p className="eyebrow">{t("Acabaram de chegar")}</p><h2>{t("Novidades do arquivo.")}</h2></div><Link href="/explore?sort=recent">{t("Ver recentes →")}</Link></header>
        <div className="work-grid">
          {recent.slice(0,3).map(item=><WorkCard key={item.work.id} work={item.work} onOpen={openWork} onBookmark={work=>void toggleBookmark(work)}/>)}
        </div>
      </section>:null}
      {!loading&&!error&&!recent.length&&!recommended.length&&!following.length&&!continueReading.length&&<section className="home-discovery-empty"><NovaIcon name="book" size={30}/><div><h2>{t("Não há histórias para mostrar ainda.")}</h2><p>{t("Volte mais tarde ou explore o arquivo.")}</p></div><Link className="secondary-button" href="/explore">{t("Explorar histórias")}</Link></section>}
    </section>
  </WorkspaceShell>
}
