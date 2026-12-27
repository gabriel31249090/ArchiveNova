'use client'

import { reportClientIssue } from '@/lib/client-diagnostic'

import Link from 'next/link'
import { useUiLocale, UiText } from '@/components/shared/ui-locale'
import { useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import type { CreatorDashboardTotals, CreatorRecentComment, WorkCardData } from '@/lib/types'
import type { CloudDraftListItem } from '@/lib/cloud-drafts'

function normalizeWork(row: Record<string, unknown>): WorkCardData {
  return {
    id: String(row.id || ''), creator_id: String(row.creator_id || ''), title: String(row.title || ''), summary: String(row.summary || ''),
    rating: String(row.rating || 'NOT_RATED') as WorkCardData['rating'], status: String(row.status || 'ONGOING') as WorkCardData['status'],
    visibility: String(row.visibility || 'PUBLIC') as WorkCardData['visibility'], language: String(row.language || 'pt-BR'), expected_chapters: row.expected_chapters == null ? null : Number(row.expected_chapters),
    word_count: Number(row.word_count || 0), chapter_count: Number(row.chapter_count || 0), kudos_count: Number(row.kudos_count || 0), bookmarks_count: Number(row.bookmarks_count || 0), comments_count: Number(row.comments_count || 0), hits_count: Number(row.hits_count || 0), allow_comments: Boolean(row.allow_comments),
    published_at: row.published_at ? String(row.published_at) : null, updated_at: String(row.updated_at || ''), created_at: String(row.created_at || ''), author_username: String(row.author_username || ''), author_display_name: String(row.author_display_name || row.author_username || ''), fandoms: Array.isArray(row.fandoms) ? row.fandoms.map(String) : [], tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
  }
}

const ZERO_TOTALS: CreatorDashboardTotals = { works: 0, published: 0, ongoing: 0, complete: 0, drafts: 0, words: 0, hits: 0, kudos: 0, bookmarks: 0, comments: 0, followers: 0, subscribers: 0, unread_notifications: 0 }

function fmt(value: number, locale='pt-BR') { return new Intl.NumberFormat(locale, { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value || 0) }
function date(value: string, locale='pt-BR') { const parsed=new Date(value);return value&&Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' }).format(parsed) : '—' }
function statusLabel(value: WorkCardData['status']) { return value === 'COMPLETE' ? 'Concluída' : value === 'HIATUS' ? 'Hiato' : value === 'DRAFT' ? 'Rascunho' : 'Em andamento' }

export function CreatorDashboard() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const {ready,viewer}=usePrivateViewer(supabase,'creator-dashboard')
  if(!ready)return <StudioLoading/>
  if(!supabase||!viewer)return <StudioGate/>
  return <CreatorSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function StudioLoading(){return <><NovaHeader title="Creator Studio"/><main className="studio-page"><div className="studio-loading" role="status"><span/><h1><UiText message="Preparando seu Studio…"/></h1><p><UiText message="Carregando obras, métricas e atividade."/></p></div></main></>}
function StudioGate(){return <><NovaHeader title="Creator Studio"/><main className="studio-page"><div className="studio-gate"><span>✦</span><p className="eyebrow">Creator Studio</p><h1><UiText message="Seu espaço para escrever, publicar e acompanhar suas histórias."/></h1><p><UiText message="Entre na sua conta para abrir o painel do autor."/></p><Link className="primary-button large" href="/explore?auth=login&return=/dashboard"><UiText message="Entrar no Archive Nova"/></Link></div></main></>}
function CreatorSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale,t,translateKnownMessage}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const number=(n:number)=>fmt(n,locale)
  const formattedDate=(value:string)=>date(value,locale)
  const {id:viewerId,isCurrent,authorize}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const mutation=useRef(false),draftVersion=useRef(0)

  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [totals, setTotals] = useState<CreatorDashboardTotals>(ZERO_TOTALS)
  const [works, setWorks] = useState<WorkCardData[]>([])
  const [topWorks, setTopWorks] = useState<WorkCardData[]>([])
  const [comments, setComments] = useState<CreatorRecentComment[]>([])
  const [drafts, setDrafts] = useState<CloudDraftListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadFailed,setLoadFailed]=useState(false)
  const [draftState,setDraftState]=useState<'loading'|'ready'|'error'>('loading')
  const [reload,setReload]=useState(0)
  const [mutating,setMutating]=useState(false)
  const [tab, setTab] = useState<'overview' | 'works' | 'drafts' | 'activity'>('overview')
  const [filter, setFilter] = useState<'ALL' | WorkCardData['status']>('ALL')
  const [query, setQuery] = useState('')

  useEffect(() => {
    setLoading(true);setLoadFailed(false);setDraftState('loading');setError('')
    const controller=new AbortController()
    const valid=()=>isCurrent()&&!controller.signal.aborted
    void (async()=>{
      try{
      const token=await authorize()
      if(!valid())return
      if(!token){setLoadFailed(true);setLoading(false);return}
      const [profileResponse,dashboardResponse,draftsResponse]=await Promise.all([
        supabase.from('profiles').select('username,display_name').eq('id',viewerId).setHeader('Authorization','Bearer '+token).abortSignal(controller.signal).maybeSingle(),
        supabase.rpc('creator_dashboard').setHeader('Authorization','Bearer '+token).abortSignal(controller.signal),
        supabase.rpc('my_writer_drafts').setHeader('Authorization','Bearer '+token).abortSignal(controller.signal),
      ])
      if(!valid())return
      if (profileResponse.data) {
        const profile = profileResponse.data as { username: string; display_name: string | null }
        setUsername(profile.username)
        setDisplayName(profile.display_name || profile.username)
      }
      if (dashboardResponse.error) {
        reportClientIssue('creator-dashboard')
        setLoadFailed(true)
        setLoading(false)
        return
      }
      const data = (dashboardResponse.data || {}) as Record<string, unknown>
      const rawTotals = (data.totals || {}) as Record<string, unknown>
      setTotals(Object.fromEntries(Object.keys(ZERO_TOTALS).map((key) => [key, Number(rawTotals[key] || 0)])) as unknown as CreatorDashboardTotals)
      setWorks(((data.works || []) as Record<string, unknown>[]).map(normalizeWork).filter(row=>row.creator_id===viewerId))
      setTopWorks(((data.top_works || []) as Record<string, unknown>[]).map(normalizeWork).filter(row=>row.creator_id===viewerId))
      setComments(((data.recent_comments || []) as Record<string, unknown>[]).map((item) => ({
        id: String(item.id || ''), body: String(item.body || ''), created_at: String(item.created_at || ''), chapter_id: String(item.chapter_id || ''), chapter_number: Number(item.chapter_number || 0), chapter_title: item.chapter_title == null ? null : String(item.chapter_title), work_id: String(item.work_id || ''), work_title: String(item.work_title || ''), user_id: String(item.user_id || ''), username: String(item.username || ''), display_name: String(item.display_name || item.username || ''),
      })))
      setDraftState(draftsResponse.error?'error':'ready')
      if (!draftsResponse.error) setDrafts(((draftsResponse.data || []) as Record<string, unknown>[]).map((item) => ({
        id: String(item.id || ''), title: String(item.title || ''), revision: Number(item.revision || 1), created_at: String(item.created_at || ''), updated_at: String(item.updated_at || ''), chapter_count: Number(item.chapter_count || 0), word_count: Number(item.word_count || 0), first_chapter_title: String(item.first_chapter_title || ''),
      })))
      setLoading(false)
      }catch{if(valid()){setLoadFailed(true);setLoading(false)}}
    })()
    return()=>controller.abort()
  }, [supabase,viewerId,isCurrent,authorize,reload])

  async function refreshDrafts(){
    if(!isCurrent())return
    const version=++draftVersion.current
    setDraftState('loading')
    try{
    const {data,error:refreshError}=await rpc('my_writer_drafts')
    if(!isCurrent()||version!==draftVersion.current)return
    if(refreshError){setDraftState('error');return}
    setDrafts(((data||[]) as Record<string,unknown>[]).map(item=>({id:String(item.id||''),title:String(item.title||''),revision:Number(item.revision||1),created_at:String(item.created_at||''),updated_at:String(item.updated_at||''),chapter_count:Number(item.chapter_count||0),word_count:Number(item.word_count||0),first_chapter_title:String(item.first_chapter_title||'')})))
    setDraftState('ready')
    }catch{if(isCurrent()&&version===draftVersion.current)setDraftState('error')}
  }
  async function renameDraft(item:CloudDraftListItem){
    if(!isCurrent()||mutation.current)return
    const nextTitle=window.prompt(l('Novo título do rascunho:','New draft title:'),item.title||'')
    if(nextTitle===null||!isCurrent())return
    mutation.current=true;setMutating(true);setError('')
    try{
      const {error:renameError}=await rpc('rename_writer_draft',{target_draft:item.id,next_title:nextTitle})
      if(!isCurrent())return
      if(renameError){setError('Não foi possível renomear o rascunho.');return}
      await refreshDrafts()
    }catch{if(isCurrent())setError('Não foi possível renomear o rascunho.')}finally{mutation.current=false;if(isCurrent())setMutating(false)}
  }
  async function duplicateDraft(id:string){
    if(!isCurrent()||mutation.current)return
    mutation.current=true;setMutating(true);setError('')
    try{
      const {data,error:duplicateError}=await rpc('duplicate_writer_draft',{target_draft:id})
      if(!isCurrent())return
      if(duplicateError){setError('Não foi possível duplicar o rascunho.');return}
      await refreshDrafts()
      if(isCurrent()&&typeof data==='string'&&/^[0-9a-f-]{36}$/i.test(data)&&await confirmAction({title:l('Cópia criada','Copy created'),description:l('Deseja abrir o novo rascunho agora?','Open the new draft now?'),confirmLabel:l('Abrir rascunho','Open draft'),cancelLabel:l('Cancelar','Cancel')})&&isCurrent())window.location.href='/write/'+data
    }catch{if(isCurrent())setError('Não foi possível duplicar o rascunho.')}finally{mutation.current=false;if(isCurrent())setMutating(false)}
  }
  async function deleteDraft(item:CloudDraftListItem){
    if(!isCurrent()||mutation.current)return
    mutation.current=true;setError('')
    try{
      if(!await confirmAction({title:l('Excluir','Delete')+` “${item.title||l('Sem título','Untitled')}”?`,description:l('Esse rascunho será excluído permanentemente e não poderá ser recuperado pela interface.','This draft will be permanently deleted and cannot be recovered through the interface.'),confirmLabel:l('Excluir rascunho','Delete draft'),cancelLabel:l('Cancelar','Cancel'),tone:'danger'})||!isCurrent())return
      setMutating(true)
      const {error:deleteError}=await rpc('delete_writer_draft',{target_draft:item.id})
      if(!isCurrent())return
      if(deleteError){setError('Não foi possível excluir o rascunho.');return}
      setDrafts(current=>current.filter(draft=>draft.id!==item.id))
    }catch{if(isCurrent())setError('Não foi possível excluir o rascunho.')}finally{mutation.current=false;if(isCurrent())setMutating(false)}
  }

  const filteredWorks = useMemo(() => works.filter((work) => {
    const matchesFilter = filter === 'ALL' || work.status === filter
    const needle = query.trim().toLocaleLowerCase(locale)
    const matchesQuery = !needle || `${work.title} ${work.summary} ${work.fandoms.join(' ')} ${work.tags.join(' ')}`.toLocaleLowerCase(locale).includes(needle)
    return matchesFilter && matchesQuery
  }), [works, filter, query, locale])

  const latestDraft=useMemo(()=>drafts.reduce<CloudDraftListItem|null>((latest,item)=>!latest||Date.parse(item.updated_at)>Date.parse(latest.updated_at)?item:latest,null),[drafts])
  if(loading)return <StudioLoading/>
  if(loadFailed)return <><NovaHeader title="Creator Studio"/><main className="studio-page studio-reference-polish"><section className="studio-panel studio-retry" role="alert"><h1>{l('Não foi possível carregar o Creator Studio.','Could not load Creator Studio.')}</h1><p>{l('As métricas não estão disponíveis agora. Tente novamente.','Metrics are temporarily unavailable. Please try again.')}</p><button type="button" className="secondary-button" onClick={()=>{setLoading(true);setReload(n=>n+1)}}>{l('Tentar novamente','Try again')}</button></section></main></>
  const draftRetry=<button type="button" className="secondary-button" disabled={draftState==='loading'||mutating} onClick={()=>void refreshDrafts()}>{l('Atualizar rascunhos','Refresh drafts')}</button>

  return (
    <>
      <NovaHeader title="Creator Studio" />
      <main className="studio-page studio-reference-polish">
        <section className="studio-hero">
          <div><p className="eyebrow">Creator Studio</p><h1>{displayName||username?<>{t("Olá,")} {displayName || username}.</>:l("Seu Creator Studio","Your Creator Studio")}</h1><p><UiText message="Seu arquivo criativo, suas métricas e tudo que precisa de atenção em um só lugar."/></p></div>
          <div className="studio-hero-actions"><Link className="secondary-button" href="/dashboard/analytics">Analytics</Link><Link className="secondary-button" href="/dashboard/library"><UiText message="Organização"/></Link><Link className="secondary-button" href="/collaboration"><UiText message="Colaboração"/></Link>{username?<Link className="secondary-button" href={`/users/${encodeURIComponent(username)}`}><UiText message="Ver perfil público"/></Link>:null}<Link className="primary-button large" href="/write"><NovaIcon name="write" size={17} /> {t("Nova história")}</Link></div>
        </section>

        {error ? <div className="studio-alert error" role="alert">{translateKnownMessage(error)}</div> : null}

        <nav className="studio-tabs" aria-label={t("Seções do Studio")}>
          <button className={tab === 'overview' ? 'active' : ''} aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}><UiText message="Visão geral"/></button>
          <button className={tab === 'works' ? 'active' : ''} aria-pressed={tab === 'works'} onClick={() => setTab('works')}>{t("Minhas obras")} <span>{number(totals.works)}</span></button>
          <button className={tab === 'drafts' ? 'active' : ''} aria-pressed={tab === 'drafts'} onClick={() => setTab('drafts')}>{t("Rascunhos")} <span>{draftState==='ready'?number(drafts.length):'—'}</span></button>
          <button className={tab === 'activity' ? 'active' : ''} aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>{t("Atividade")} <span>{number(totals.unread_notifications)}</span></button>
        </nav>

        {tab === 'overview' ? (
          <div className="studio-section-stack">
            <section className="studio-resume" aria-labelledby="studio-resume-title">
              <div className="studio-resume-icon" aria-hidden="true"><NovaIcon name="book" size={32} /></div>
              <div className="studio-resume-copy"><p className="eyebrow">{t("Seu próximo capítulo")}</p><h2 id="studio-resume-title">{draftState==='loading'?l("Carregando rascunhos…","Loading drafts…"):draftState==='error'?l("Rascunhos indisponíveis","Drafts unavailable"):latestDraft?(latestDraft.title||t("Obra sem título")):t("Uma nova história começa aqui")}</h2>
                <p>{draftState==='loading'?l("Aguarde um momento.","Please wait."):draftState==='error'?l("Atualize a lista para encontrar seu último rascunho.","Refresh the list to find your latest draft."):latestDraft?<>{number(latestDraft.word_count)} {t("palavras")} · {t("Editado")} {formattedDate(latestDraft.updated_at)}</>:t("Abra o Writer para transformar sua próxima ideia em um rascunho.")}</p></div>
              {draftState!=='ready'?draftRetry:<Link className="primary-button large studio-resume-action" href={latestDraft?'/write/'+latestDraft.id:'/write'}>{latestDraft?t("Continuar escrevendo"):t("Começar a escrever")} <NovaIcon name="arrowRight" size={18}/></Link>}
            </section>
            <section className="studio-metric-grid" aria-label={t("Métricas do seu arquivo")}>
              <article className="studio-metric primary"><span><NovaIcon name="book" size={16} aria-hidden="true"/> {t("Obras")}</span><strong>{number(totals.works)}</strong><small>{number(totals.ongoing)} {t("em andamento")} · {number(totals.complete)} {t("concluídas")}</small></article>
              <article className="studio-metric"><span><NovaIcon name="write" size={16} aria-hidden="true"/> {t("Palavras")}</span><strong>{number(totals.words)}</strong><small><UiText message="em todas as suas obras"/></small></article>
              <article className="studio-metric"><span><NovaIcon name="eye" size={16} aria-hidden="true"/> {t("Leituras")}</span><strong>{number(totals.hits)}</strong><small><UiText message="visualizações acumuladas"/></small></article>
              <article className="studio-metric"><span><NovaIcon name="heart" size={16} aria-hidden="true"/> {t("Kudos")}</span><strong>{number(totals.kudos)}</strong><small>{number(totals.bookmarks)} {l("favoritos","bookmarks")}</small></article>
              <article className="studio-metric"><span><NovaIcon name="comment" size={16} aria-hidden="true"/> {t("Comentários")}</span><strong>{number(totals.comments)}</strong><small><UiText message="interações de leitores"/></small></article>
              <article className="studio-metric"><span><NovaIcon name="user" size={16} aria-hidden="true"/> {t("Seguidores")}</span><strong>{number(totals.followers)}</strong><small>{number(totals.subscribers)} {t("inscrições em obras")}</small></article>
            </section>

            <section className="studio-grid-2">
              <div className="studio-panel">
                <header><div><p className="eyebrow">Performance</p><h2><UiText message="Obras em destaque"/></h2></div><button className="text-button" onClick={() => setTab('works')}><UiText message="Ver todas →"/></button></header>
                {topWorks.length ? <div className="studio-ranking">{topWorks.map((work, index) => <article key={work.id}><b>{String(index + 1).padStart(2, '0')}</b><div><Link href={`/works/${work.id}`}>{work.title}</Link><small>{number(work.hits_count)} {t("Leituras").toLocaleLowerCase(locale)} · {number(work.kudos_count)} kudos · {number(work.comments_count)} {t("Comentários").toLocaleLowerCase(locale)}</small></div><Link className="studio-mini-action" href={`/works/${work.id}/manage`}><UiText message="Gerenciar"/></Link></article>)}</div> : <div className="studio-empty"><span>✎</span><p><UiText message="Publique uma obra para começar a acompanhar seu desempenho."/></p></div>}
              </div>

              <div className="studio-panel">
                <header><div><p className="eyebrow"><UiText message="Agora"/></p><h2><UiText message="Atividade recente"/></h2></div><Link className="text-button" href="/notifications"><UiText message="Notificações →"/></Link></header>
                {comments.length ? <div className="studio-comment-feed">{comments.slice(0, 5).map((comment) => <article key={comment.id}><Link className="studio-avatar" href={`/users/${encodeURIComponent(comment.username)}`}>{comment.display_name.slice(0, 1).toUpperCase()}</Link><div><p><strong>{comment.display_name}</strong> {l("comentou em","commented on")} <Link href={`/works/${comment.work_id}`}>{comment.work_title}</Link></p><blockquote>{comment.body}</blockquote><small>{formattedDate(comment.created_at)}</small></div></article>)}</div> : <div className="studio-empty"><span>☁</span><p><UiText message="Quando leitores comentarem suas histórias, a atividade aparecerá aqui."/></p></div>}
              </div>
            </section>

            <section className="studio-quick-actions">
              <Link href="/write"><span>✎</span><div><strong><UiText message="Escrever"/></strong><small><UiText message="Começar uma nova história"/></small></div><b>→</b></Link>
              <button onClick={() => setTab('drafts')}><span>☁</span><div><strong><UiText message="Seus rascunhos"/></strong><small>{draftState!=='ready'?l("Lista indisponível","List unavailable"):drafts.length ? number(drafts.length)+" "+l("sincronizado(s)","synced") : l("Nenhum rascunho ainda","No drafts yet")}</small></div><b>→</b></button>
              <Link href="/notifications"><span><NovaIcon name="bell" size={19} /></span><div><strong><UiText message="Ver atividade"/></strong><small>{totals.unread_notifications ? number(totals.unread_notifications)+" "+l("não lidas","unread") : l("Tudo em dia","All caught up")}</small></div><b>→</b></Link>
            </section>
          </div>
        ) : null}

        {tab === 'works' ? (
          <section className="studio-works-section">
            <div className="studio-works-toolbar">
              <div className="studio-search"><span><NovaIcon name="search" size={17} /></span><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("Buscar nas suas obras…")} placeholder={t("Buscar nas suas obras…")} /></div>
              <div className="studio-filter-row">{([['ALL','Todas'],['ONGOING','Em andamento'],['COMPLETE','Concluídas'],['HIATUS','Hiato'],['DRAFT','Rascunhos']] as const).map(([value,label]) => <button key={value} className={filter === value ? 'active' : ''} aria-pressed={filter===value} onClick={() => setFilter(value)}>{t(label)}</button>)}</div>
            </div>
            {filteredWorks.length ? <div className="studio-work-list">{filteredWorks.map((work) => <article key={work.id} className="studio-work-row"><div className="studio-work-rating">{work.rating === 'GENERAL' ? 'G' : work.rating === 'TEEN' ? 'T' : work.rating === 'MATURE' ? 'M' : work.rating === 'EXPLICIT' ? 'E' : '?'}</div><div className="studio-work-copy"><div className="studio-work-title"><Link href={`/works/${work.id}`}>{work.title}</Link><span className={`studio-status ${work.status.toLowerCase()}`}>{translateKnownMessage(statusLabel(work.status))}</span></div><p>{work.summary || t('Sem resumo.')}</p><div className="studio-work-tags">{work.fandoms.slice(0,2).map((tag) => <span key={tag}>{tag}</span>)}</div></div><div className="studio-work-numbers"><span><strong>{number(work.word_count)}</strong> {t("palavras")}</span><span><strong>{number(work.hits_count)}</strong> {l("leituras","reads")}</span><span><strong>{number(work.kudos_count)}</strong> kudos</span><span><strong>{number(work.chapter_count)}{work.expected_chapters ? `/${number(work.expected_chapters)}` : ''}</strong> {t("capítulos")}</span></div><div className="studio-work-actions"><small>{l("Atualizada","Updated")} {formattedDate(work.updated_at)}</small><Link className="secondary-button" href={`/works/${work.id}/manage`}><UiText message="Gerenciar"/></Link></div></article>)}</div> : <div className="studio-empty large"><span>⌕</span><h2><UiText message="Nenhuma obra encontrada"/></h2><p><UiText message="Tente outro filtro ou comece uma nova história."/></p><Link className="primary-button" href="/write"><UiText message="Nova história"/></Link></div>}
          </section>
        ) : null}

        {tab === 'drafts' ? (
          <section className="studio-drafts-section">
            <div className="studio-drafts-head"><div><p className="eyebrow">Writer Cloud</p><h2><UiText message="Rascunhos sincronizados"/></h2><p><UiText message="Continue exatamente de onde parou em qualquer dispositivo."/></p></div><div className="studio-drafts-controls">{draftRetry}<Link className="primary-button" href="/write"><UiText message="＋ Novo rascunho"/></Link></div></div>
            {draftState==='loading'?<div className="studio-loading" role="status"><h2>{l("Carregando rascunhos…","Loading drafts…")}</h2></div>:draftState==='error'?<div className="studio-empty large" role="alert"><h2>{l("Não foi possível carregar os rascunhos.","Could not load your drafts.")}</h2><p>{l("Tente atualizar a lista. Seus rascunhos não foram alterados.","Try refreshing the list. Your drafts have not changed.")}</p></div>:drafts.length ? <div className="studio-draft-grid">{drafts.map((draft) => <article key={draft.id} className="studio-draft-card"><div className="studio-draft-icon">✎</div><div className="studio-draft-copy"><span>{l("RASCUNHO","DRAFT")} · {number(draft.chapter_count)} {draft.chapter_count === 1 ? l("capítulo","chapter") : t("capítulos")}</span><h3>{draft.title || t('Obra sem título')}</h3><p>{draft.first_chapter_title || t('Primeiro capítulo sem título')}</p><small>{number(draft.word_count)} {t("palavras")} · {l("editado","edited")} {formattedDate(draft.updated_at)}</small></div><div className="studio-draft-actions"><Link className="primary-button" href={`/write/${draft.id}`}><UiText message="Continuar"/></Link><button type="button" disabled={mutating} onClick={() => void renameDraft(draft)}><UiText message="Renomear"/></button><button type="button" disabled={mutating} onClick={() => void duplicateDraft(draft.id)}><UiText message="Duplicar"/></button><button className="danger" type="button" disabled={mutating} onClick={() => void deleteDraft(draft)}><UiText message="Excluir"/></button></div></article>)}</div> : <div className="studio-empty large"><span>✎</span><h2><UiText message="Nenhum rascunho na nuvem"/></h2><p><UiText message="Comece uma história e o Archive Nova salvará tudo automaticamente na sua conta."/></p><Link className="primary-button" href="/write"><UiText message="Começar a escrever"/></Link></div>}
          </section>
        ) : null}

        {tab === 'activity' ? (
          <section className="studio-activity-section">
            <div className="studio-panel activity-large"><header><div><p className="eyebrow"><UiText message="Comentários"/></p><h2><UiText message="Conversas nas suas histórias"/></h2><p><UiText message="Os comentários mais recentes de todas as suas obras."/></p></div><div className="studio-activity-controls"><Link className="secondary-button" href="/dashboard/comments">{l("Central de comentários","Comment center")}</Link><Link className="primary-button" href="/notifications"><UiText message="Central de notificações"/></Link></div></header>{comments.length ? <div className="studio-comment-feed expanded">{comments.map((comment) => <article key={comment.id}><Link className="studio-avatar" href={`/users/${encodeURIComponent(comment.username)}`}>{comment.display_name.slice(0,1).toUpperCase()}</Link><div><p><strong>{comment.display_name}</strong> · <Link href={`/works/${comment.work_id}`}>{comment.work_title}</Link> · {l("capítulo","chapter")} {number(comment.chapter_number)}</p><blockquote>{comment.body}</blockquote><small>{formattedDate(comment.created_at)}</small></div></article>)}</div> : <div className="studio-empty"><span>☁</span><p><UiText message="Ainda não há comentários recentes."/></p></div>}</div>
          </section>
        ) : null}
        {confirmDialog}
      </main>
    </>
  )
}
