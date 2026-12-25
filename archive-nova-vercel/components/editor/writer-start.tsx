'use client'

import { useUiLocale, UiText, UiLanguageSwitch } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import {useNovaConfirm} from '@/components/ui/nova-confirm'
import { createClient } from '@/lib/supabase/client'
import { clearLocalWriterDraft, htmlToPlainText, readLocalWriterDraft } from '@/lib/writer-draft'

const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }

type DraftSummary = {
  id: string
  title: string
  revision: number
  created_at: string
  updated_at: string
  chapter_count: number
  word_count: number
  first_chapter_title: string
  daily_word_goal?: number
  weekly_word_goal?: number
  project_word_goal?: number | null
  today_words?: number
  week_words?: number
}

const StoryEditor = dynamic(
  () => import('@/components/editor/story-editor').then((module) => module.StoryEditor),
  {
    ssr: false,
    loading: () => <main className="writer-cloud-loading"><UiLanguageSwitch/><span>✦</span><h1><UiText message="Abrindo o Writer…"/></h1><p><UiText message="Carregando as ferramentas de edição."/></p></main>,
  },
)

function formatAgo(value: string) {
  const timestamp = new Date(value).getTime()
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000))
  if (minutes < 2) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `há ${hours}h`
  const days = Math.round(hours / 24)
  return `há ${days}d`
}

