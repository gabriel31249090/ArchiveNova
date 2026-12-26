'use client'

import type { UiMessage } from '@/lib/ui-dictionary'
import { useUiLocale } from '@/components/shared/ui-locale'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import {WorkCoverThumb} from '@/components/shared/work-cover-thumb'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import type { WorkCardData } from '@/lib/types'

type LibraryState = 'TO_READ' | 'READING' | 'COMPLETED' | 'FAVORITE'
type LibraryEntry = WorkCardData & {
  library_state: LibraryState
  library_rating?: number | null
  library_note?: string | null
  last_chapter_id?: string | null
  progress?: number
  last_read_at?: string | null
}
type HistoryEntry = WorkCardData & {
  last_chapter_id?: string | null
  progress?: number
  completed?: boolean
  last_read_at?: string | null
}
type Shelf = { id:string; name:string; slug:string; description:string|null; visibility:string; count:number; updated_at:string }

const LABELS: Record<LibraryState,UiMessage> = {
  TO_READ:'Quero ler', READING:'Lendo', COMPLETED:'Concluídas', FAVORITE:'Favoritas',
}

export function LibraryPage() {
  const { t,locale,translateKnownMessage } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'library')
  return <div className="nova-library-world nova-library-polished">
    <NovaHeader title={t("Biblioteca")} />
    {!ready?<LibraryLoading/>:!viewer||!supabase?<LibraryGate/>:<LibrarySession key={viewer.epoch} supabase={supabase} viewer={viewer}/>}
  </div>
}

function LibraryLoading(){const {t}=useUiLocale();return <main className="nova-library-page library-immersive"><div className="studio-loading"><span /><h1>{t("Abrindo sua biblioteca…")}</h1></div></main>}
function LibraryGate(){const {t}=useUiLocale();return <main className="nova-library-page library-immersive"><section className="library-gate"><span>✦</span><h1>{t("Sua biblioteca mora na sua conta.")}</h1><p>{t("Entre para sincronizar leituras, estantes e progresso entre dispositivos.")}</p><Link prefetch={false} className="primary-button" href="/explore?auth=login&return=%2Flibrary">{t("Entrar")}</Link></section></main>}

