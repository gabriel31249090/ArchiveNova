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

function formatAgo(value: string, locale: "en" | "pt-BR") {
  const timestamp = new Date(value).getTime()
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000))
  if (!Number.isFinite(minutes)) return '—'
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  if (minutes < 2) return relative.format(0, 'minute')
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.round(minutes / 60), 'hour')
  return relative.format(-Math.round(minutes / 1440), 'day')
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
  const { t, locale } = useUiLocale()
  const label = (pt: string, en: string) => locale === 'en' ? en : pt
  const num = (value: number | undefined) => Number(value || 0).toLocaleString(locale)
  const {isCurrent}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const {ask,dialog}=useNovaConfirm()
  const creatingRef=useRef(false),loadVersion=useRef(0)
  const [localAvailable,setLocalAvailable]=useState(false)
  useEffect(()=>{setLocalAvailable(Boolean(readLocalWriterDraft()));return()=>{loadVersion.current++}},[])

  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<'missing' | 'create' | ''>('')
  const [loadFailed,setLoadFailed] = useState(false)
  const [query,setQuery] = useState('')
  const filtered = drafts.filter(draft => [draft.title,draft.first_chapter_title].some(value => (value || '').toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale))))

  const loadDrafts = useCallback(async () => {
    if(!isCurrent())return
    const version=++loadVersion.current
    setLoading(true);setLoadFailed(false)
    const {data,error:loadError}=await rpc('my_writer_drafts')
    if(!isCurrent()||version!==loadVersion.current)return
    if (loadError) {
      reportClientIssue('writer-start')
      setLoadFailed(true)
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
        if(!local){setLocalAvailable(false);setError('missing');return}
        if(!await ask({title:label('Importar cópia deste navegador?','Import a copy from this browser?'),description:label('Este texto local não tem identificação de conta. Confirme que ele é seu e que deseja copiá-lo para sua conta atual. Não abriremos nem apagaremos a cópia antes de confirmar a criação.','This local text is not linked to an account. Confirm that it belongs to you and that you want to copy it to your current account. We will not open or remove the copy before creation is confirmed.'),confirmLabel:label('Importar para minha conta','Import to my account'),cancelLabel:label('Cancelar','Cancel')}))return
      }
      if(!isCurrent())return
      const words=local?htmlToPlainText(local.content).split(/\s+/u).filter(Boolean).length:0
      const {data,error:createError}=await rpc('create_writer_draft',{
        initial_title:local?.title||'',initial_chapter_title:local?.chapterTitle||'',initial_content_html:local?.content||'<p></p>',initial_content_json:EMPTY_DOC,initial_word_count:words,
      })
      if(!isCurrent())return
      const id=String((data as Record<string,unknown>|null)?.id||'')
      if(createError||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){setError('create');return}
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
        <Link className="writer-brand" href="/"><span aria-hidden="true">✦</span><strong>Archive Nova</strong></Link>
        <nav aria-label={label("Ferramentas do autor","Author tools")}><Link href="/dashboard">Creator Studio</Link><Link href="/dashboard/analytics">Analytics</Link><Link href="/dashboard/comments">{t("Comentários")}</Link><Link href="/cover-studio">{t("Capas")}</Link></nav>
        <button className="primary-button" type="button" disabled={creating} onClick={() => void createDraft()}>{creating ? label('Criando…','Creating…') : label('+ Novo rascunho','+ New draft')}</button>
      </header>

      <section className="writer-home-hero nova-aurora-surface">
        <div className="writer-home-intro">
          <p className="eyebrow">Writer Home · NovaDrop 03</p>
          <h1>{t("Volte para a história, não para um painel.")}</h1>
          <p>{t("Rascunhos, metas, planejamento, versões e publicação ficam no mesmo fluxo. O Archive Nova guarda o contexto; você continua escrevendo.")}</p>
          {loading || loadFailed ? <p role="status">{loading ? label('Carregando seus projetos…','Loading your projects…') : label('Sua lista está indisponível. Tente atualizar abaixo.','Your list is unavailable. Try refreshing below.')}</p> : latest ? <div className="writer-home-resume"><div><span>{t("CONTINUAR ESCREVENDO")}</span><strong>{latest.title || label('Obra sem título','Untitled work')}</strong><small>{latest.first_chapter_title || label('Capítulo atual','Current chapter')} · {num(latest.word_count)} {t('palavras')} · {formatAgo(latest.updated_at,locale)}</small></div><Link className="primary-button large" href={`/write/${latest.id}`}>{t("Continuar →")}</Link></div> : <button className="primary-button large" type="button" disabled={creating} onClick={() => void createDraft()}>{t("Começar a primeira história →")}</button>}
        </div>
        <div className="writer-home-pulse" aria-busy={loading}>
          <article><span>{t("Hoje")}</span><strong>{(loading || loadFailed) ? "—" : num(todayWords)}</strong><small>{t("de")}{' '}{(loading || loadFailed) ? "—" : num(dailyGoal)} {t("palavras")}</small><i><b style={{ width: `${Math.min(100, dailyGoal ? (todayWords / dailyGoal) * 100 : 0)}%` }} /></i></article>
          <article><span>{t("Últimos 7 dias")}</span><strong>{(loading || loadFailed) ? "—" : num(weekWords)}</strong><small>{t("de")}{' '}{(loading || loadFailed) ? "—" : num(weeklyGoal)} {t("palavras")}</small><i><b style={{ width: `${Math.min(100, weeklyGoal ? (weekWords / weeklyGoal) * 100 : 0)}%` }} /></i></article>
          <div className="writer-home-mini-stats"><span><b>{loading || loadFailed ? "—" : num(drafts.length)}</b>{' '}{t("rascunhos")}</span><span><b>{loading || loadFailed ? "—" : num(totalChapters)}</b>{' '}{t("capítulos")}</span><span><b>{(loading || loadFailed) ? "—" : num(totalWords)}</b>{' '}{t("palavras")}</span></div>
        </div>
      </section>

      {localAvailable?<section className="writer-home-resume writer-home-local-copy" aria-label={t("Cópia local")}><div><span>{t("CÓPIA LOCAL")}</span><strong>{t("Texto neste navegador")}</strong><small>{t("Sem vínculo de conta. Importe apenas se ele for seu.")}</small></div><button className="secondary-button" type="button" disabled={creating} onClick={()=>void createDraft(true)}>{t("Importar cópia local")}</button></section>:null}
      {error ? <div className="writer-home-error" role="alert">{error === 'missing' ? label('Não há mais uma cópia local disponível.','No local copy is available anymore.') : label('Não foi possível confirmar o novo rascunho. Seu texto local continua preservado.','The new draft could not be confirmed. Your local text is still preserved.')}</div> : null}



      <section className="writer-home-drafts" aria-busy={loading}>
        <header><div><p className="eyebrow">{t("Seus projetos")}</p><h2>{t("Rascunhos")}</h2></div><button className="secondary-button" type="button" disabled={loading} onClick={() => void loadDrafts()}>{t("Atualizar")}</button></header>
        {!loading && !loadFailed && drafts.length > 0 && <div className="writer-home-search"><label htmlFor="writer-home-search">{label('Buscar rascunhos','Search drafts')}</label><input id="writer-home-search" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={label('Título ou capítulo','Title or chapter')} /><span role="status">{num(filtered.length)} / {num(drafts.length)} {t('rascunhos')}</span></div>}
        {loading ? <div className="studio-loading" role="status"><span /><h2>{t("Carregando seus projetos…")}</h2></div> : loadFailed ? <div className="writer-home-empty" role="alert"><h2>{label('Não foi possível carregar seus rascunhos agora.','Could not load your drafts right now.')}</h2><p>{label('Tente atualizar a lista.','Try refreshing the list.')}</p><button type="button" className="secondary-button" onClick={()=>void loadDrafts()}>{label('Tentar novamente','Try again')}</button></div> : filtered.length ? <div className="writer-home-draft-grid">{filtered.map((draft) => {
          const goal = Number(draft.project_word_goal || 0)
          const progress = goal ? Math.min(100, Number(draft.word_count || 0) / goal * 100) : 0
          return <article key={draft.id} className="nova-spotlight-card"><div className="writer-home-draft-head"><span>{num(draft.chapter_count)} {label("CAP.","CH.")}</span><small>{formatAgo(draft.updated_at,locale)}</small></div><h3>{draft.title || label('Obra sem título','Untitled work')}</h3><p>{draft.first_chapter_title || label('Primeiro capítulo ainda sem título','First chapter is untitled')}</p><dl><div><dt>{t("Palavras")}</dt><dd>{num(draft.word_count)}</dd></div><div><dt>{t("Hoje")}</dt><dd>+{num(draft.today_words)}</dd></div></dl>{goal ? <div className="writer-home-project-progress"><span><b>{t("Meta do projeto")}</b><small>{Math.round(progress)}%</small></span><i><b style={{ width: `${progress}%` }} /></i></div> : null}<div className="writer-home-draft-actions"><Link className="primary-button" href={`/write/${draft.id}`}>{t("Escrever")}</Link><Link className="ghost-button" href={`/publish/${draft.id}`}>{t("Publicar")}</Link></div></article>
        })}</div> : drafts.length ? <div className="writer-home-empty"><h2>{label('Nenhum rascunho encontrado.','No matching drafts.')}</h2><button type="button" className="secondary-button" onClick={()=>setQuery('')}>{label('Limpar busca','Clear search')}</button></div> : <div className="writer-home-empty"><span>✎</span><h2>{t("Seu próximo projeto começa aqui.")}</h2><p>{t("Nenhum rascunho na nuvem ainda.")}</p><button className="primary-button" type="button" disabled={creating} onClick={() => void createDraft()}>{t("Criar rascunho")}</button></div>}
      </section>
      <section className="writer-home-tools">
        <Link href="/dashboard/analytics"><span>↗</span><div><strong>{t("Analytics do escritor")}</strong><small>{t("Retenção, leituras e origem do tráfego.")}</small></div></Link>
        <Link href="/dashboard/comments"><span>☵</span><div><strong>{t("Central de comentários")}</strong><small>{t("Responda leitores sem caçar capítulo por capítulo.")}</small></div></Link>
        <Link href="/dashboard"><span>⌘</span><div><strong>Creator Studio</strong><small>{t("Obras publicadas, biblioteca e gerenciamento.")}</small></div></Link>
      </section>
      {dialog}
    </main>
  )
}
