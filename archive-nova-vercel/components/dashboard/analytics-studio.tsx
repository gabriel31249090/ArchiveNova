'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'

type ChapterAnalytic={id:string;work_id:string;work_title:string;chapter_number:number;title:string|null;hits:number;unique_30d:number;retention:number}
type Source={source:string;hits:number}

export function AnalyticsStudio(){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'creator-analytics')
  if(!ready)return <><NovaHeader title="Analytics"/><main className="analytics-page"><div className="studio-loading"><h1>Carregando sessão…</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Analytics"/><main className="analytics-page"><div className="writer-home-empty"><h1>Entre para acessar suas métricas.</h1><Link className="primary-button" href="/explore?auth=login&return=/dashboard/analytics">Entrar</Link></div></main></>
  return <AnalyticsSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function AnalyticsSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const rpc=usePrivateRpc(supabase,viewer),{isCurrent}=viewer
  const [failure,setFailure]=useState(false)
  const [chapters,setChapters]=useState<ChapterAnalytic[]>([])
  const [sources,setSources]=useState<Source[]>([])
  const [loading,setLoading]=useState(true)
  useEffect(()=>{
    let live=true
    void(async()=>{const {data,error}=await rpc('creator_analytics',{target_work:null});if(!live||!isCurrent())return;if(error){setFailure(true);setLoading(false);return}const p=(data||{}) as {chapters?:ChapterAnalytic[];sources?:Source[]};setChapters(p.chapters||[]);setSources(p.sources||[]);setLoading(false)})()
    return()=>{live=false}
  },[rpc,isCurrent])
  const maxHits=Math.max(1,...chapters.map(x=>Number(x.hits||0)))
  const total=chapters.reduce((s,x)=>s+Number(x.hits||0),0)
  const avg=chapters.length?Math.round(chapters.reduce((s,x)=>s+Number(x.retention||0),0)/chapters.length):0
  return <><NovaHeader title="Analytics"/><main className="analytics-page"><header className="analytics-hero"><div><p className="eyebrow">Creator Studio+</p><h1>Leitura por capítulo</h1><p>Veja quais capítulos seguram leitores e de onde chegam as visitas.</p></div><Link className="secondary-button" href="/dashboard">Voltar ao Studio</Link></header>
  {failure?<p role="alert">Não foi possível carregar suas métricas. Recarregue para tentar novamente.</p>:null}
  {!failure?<section className="analytics-kpis"><article><strong>{total.toLocaleString('pt-BR')}</strong><span>leituras registradas</span></article><article><strong>{chapters.length}</strong><span>capítulos medidos</span></article><article><strong>{avg}%</strong><span>retenção média</span></article></section>:null}
  {failure?null:loading?<div className="studio-loading"><span/><h2>Calculando…</h2></div>:<><section className="analytics-chart"><header><h2>Retenção por capítulo</h2></header>{chapters.map(ch=><article key={ch.id}><div><strong>{ch.work_title}</strong><span>Cap. {ch.chapter_number} · {ch.title||'Sem título'}</span></div><div className="analytics-bar"><i style={{width:(Number(ch.hits||0)/maxHits*100)+'%'}}/><b>{Number(ch.hits||0).toLocaleString('pt-BR')}</b></div><span className="analytics-retention">{Math.round(Number(ch.retention||0))}%</span></article>)}</section><section className="analytics-sources"><h2>Origem de tráfego</h2>{sources.map(s=><div key={s.source}><strong>{s.source}</strong><span>{Number(s.hits||0).toLocaleString('pt-BR')}</span></div>)}</section></>}
  </main></>
}