function LibrarySession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const { t,locale,translateKnownMessage } = useUiLocale()
  const {id:viewerId,isCurrent,authorize}=viewer
  const request=useRef<AbortController|null>(null),mutating=useRef(false)
  const [entries,setEntries] = useState<LibraryEntry[]>([])
  const [bookmarks,setBookmarks] = useState<HistoryEntry[]>([])
  const [history,setHistory] = useState<HistoryEntry[]>([])
  const [shelves,setShelves] = useState<Shelf[]>([])
  const [tab,setTab] = useState<'ALL'|LibraryState|'HISTORY'|'SAVED'>('ALL')
  const [loading,setLoading] = useState(true)
  const [message,setMessage] = useState('')
  const [catalogOpen,setCatalogOpen] = useState(false)

  const load = useCallback(async () => {
    if(!isCurrent())return
    request.current?.abort();const controller=new AbortController();request.current=controller
    const valid=()=>isCurrent()&&!controller.signal.aborted
    setLoading(true)
    const token=await authorize();if(!token){if(valid()){setEntries([]);setBookmarks([]);setHistory([]);setShelves([]);setMessage('Não foi possível confirmar sua sessão.');setLoading(false)}return}
    const { data,error } = await supabase.rpc('my_library').setHeader('Authorization','Bearer '+token).abortSignal(controller.signal)
    if(!valid())return
    if (error) { setEntries([]);setBookmarks([]);setHistory([]);setShelves([]);setMessage('Não foi possível abrir sua biblioteca.');setLoading(false);return }
    const payload = (data || {}) as { entries?:LibraryEntry[]; bookmarks?:HistoryEntry[]; history?:HistoryEntry[]; shelves?:Shelf[] }
    setEntries(payload.entries || [])
    setBookmarks(payload.bookmarks || [])
    setHistory(payload.history || [])
    setShelves(payload.shelves || [])
    setLoading(false)
  },[supabase,isCurrent,authorize])
  useEffect(() => { void load();return()=>request.current?.abort() },[load])
  useEffect(()=>{const sync=()=>{try{setCatalogOpen(localStorage.getItem('archiveNovaShelfView:v1')==='list')}catch{}};sync();window.addEventListener('archive-nova:shelf-view',sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener('archive-nova:shelf-view',sync);window.removeEventListener('storage',sync)}},[])

  async function mutate(method:'set_library_state'|'remove_from_library',args:{target_work:string;next_state?:LibraryState}){
    if(mutating.current||!isCurrent())return
    mutating.current=true
    try{
      const token=await authorize();if(!token)return
      const {error}=await supabase.rpc(method,args).setHeader('Authorization','Bearer '+token)
      if(!isCurrent())return
      if(error){setMessage('Não foi possível atualizar a biblioteca.');return}
      await load()
    }finally{mutating.current=false}
  }
  function setState(workId:string,state:LibraryState){return mutate('set_library_state',{target_work:workId,next_state:state})}
  function remove(workId:string){return mutate('remove_from_library',{target_work:workId})}
  async function removeBookmark(workId:string){
    if(mutating.current||!isCurrent())return
    mutating.current=true
    try{
      const token=await authorize();if(!token||!isCurrent())return
      const {error}=await supabase.from('bookmarks').delete().eq('user_id',viewerId).eq('work_id',workId).setHeader('Authorization','Bearer '+token)
      if(!isCurrent())return
      if(error){setMessage('Não foi possível remover a obra dos salvos.');return}
      await load()
    }finally{mutating.current=false}
  }
  if (loading) return <LibraryLoading/>

  // Saved bookmarks and explicit reading states are distinct. An overlap is
  // shown only once on the main shelf, retaining the explicit reading state.
  const entriesById=new Map(entries.map(item=>[item.id,item]))
  const savedIds=new Set(bookmarks.map(item=>item.id))
  const saved=bookmarks.map(item=>entriesById.get(item.id)??item)
  const all=[...entries,...saved.filter(item=>!entriesById.has(item.id))]
  const visible = tab === 'HISTORY' ? history : tab === 'SAVED' ? saved : tab === 'ALL' ? all : entries.filter(item => item.library_state === tab)
  const authorIndex=new Map<string,{username:string;name:string;count:number}>()
  for(const item of entries){if(item.library_state!=='FAVORITE'||!item.author_username)continue;const existing=authorIndex.get(item.author_username);if(existing)existing.count++;else authorIndex.set(item.author_username,{username:item.author_username,name:item.author_display_name||item.author_username,count:1})}
  const favoriteAuthors=Array.from(authorIndex.values())

  return (
      <main className="nova-library-page library-immersive">
        <header className="library-hero"><div className="library-room-decoration" aria-hidden="true"><span>✦</span><i/><i/><i/><i/><i/><i/><span>✦</span></div>
          <div><p className="eyebrow">{t("BIBLIOTECA PESSOAL · ARCHIVE NOVA")}</p><h1>{t("Suas histórias, do seu jeito.")}</h1><p>{t("Continue de onde parou, organize por estado e monte estantes públicas, privadas ou não listadas.")}</p></div>
          <Link prefetch={false} className="primary-button" href="/dashboard/library">{t("Gerenciar estantes e séries")}</Link>
        </header>

        <section className="library-summary">
          <article><strong>{all.length}</strong><span>{t("na biblioteca")}</span></article>
          <article><strong>{entries.filter(x=>x.library_state==='READING').length}</strong><span>{t("lendo agora")}</span></article>
          <article><strong>{entries.filter(x=>x.library_state==='COMPLETED').length}</strong><span>{t("concluídas")}</span></article>
          <article><strong>{shelves.length}</strong><span>{t("estantes")}</span></article>
        </section>

        <nav className="library-tabs" aria-label={t("Filtrar biblioteca")}>
          <button aria-pressed={tab==='ALL'} className={tab==='ALL'?'active':''} onClick={()=>setTab('ALL')}>{t("Todas")}</button>
          {(Object.keys(LABELS) as LibraryState[]).map(state=><button key={state} aria-pressed={tab===state} className={tab===state?'active':''} onClick={()=>setTab(state)}>{t(LABELS[state])}</button>)}
          <button aria-pressed={tab==='SAVED'} className={tab==='SAVED'?'active':''} onClick={()=>setTab('SAVED')}>{t("Salvas")}</button>
          <button aria-pressed={tab==='HISTORY'} className={tab==='HISTORY'?'active':''} onClick={()=>setTab('HISTORY')}>{t("Histórico")}</button>
        </nav>

        {visible.length?<NovaBookShelf mascotVisitor works={visible} localized title={tab==='HISTORY'?t("Histórico de leitura"):tab==='ALL'?t("Sua estante"):tab==='SAVED'?t("Obras salvas"):t(LABELS[tab])} continueReading orderKey={tab==='ALL'?'library:'+viewerId:undefined}/>:null}
        {visible.length?<details className="library-catalog-drawer" open={catalogOpen} onToggle={event=>setCatalogOpen(event.currentTarget.open)}><summary><span><b>{t("Fichas e progresso")}</b><small>{visible.length} {visible.length===1?t("obra"):t('obras')} · {t("Gerenciar leitura e organização")}</small></span><span aria-hidden="true">⌄</span></summary><section className="library-grid">
          {visible.map(item => {
            const state = entriesById.get(item.id)?.library_state ?? null
            const isSaved=savedIds.has(item.id)
            const progress = Number(item.progress || 0)
            const workHref = '/works/' + item.id + (item.last_chapter_id ? '?chapter=' + encodeURIComponent(item.last_chapter_id) : '')
            return <article className="library-work-card" key={tab + '-' + item.id}>
              <div className="library-card-top">
                <span className="rating-badge">{item.rating==='GENERAL'?'G':item.rating==='TEEN'?'T':item.rating==='MATURE'?'M':item.rating==='EXPLICIT'?'E':'?'}</span>
                <small>{item.fandoms?.[0] || t("História")}</small>
              </div>
              <h2><Link prefetch={false} className="nova-list-work-heading" href={'/works/' + item.id}><WorkCoverThumb key={item.id} id={item.id}/><span>{item.title}</span></Link></h2>
              <p>{t("por")}{' '}<Link prefetch={false} href={'/users/' + encodeURIComponent(item.author_username)}>@{item.author_username}</Link></p>
              <div className="library-progress" role="progressbar" aria-label={t("Progresso do capítulo")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(progress,100))}><span style={{width: Math.max(2,Math.min(progress,100)) + '%'}} /><b>{Math.round(progress)}% {t("do capítulo")}</b></div>
              <div className="library-card-meta"><span>{item.chapter_count} {t("cap.")}</span><span>{item.word_count.toLocaleString(locale)} {t('palavras')}</span></div>
              <footer>
                <Link prefetch={false} className="primary-button" href={workHref}>{progress>0?t("Continuar"):t("Ler")}</Link>
                {(state||isSaved) ? <select aria-label={t("Estado na biblioteca")} value={state??''} onChange={e=>void setState(item.id,e.target.value as LibraryState)}>
                  {!state?<option value="" disabled>{t("Definir estado")}</option>:null}
                  {(Object.keys(LABELS) as LibraryState[]).map(value=><option key={value} value={value}>{t(LABELS[value])}</option>)}
                </select> : null}
                {state ? <button className="ghost-button" onClick={()=>void remove(item.id)}>{isSaved?t("Retirar da lista"):t("Remover")}</button> : null}
                {isSaved ? <button className="ghost-button" onClick={()=>void removeBookmark(item.id)}>{t("Remover dos salvos")}</button> : null}
              </footer>
            </article>
          })}
        </section></details> : <section className="library-empty"><span>☾</span><h2>{t("Nada aqui ainda.")}</h2><p>{t("Explore o arquivo e adicione histórias à sua biblioteca.")}</p><Link prefetch={false} className="primary-button" href="/explore">{t("Explorar histórias")}</Link></section>}

        {favoriteAuthors.length?<section className="library-author-index"><header><p className="eyebrow">{t("ÍNDICE DE AUTORES")}</p><h2>{t("Autores das suas favoritas")}</h2><p>{t("Autores das obras que você marcou como favoritas.")}</p></header><div>{favoriteAuthors.map(author=><Link prefetch={false} href={'/users/'+encodeURIComponent(author.username)} key={author.username}><span aria-hidden="true">✦</span><strong>{author.name}</strong><small>{author.count} {author.count===1?t("obra favorita"):t("obras favoritas")}</small></Link>)}</div></section>:null}
        {shelves.length ? <section className="library-shelves"><header><div><p className="eyebrow">{t("Estantes")}</p><h2>{t("Coleções com personalidade")}</h2></div><Link prefetch={false} href="/dashboard/library">{t("Gerenciar")}</Link></header><div>{shelves.map(shelf=><Link prefetch={false} key={shelf.id} href={'/shelves/' + shelf.id}><strong>{shelf.name}</strong><span>{shelf.count} {t('obras')} · {shelf.visibility==='PRIVATE'?t("privada"):shelf.visibility==='UNLISTED'?t("não listada"):t("pública")}</span></Link>)}</div></section> : null}
        {message ? <div className="reader-page-toast" role="status">{translateKnownMessage(message)}</div> : null}
      </main>
  )
}