export function WriterStart() {
  const { t } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const {ready,viewer}=usePrivateViewer(supabase,'writer-home')
  if(!ready)return <main className="writer-cloud-loading"><UiLanguageSwitch/><span>✦</span><h1>{t("Preparando o Writer…")}</h1><p>{t("Buscando seu espaço de escrita.")}</p></main>
  if(!supabase||!viewer)return <StoryEditor/>
  return <WriterHomeSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function WriterHomeSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const { t } = useUiLocale()
  const {isCurrent}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const {ask,dialog}=useNovaConfirm()
  const creatingRef=useRef(false),loadVersion=useRef(0)
  const [localAvailable,setLocalAvailable]=useState(false)
  useEffect(()=>{setLocalAvailable(Boolean(readLocalWriterDraft()));return()=>{loadVersion.current++}},[])

  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const loadDrafts = useCallback(async () => {
    if(!isCurrent())return
    const version=++loadVersion.current
    setLoading(true)
    const {data,error:loadError}=await rpc('my_writer_drafts')
    if(!isCurrent()||version!==loadVersion.current)return
    if (loadError) {
      reportClientIssue('writer-start')
      setError('Não foi possível carregar seus rascunhos agora.')
      setDrafts([])
    } else {
      setDrafts(Array.isArray(data) ? data as unknown as DraftSummary[] : [])
    }
    setLoading(false)
  },[rpc,isCurrent])
  useEffect(()=>{void loadDrafts()},[loadDrafts])

  async function createDraft(importLocal=false){
    if(creatingRef.current||!isCurrent())return
    creatingRef.current=true;setCreating(true);setError('')
    try{
      const local=importLocal?readLocalWriterDraft():null
      if(importLocal){
        if(!local){setLocalAvailable(false);setError('Não há mais uma cópia local disponível.');return}
        if(!await ask({title:'Importar cópia deste navegador?',description:'Este texto local não tem identificação de conta. Confirme que ele é seu e que deseja copiá-lo para sua conta atual. Não abriremos nem apagaremos a cópia antes de confirmar a criação.',confirmLabel:'Importar para minha conta'}))return
      }
      if(!isCurrent())return
      const words=local?htmlToPlainText(local.content).split(/\s+/u).filter(Boolean).length:0
      const {data,error:createError}=await rpc('create_writer_draft',{
        initial_title:local?.title||'',initial_chapter_title:local?.chapterTitle||'',initial_content_html:local?.content||'<p></p>',initial_content_json:EMPTY_DOC,initial_word_count:words,
      })
      if(!isCurrent())return
      const id=String((data as Record<string,unknown>|null)?.id||'')
      if(createError||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){setError('Não foi possível confirmar o novo rascunho. Seu texto local continua preservado.');return}
      const now=readLocalWriterDraft()
      if(local&&now?.updatedAt===local.updatedAt&&now.content===local.content&&now.title===local.title&&now.chapterTitle===local.chapterTitle)clearLocalWriterDraft()
      window.location.href='/write/'+id
    }finally{creatingRef.current=false;if(isCurrent())setCreating(false)}
  }

  const latest = drafts[0]
  const todayWords = drafts.reduce((sum, draft) => sum + Number(draft.today_words || 0), 0)
  const weekWords = drafts.reduce((sum, draft) => sum + Number(draft.week_words || 0), 0)
  const dailyGoal = latest?.daily_word_goal || 1000
  const weeklyGoal = latest?.weekly_word_goal || 5000
  const totalWords = drafts.reduce((sum, draft) => sum + Number(draft.word_count || 0), 0)
  const totalChapters = drafts.reduce((sum, draft) => sum + Number(draft.chapter_count || 0), 0)

  return (
    <main className="writer-home-v49">
      <header className="writer-home-topbar"><UiLanguageSwitch/>
        <Link className="writer-brand" href="/"><span>✦</span><strong>Archive Nova</strong></Link>
        <nav><Link href="/dashboard">Creator Studio</Link><Link href="/dashboard/analytics">Analytics</Link><Link href="/dashboard/comments">{t("Comentários")}</Link><Link href="/cover-studio">{t("Capas")}</Link></nav>
        <button className="primary-button" type="button" disabled={creating} onClick={() => void createDraft()}>{creating ? 'Criando…' : '+ Novo rascunho'}</button>
      </header>

      <section className="writer-home-hero nova-aurora-surface">
        <div className="writer-home-intro">
          <p className="eyebrow">Writer Home · NovaDrop 03</p>
          <h1>{t("Volte para a história, não para um painel.")}</h1>
          <p>{t("Rascunhos, metas, planejamento, versões e publicação ficam no mesmo fluxo. O Archive Nova guarda o contexto; você continua escrevendo.")}</p>
          {latest ? <div className="writer-home-resume"><div><span>{t("CONTINUAR ESCREVENDO")}</span><strong>{latest.title || 'Obra sem título'}</strong><small>{latest.first_chapter_title || 'Capítulo atual'} · {Number(latest.word_count || 0).toLocaleString('pt-BR')} palavras · {formatAgo(latest.updated_at)}</small></div><Link className="primary-button large" href={`/write/${latest.id}`}>{t("Continuar →")}</Link></div> : <button className="primary-button large" type="button" onClick={() => void createDraft()}>{t("Começar a primeira história →")}</button>}
        </div>
        <div className="writer-home-pulse">
          <article><span>{t("Hoje")}</span><strong>{todayWords.toLocaleString('pt-BR')}</strong><small>{t("de")}{' '}{dailyGoal.toLocaleString('pt-BR')} palavras</small><i><b style={{ width: `${Math.min(100, dailyGoal ? (todayWords / dailyGoal) * 100 : 0)}%` }} /></i></article>
          <article><span>{t("Últimos 7 dias")}</span><strong>{weekWords.toLocaleString('pt-BR')}</strong><small>{t("de")}{' '}{weeklyGoal.toLocaleString('pt-BR')} palavras</small><i><b style={{ width: `${Math.min(100, weeklyGoal ? (weekWords / weeklyGoal) * 100 : 0)}%` }} /></i></article>
          <div className="writer-home-mini-stats"><span><b>{drafts.length}</b>{' '}{t("rascunhos")}</span><span><b>{totalChapters}</b>{' '}{t("capítulos")}</span><span><b>{totalWords.toLocaleString('pt-BR')}</b>{' '}{t("palavras")}</span></div>
        </div>
      </section>

      {localAvailable?<section className="writer-home-resume" aria-label={t("Cópia local")}><div><span>{t("CÓPIA LOCAL")}</span><strong>{t("Texto neste navegador")}</strong><small>{t("Sem vínculo de conta. Importe apenas se ele for seu.")}</small></div><button className="secondary-button" type="button" disabled={creating} onClick={()=>void createDraft(true)}>{t("Importar cópia local")}</button></section>:null}
      {error ? <div className="writer-home-error" role="alert">{error}</div> : null}

      <section className="writer-home-tools">
        <Link href="/dashboard/analytics"><span>↗</span><div><strong>{t("Analytics do escritor")}</strong><small>{t("Retenção, leituras e origem do tráfego.")}</small></div></Link>
        <Link href="/dashboard/comments"><span>☵</span><div><strong>{t("Central de comentários")}</strong><small>{t("Responda leitores sem caçar capítulo por capítulo.")}</small></div></Link>
        <Link href="/dashboard"><span>⌘</span><div><strong>Creator Studio</strong><small>{t("Obras publicadas, biblioteca e gerenciamento.")}</small></div></Link>
      </section>

      <section className="writer-home-drafts">
        <header><div><p className="eyebrow">{t("Seus projetos")}</p><h2>{t("Rascunhos")}</h2></div><button className="secondary-button" type="button" onClick={() => void loadDrafts()}>{t("Atualizar")}</button></header>
        {loading ? <div className="studio-loading"><span /><h2>{t("Carregando seus projetos…")}</h2></div> : drafts.length ? <div className="writer-home-draft-grid">{drafts.map((draft) => {
          const goal = Number(draft.project_word_goal || 0)
          const progress = goal ? Math.min(100, Number(draft.word_count || 0) / goal * 100) : 0
          return <article key={draft.id} className="nova-spotlight-card"><div className="writer-home-draft-head"><span>{Number(draft.chapter_count || 0)} CAP.</span><small>{formatAgo(draft.updated_at)}</small></div><h3>{draft.title || 'Obra sem título'}</h3><p>{draft.first_chapter_title || 'Primeiro capítulo ainda sem título'}</p><dl><div><dt>{t("Palavras")}</dt><dd>{Number(draft.word_count || 0).toLocaleString('pt-BR')}</dd></div><div><dt>{t("Hoje")}</dt><dd>+{Number(draft.today_words || 0).toLocaleString('pt-BR')}</dd></div></dl>{goal ? <div className="writer-home-project-progress"><span><b>{t("Meta do projeto")}</b><small>{Math.round(progress)}%</small></span><i><b style={{ width: `${progress}%` }} /></i></div> : null}<div className="writer-home-draft-actions"><Link className="primary-button" href={`/write/${draft.id}`}>{t("Escrever")}</Link><Link className="ghost-button" href={`/publish/${draft.id}`}>{t("Publicar")}</Link></div></article>
        })}</div> : <div className="writer-home-empty"><span>✎</span><h2>{t("Seu próximo projeto começa aqui.")}</h2><p>{t("Nenhum rascunho na nuvem ainda.")}</p><button className="primary-button" type="button" onClick={() => void createDraft()}>{t("Criar rascunho")}</button></div>}
      </section>
      {dialog}
    </main>
  )
}
