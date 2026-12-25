'use client'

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

const LABELS: Record<LibraryState,string> = {
  TO_READ:'Quero ler', READING:'Lendo', COMPLETED:'Concluídas', FAVORITE:'Favoritas',
}

export function LibraryPage() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'library')
  if(!ready)return <LibraryLoading/>
  if(!viewer||!supabase)return <LibraryGate/>
  return <LibrarySession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}

function LibraryLoading(){return <div className="nova-library-world"><NovaHeader title="Biblioteca" /><main className="nova-library-page library-immersive"><div className="studio-loading"><span /><h1>Abrindo sua biblioteca…</h1></div></main></div>}
function LibraryGate(){return <div className="nova-library-world"><NovaHeader title="Biblioteca" /><main className="nova-library-page library-immersive"><section className="library-gate"><span>✦</span><h1>Sua biblioteca mora na sua conta.</h1><p>Entre para sincronizar leituras, estantes e progresso entre dispositivos.</p><Link className="primary-button" href="/explore?auth=login&return=%2Flibrary">Entrar</Link></section></main></div>}

function LibrarySession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {id:viewerId,isCurrent,authorize}=viewer
  const request=useRef<AbortController|null>(null),mutating=useRef(false)
  const [entries,setEntries] = useState<LibraryEntry[]>([])
  const [history,setHistory] = useState<HistoryEntry[]>([])
  const [shelves,setShelves] = useState<Shelf[]>([])
  const [tab,setTab] = useState<'ALL'|LibraryState|'HISTORY'>('ALL')
  const [loading,setLoading] = useState(true)
  const [message,setMessage] = useState('')
  const [catalogOpen,setCatalogOpen] = useState(false)

  const load = useCallback(async () => {
    if(!isCurrent())return
    request.current?.abort();const controller=new AbortController();request.current=controller
    const valid=()=>isCurrent()&&!controller.signal.aborted
    setLoading(true)
    const token=await authorize();if(!token){if(valid()){setEntries([]);setHistory([]);setShelves([]);setMessage('Não foi possível confirmar sua sessão.');setLoading(false)}return}
    const { data,error } = await supabase.rpc('my_library').setHeader('Authorization','Bearer '+token).abortSignal(controller.signal)
    if(!valid())return
    if (error) { setEntries([]);setHistory([]);setShelves([]);setMessage('Não foi possível abrir sua biblioteca.');setLoading(false);return }
    const payload = (data || {}) as { entries?:LibraryEntry[]; history?:HistoryEntry[]; shelves?:Shelf[] }
    setEntries(payload.entries || [])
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
  if (loading) return <LibraryLoading/>

  const visible = tab === 'HISTORY' ? history : tab === 'ALL' ? entries : entries.filter(item => item.library_state === tab)
  const authorIndex=new Map<string,{username:string;name:string;count:number}>()
  for(const item of entries){if(item.library_state!=='FAVORITE'||!item.author_username)continue;const existing=authorIndex.get(item.author_username);if(existing)existing.count++;else authorIndex.set(item.author_username,{username:item.author_username,name:item.author_display_name||item.author_username,count:1})}
  const favoriteAuthors=Array.from(authorIndex.values())

  return (
    <div className="nova-library-world">
      <NovaHeader title="Biblioteca" />
      <main className="nova-library-page library-immersive">
        <header className="library-hero"><div className="library-room-decoration" aria-hidden="true"><span>✦</span><i/><i/><i/><i/><i/><i/><span>✦</span></div>
          <div><p className="eyebrow">BIBLIOTECA PESSOAL · ARCHIVE NOVA</p><h1>Suas histórias, do seu jeito.</h1><p>Continue de onde parou, organize por estado e monte estantes públicas, privadas ou não listadas.</p></div>
          <Link className="primary-button" href="/dashboard/library">Gerenciar estantes e séries</Link>
        </header>

        <section className="library-summary">
          <article><strong>{entries.length}</strong><span>na biblioteca</span></article>
          <article><strong>{entries.filter(x=>x.library_state==='READING').length}</strong><span>lendo agora</span></article>
          <article><strong>{entries.filter(x=>x.library_state==='COMPLETED').length}</strong><span>concluídas</span></article>
          <article><strong>{shelves.length}</strong><span>estantes</span></article>
        </section>

        <nav className="library-tabs" aria-label="Filtrar biblioteca">
          <button className={tab==='ALL'?'active':''} onClick={()=>setTab('ALL')}>Todas</button>
          {(Object.keys(LABELS) as LibraryState[]).map(state=><button key={state} className={tab===state?'active':''} onClick={()=>setTab(state)}>{LABELS[state]}</button>)}
          <button className={tab==='HISTORY'?'active':''} onClick={()=>setTab('HISTORY')}>Histórico</button>
        </nav>

        {visible.length?<NovaBookShelf mascotVisitor works={visible} title={tab==='HISTORY'?'Histórico de leitura':tab==='ALL'?'Sua estante':LABELS[tab]} continueReading orderKey={tab==='ALL'?'library:'+viewerId:undefined}/>:null}
        {favoriteAuthors.length?<section className="library-author-index"><header><p className="eyebrow">ÍNDICE DE AUTORES</p><h2>Autores das suas favoritas</h2><p>Autores das obras que você marcou como favoritas.</p></header><div>{favoriteAuthors.map(author=><Link href={'/users/'+encodeURIComponent(author.username)} key={author.username}><span aria-hidden="true">✦</span><strong>{author.name}</strong><small>{author.count} obra{author.count===1?'':'s'} favorita{author.count===1?'':'s'}</small></Link>)}</div></section>:null}
        {shelves.length ? <section className="library-shelves"><header><div><p className="eyebrow">Estantes</p><h2>Coleções com personalidade</h2></div><Link href="/dashboard/library">Gerenciar</Link></header><div>{shelves.map(shelf=><Link key={shelf.id} href={'/shelves/' + shelf.id}><strong>{shelf.name}</strong><span>{shelf.count} obras · {shelf.visibility==='PRIVATE'?'privada':shelf.visibility==='UNLISTED'?'não listada':'pública'}</span></Link>)}</div></section> : null}
        {visible.length?<details className="library-catalog-drawer" open={catalogOpen} onToggle={event=>setCatalogOpen(event.currentTarget.open)}><summary><span><b>Fichas e progresso</b><small>{visible.length} obra{visible.length===1?'':'s'} · Gerenciar leitura e organização</small></span><span aria-hidden="true">⌄</span></summary><section className="library-grid">
          {visible.map(item => {
            const state = 'library_state' in item ? item.library_state : null
            const progress = Number(item.progress || 0)
            const workHref = '/works/' + item.id + (item.last_chapter_id ? '?chapter=' + encodeURIComponent(item.last_chapter_id) : '')
            return <article className="library-work-card" key={tab + '-' + item.id}>
              <div className="library-card-top">
                <span className="rating-badge">{item.rating==='GENERAL'?'G':item.rating==='TEEN'?'T':item.rating==='MATURE'?'M':item.rating==='EXPLICIT'?'E':'?'}</span>
                <small>{item.fandoms?.[0] || 'História'}</small>
              </div>
              <h2><Link className="nova-list-work-heading" href={'/works/' + item.id}><WorkCoverThumb key={item.id} id={item.id}/><span>{item.title}</span></Link></h2>
              <p>por <Link href={'/users/' + encodeURIComponent(item.author_username)}>@{item.author_username}</Link></p>
              <div className="library-progress" role="progressbar" aria-label="Progresso do capítulo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(progress,100))}><span style={{width: Math.max(2,Math.min(progress,100)) + '%'}} /><b>{Math.round(progress)}% do capítulo</b></div>
              <div className="library-card-meta"><span>{item.chapter_count} cap.</span><span>{item.word_count.toLocaleString('pt-BR')} palavras</span></div>
              <footer>
                <Link className="primary-button" href={workHref}>{progress>0?'Continuar':'Ler'}</Link>
                {state ? <select aria-label="Estado na biblioteca" value={state} onChange={e=>void setState(item.id,e.target.value as LibraryState)}>
                  {(Object.keys(LABELS) as LibraryState[]).map(value=><option key={value} value={value}>{LABELS[value]}</option>)}
                </select> : null}
                {state ? <button className="ghost-button" onClick={()=>void remove(item.id)}>Remover</button> : null}
              </footer>
            </article>
          })}
        </section></details> : <section className="library-empty"><span>☾</span><h2>Nada aqui ainda.</h2><p>Explore o arquivo e adicione histórias à sua biblioteca.</p><Link className="primary-button" href="/explore">Explorar histórias</Link></section>}

        {message ? <div className="reader-page-toast" role="status">{message}</div> : null}
      </main>
    </div>
  )
}
