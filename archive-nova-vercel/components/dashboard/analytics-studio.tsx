'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'
import { useUiLocale } from '@/components/shared/ui-locale'

type ChapterAnalytic={id:string;work_id:string;work_title:string;chapter_number:number;title:string|null;hits:number;unique_30d:number;retention:number}
type Source={source:string;hits:number}

export function AnalyticsStudio(){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'creator-analytics')
  if(!ready)return <><NovaHeader title="Analytics"/><main className="analytics-page"><div className="studio-loading" role="status"><h1>{l('Carregando sessão…','Loading session…')}</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Analytics"/><main className="analytics-page"><div className="writer-home-empty"><h1>{l('Entre para acessar suas métricas.','Sign in to access your analytics.')}</h1><Link className="primary-button" href="/explore?auth=login&return=/dashboard/analytics">{l('Entrar','Sign in')}</Link></div></main></>
  return <AnalyticsSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function AnalyticsSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const num=(n:number)=>Number(n||0).toLocaleString(locale)
  const rpc=usePrivateRpc(supabase,viewer),{isCurrent}=viewer
  const [failure,setFailure]=useState(false)
  const [chapters,setChapters]=useState<ChapterAnalytic[]>([])
  const [sources,setSources]=useState<Source[]>([])
  const [loading,setLoading]=useState(true)
  const [refresh,setRefresh]=useState(0)
  const [selectedWork,setSelectedWork]=useState('')
  const [order,setOrder]=useState<'default'|'hits'|'retention'>('default')
  useEffect(()=>{
    let live=true
    setLoading(true);setFailure(false)
    void(async()=>{
      try{
        const {data,error}=await rpc('creator_analytics',{target_work:null})
        if(!live||!isCurrent())return
        if(error)throw new Error('analytics unavailable')
        const p=(data||{}) as {chapters?:ChapterAnalytic[];sources?:Source[]}
        setChapters(p.chapters||[]);setSources(p.sources||[])
      }catch{
        if(!live||!isCurrent())return
        setFailure(true);setChapters([]);setSources([])
      }finally{if(live&&isCurrent())setLoading(false)}
    })()
    return()=>{live=false}
  },[rpc,isCurrent,refresh])
  const maxHits=Math.max(1,...chapters.map(x=>Number(x.hits||0)))
  const total=chapters.reduce((s,x)=>s+Number(x.hits||0),0)
  const avg=chapters.length?Math.round(chapters.reduce((s,x)=>s+Number(x.retention||0),0)/chapters.length):0
  const workOptions=Array.from(new Map(chapters.map(ch=>[ch.work_id,ch.work_title])).entries())
  const activeWork=workOptions.some(([id])=>id===selectedWork)?selectedWork:''
  const visible=chapters.filter(ch=>!activeWork||ch.work_id===activeWork)
  if(order!=='default')visible.sort((a,b)=>Number(b[order]||0)-Number(a[order]||0))
  const maxSource=Math.max(1,...sources.map(s=>Number(s.hits||0)))
  function retry(){if(!isCurrent()||loading)return;setLoading(true);setRefresh(n=>n+1)}
  return <><NovaHeader title="Analytics"/><main className="analytics-page">
    <header className="analytics-hero"><div><p className="eyebrow">Creator Studio+</p><h1>{l('Leitura por capítulo','Chapter analytics')}</h1><p>{l('Acompanhe as leituras registradas, retenção relativa e origem das visitas às suas obras.','Track recorded reads, relative retention and where visits to your works come from.')}</p></div><Link className="secondary-button" href="/dashboard">{l('Voltar ao Studio','Back to Studio')}</Link></header>
    {loading?<div className="studio-loading" role="status"><span/><h2>{l('Calculando…','Loading analytics…')}</h2></div>:failure?<section className="analytics-empty" role="alert"><h2>{l('Não foi possível carregar suas métricas.','Could not load your analytics.')}</h2><p>{l('Tente novamente. Os dados não foram alterados.','Try again. Your data has not changed.')}</p><button type="button" className="secondary-button" onClick={retry}>{l('Tentar novamente','Try again')}</button></section>:<>
      <section className="analytics-kpis" aria-label={l('Resumo de todas as obras','All works overview')}>
        <article><span>{l('Leituras registradas','Recorded reads')}</span><strong>{num(total)}</strong><small>{l('Total dos capítulos publicados','Total across published chapters')}</small></article>
        <article><span>{l('Capítulos medidos','Chapters measured')}</span><strong>{num(chapters.length)}</strong><small>{l('Obras medidas','Works measured')}: {num(workOptions.length)}</small></article>
        <article><span>{l('Retenção média','Average retention')}</span><strong>{chapters.length?num(avg)+'%':'—'}</strong><small>{l('Média dos indicadores por capítulo','Mean of chapter indicators')}</small></article>
      </section>
      <section className="analytics-chart" aria-labelledby="analytics-chapter-title">
        <header><div><h2 id="analytics-chapter-title">{l('Desempenho dos capítulos','Chapter performance')}</h2><p>{l('As barras comparam leituras registradas. O primeiro capítulo corresponde a 100% por definição. Os demais comparam leituras com ele e podem ultrapassar 100%; não são leitores únicos.','Bars compare recorded reads. The first chapter is 100% by definition. Later chapters compare reads against it and can exceed 100%; these are not unique readers.')}</p></div><button type="button" className="secondary-button" onClick={retry}>{l('Atualizar','Refresh')}</button></header>
        {chapters.length>0?<><div className="analytics-controls">
          <label>{l('Obra','Work')}<select aria-label={l("Obra","Work")} value={activeWork} onChange={event=>setSelectedWork(event.target.value)}><option value="">{l('Todas as obras','All works')}</option>{workOptions.map(([id,title])=><option key={id} value={id}>{title||l('Sem título','Untitled')}</option>)}</select></label>
          <label>{l('Ordenar por','Sort by')}<select aria-label={l("Ordenar por","Sort by")} value={order} onChange={event=>setOrder(event.target.value as typeof order)}><option value="default">{l('Ordem original','Original order')}</option><option value="hits">{l('Mais leituras','Most reads')}</option><option value="retention">{l('Maior retenção','Highest retention')}</option></select></label>
          <span role="status">{num(visible.length)} / {num(chapters.length)} {l('capítulos','chapters')}</span>
        </div>
        {visible.map(ch=><article key={ch.id}>
          <div className="analytics-chapter-name"><strong>{ch.work_title||l('Sem título','Untitled')}</strong><span>{l('Cap.','Ch.')} {num(ch.chapter_number)} · {ch.title||l('Sem título','Untitled')}</span></div>
          <div className="analytics-reading-count"><div><span>{l('Leituras registradas','Recorded reads')}</span><b>{num(ch.hits)}</b></div><div className="analytics-bar" aria-hidden="true"><i style={{width:(Number(ch.hits||0)/maxHits*100)+'%'}}/></div></div>
          <div className="analytics-retention"><span>{l('Retenção','Retention')}</span><b>{num(Math.round(Number(ch.retention||0)))}%</b></div>
        </article>)}</>:<div className="analytics-empty"><h3>{l('Sem capítulos medidos ainda','No measured chapters yet')}</h3><p>{l('As métricas ficam disponíveis para capítulos publicados retornados pelo Archive.','Metrics appear for published chapters returned by Archive.')}</p><Link className="secondary-button" href="/dashboard">{l('Ver minhas obras','View my works')}</Link></div>}
      </section>
      <section className="analytics-sources" aria-labelledby="analytics-source-title"><h2 id="analytics-source-title">{l('Origem de tráfego','Traffic sources')}</h2><p>{l('Todas as obras · leituras registradas por origem.','All works · recorded reads by source.')}</p>
        {sources.length?sources.map(s=><div className="analytics-source-row" key={s.source}><strong>{s.source}</strong><div className="analytics-bar" aria-hidden="true"><i style={{width:(Number(s.hits||0)/maxSource*100)+'%'}}/></div><span>{num(s.hits)}</span></div>):<p className="analytics-source-empty">{l('Nenhuma origem registrada ainda.','No traffic sources recorded yet.')}</p>}
      </section>
    </>}
  </main></>
}
