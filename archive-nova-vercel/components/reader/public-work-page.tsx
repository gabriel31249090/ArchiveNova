'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { contentLanguage } from '@/lib/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'
import {useModalFocus} from '@/lib/use-modal-focus'

import Link from 'next/link'
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaContextVisitor } from '@/components/shared/nova-context-visitor'
import { useReaderVisitor } from '@/components/reader/nova-reader-visitor'
import {ReaderPaperStudio,readerPaperStyle,readerPaperData} from '@/components/reader/reader-paper-studio'
import {readReaderPaper,writeReaderPaper,normalizeReaderPaper,type ReaderPaperPreferences} from '@/lib/reader-paper-preferences'
import {ReaderRelatedWorks} from '@/components/reader/reader-related-works'
import {DISCOVERY_SHELVES_ENABLED} from '@/components/shared/nova-work-view-picker'
import { sanitizeStoryHtml } from '@/lib/writer-draft'
import { offlineStorage, makePublicOfflineCopy, readOfflineCopy, removeOfflineCopy, saveOfflineCopy as storeOfflineCopy, canUseOfflineFallback } from '@/lib/offline-work'
import type { Chapter, CommentItem, WorkCardData, WorkDetail } from '@/lib/types'

function normalizeWork(row: Record<string, unknown>): WorkCardData {
  return {
    id: String(row.id || ''), creator_id: String(row.creator_id || ''), title: String(row.title || ''), summary: String(row.summary || ''), rating: String(row.rating || 'NOT_RATED') as WorkCardData['rating'], status: String(row.status || 'ONGOING') as WorkCardData['status'], visibility: String(row.visibility || 'PUBLIC') as WorkCardData['visibility'], language: String(row.language || 'pt-BR'), expected_chapters: row.expected_chapters == null ? null : Number(row.expected_chapters), word_count: Number(row.word_count || 0), chapter_count: Number(row.chapter_count || 0), kudos_count: Number(row.kudos_count || 0), bookmarks_count: Number(row.bookmarks_count || 0), comments_count: Number(row.comments_count || 0), hits_count: Number(row.hits_count || 0), allow_comments: Boolean(row.allow_comments), published_at: row.published_at ? String(row.published_at) : null, updated_at: String(row.updated_at || ''), created_at: String(row.created_at || ''), author_username: String(row.author_username || ''), author_display_name: String(row.author_display_name || row.author_username || ''), fandoms: Array.isArray(row.fandoms) ? row.fandoms.map(String) : [], tags: Array.isArray(row.tags) ? row.tags.map(String) : [], kudosed: Boolean(row.kudosed), bookmarked: Boolean(row.bookmarked), subscribed: Boolean(row.subscribed), allow_contributions: Boolean(row.allow_contributions), series: Array.isArray(row.series) ? row.series.map((item) => { const value = item as Record<string, unknown>; return { id: String(value.id || ''), title: String(value.title || ''), position: Number(value.position || 0) } }) : [],
  }
}

function normalizeChapter(row: Record<string, unknown>): Chapter {
  return { id: String(row.id || ''), work_id: String(row.work_id || ''), chapter_number: Number(row.chapter_number || 0), title: row.title == null ? null : String(row.title), content: String(row.content || ''), notes_before: row.notes_before == null ? null : String(row.notes_before), notes_after: row.notes_after == null ? null : String(row.notes_after), word_count: Number(row.word_count || 0), status: String(row.status || 'PUBLISHED') as Chapter['status'], published_at: row.published_at == null ? null : String(row.published_at), created_at: String(row.created_at || ''), updated_at: String(row.updated_at || '') }
}

// Interface-only guidance. Preserve existing reasons and RPC contract.
const REPORT_GUIDANCE: Record<string, readonly [string,string]> = {
  HARASSMENT: ['Identify the behavior and where it occurred; avoid repeating abusive language.','Identifique a conduta e onde ocorreu; evite repetir linguagem abusiva.'],
  HATE: ['Briefly identify the concern and relevant context without reproducing harmful language.','Identifique brevemente o problema e o contexto relevante sem reproduzir linguagem nociva.'],
  SPAM: ['Identify the unwanted or repetitive activity and its location.','Identifique a atividade repetitiva ou indesejada e onde ocorreu.'],
  PLAGIARISM: ['Identify the original work and describe the suspected copying. Do not reproduce full texts.','Identifique a obra original e descreva a possível cópia. Não reproduza textos integrais.'],
  ILLEGAL: ['Describe the concern and where it appears. Do not send copies or downloads of harmful material.','Descreva o problema e onde aparece. Não envie cópias ou downloads de material prejudicial.'],
  OTHER: ['Describe the concern in your own words and include only essential context.','Descreva o problema com suas palavras e inclua apenas o contexto essencial.'],
}

function ratingLabel(rating: WorkCardData['rating']) { return ({ GENERAL: 'Livre', TEEN: 'Teen', MATURE: 'Mature', EXPLICIT: 'Explicit', NOT_RATED: 'Não classificada' } as const)[rating] }
function fmt(value: number, locale: 'en'|'pt-BR') { return new Intl.NumberFormat(locale, { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value || 0) }
type ReaderTheme = 'DARK' | 'LIGHT' | 'SEPIA'
type ReaderFont = 'SERIF' | 'SANS' | 'MONO'
const readLocalBasePrefs=(key:string):Record<string,unknown>=>{
  try{const raw=JSON.parse(offlineStorage()?.getItem(key)||'{}');return raw&&typeof raw==='object'?raw:{}}catch{return {}}
}
const bounded=(value:unknown,fallback:number,min:number,max:number)=>{const n=typeof value==='number'?value:typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):NaN;return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback}
function normalizeBasePrefs(value:Record<string,unknown>){
  return {
    theme:(['DARK','LIGHT','SEPIA'].includes(String(value.theme))?value.theme:'DARK') as ReaderTheme,
    font:(['SERIF','SANS','MONO'].includes(String(value.font))?value.font:'SERIF') as ReaderFont,
    font_size:bounded(value.font_size,19,14,32),
    line_height:bounded(value.line_height,1.8,1.3,2.4),
    width:bounded(value.width,760,560,1050),
    focus:value.focus===true,
  }
}
type LibraryState = 'TO_READ' | 'READING' | 'COMPLETED' | 'FAVORITE'

const COVER_ENABLED=process.env.NEXT_PUBLIC_NOVA_WORK_COVERS==='true'
function PublicWorkCover({id,title}:{id:string;title:string}){
  const { t, translateKnownMessage, locale } = useUiLocale()

  const [faces,setFaces]=useState<string[]>([])
  const [face,setFace]=useState<'front'|'back'>('front')
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let active=true
    const client=createClient()
    void client.from('work_cover_assets').select('face').eq('work_id',id).in('face',['front','back']).then(({data,error})=>{
      if(active&&!error)setFaces((data||[]).map(row=>row.face))
    })
    return()=>{active=false}
  },[id])
  if(!faces.includes('front'))return null
  return <figure className="nova-public-cover">
    {!failed?<img key={face} src={'/api/work-covers/'+encodeURIComponent(id)+'/'+face+'?variant=display'} alt={(face==='front'?'Capa de ':'Contracapa de ')+title} width={1600} height={2400} decoding="async" onError={()=>setFailed(true)}/>:<div className="nova-public-cover-fallback"><strong>{title}</strong><span>{t("Arte indisponível.")}</span></div>}
    {faces.includes('back')?<div className="nova-public-cover-faces" aria-label={t("Faces da obra")}><button type="button" aria-pressed={face==='front'} onClick={()=>{setFailed(false);setFace('front')}}>{t("Capa")}</button><button type="button" aria-pressed={face==='back'} onClick={()=>{setFailed(false);setFace('back')}}>{t("Contracapa")}</button></div>:null}
  </figure>
}

export function PublicWorkPage({ workId }: { workId: string }) {
  const { t, translateKnownMessage, locale } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [viewer,setViewer]=useState<{user:User|null;epoch:number}|null>(null)
  const generation=useRef(0),active=useRef<{user:User|null;epoch:number}|null>(null)
  const route=useRef(workId);route.current=workId
  useEffect(()=>{
    if(!supabase)return
    let live=true,authEpoch=0
    const receive=(user:User|null)=>{
      if(!live||(active.current&&active.current.user?.id===user?.id))return
      const next={user,epoch:++generation.current}
      active.current=next;setViewer(next)
    }
    const first=++authEpoch
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++authEpoch
      receive(session?.user||null)
    })
    void getVerifiedBrowserUser(supabase).then(({data})=>{if(first===authEpoch)receive(data.user||null)}).catch(()=>{if(first===authEpoch)receive(null)})
    return()=>{live=false;++authEpoch;active.current=null;subscription.unsubscribe()}
  },[supabase])
  const epoch=viewer?.epoch
  const isCurrent=useCallback(()=>epoch!==undefined&&active.current?.epoch===epoch&&route.current===workId,[epoch,workId])
  const viewerCurrent=useCallback(()=>epoch!==undefined&&generation.current===epoch,[epoch])
  if(!supabase)return <><NovaHeader/><main className="public-reader-page"><div className="profile-not-found"><h1>Supabase não configurado.</h1></div></main></>
  if(!viewer||!isCurrent())return <><NovaHeader/><main className="public-reader-page"><div className="studio-loading"><span/><h1>{t("Abrindo história…")}</h1></div></main></>
  return <PublicWorkSession key={workId+':'+epoch} workId={workId} supabase={supabase} verifiedUser={viewer.user} isCurrent={isCurrent} viewerCurrent={viewerCurrent}/>
}

function PublicWorkSession({workId,supabase,verifiedUser,isCurrent,viewerCurrent}:{workId:string;supabase:ReturnType<typeof createClient>;verifiedUser:User|null;isCurrent:()=>boolean;viewerCurrent:()=>boolean}){
  const { t, translateKnownMessage, locale } = useUiLocale()

  const [user,setUser]=useState<User|null>(verifiedUser)
  const prefsKey='archive-nova:reader:prefs:v1:'+(verifiedUser?.id||'guest')
  const paperKey='archive-nova:reader:paper:v1:'+(verifiedUser?.id||'guest')
  const initialPrefs=useMemo(()=>normalizeBasePrefs(readLocalBasePrefs(prefsKey)),[prefsKey])
  const [paper,setPaper]=useState<ReaderPaperPreferences>(()=>readReaderPaper(offlineStorage(),paperKey))
  const [paperStored,setPaperStored]=useState(true)
  function updatePaper(value:ReaderPaperPreferences){
    if(!isCurrent())return
    const next=normalizeReaderPaper(value);setPaper(next);setPaperStored(writeReaderPaper(offlineStorage(),paperKey,next))
  }
  const commentRequest=useRef<AbortController|null>(null)
  const workRequest=useRef<AbortController|null>(null)
  const chapterRef=useRef<string|null>(null)
  const notifyTimer=useRef<number|undefined>(undefined)
  useEffect(()=>()=>{workRequest.current?.abort();commentRequest.current?.abort();window.clearTimeout(notifyTimer.current)},[])
  async function verifyAction(){
    if(!user||!isCurrent())return false
    try{const {data}=await getVerifiedBrowserUser(supabase);return isCurrent()&&data.user?.id===user.id}catch{return false}
  }
  const readerVisitor=useReaderVisitor(user?.id||null)
  const [detail, setDetail] = useState<WorkDetail | null>(null)
  const [chapterId, setChapterId] = useState('')
  const [comments, setComments] = useState<CommentItem[]>([])
  const [fontSize, setFontSize] = useState(initialPrefs.font_size)
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(initialPrefs.theme)
  const [readerFont, setReaderFont] = useState<ReaderFont>(initialPrefs.font)
  const [lineHeight, setLineHeight] = useState(initialPrefs.line_height)
  const [readerWidth, setReaderWidth] = useState(initialPrefs.width)
  const [focusMode, setFocusMode] = useState(initialPrefs.focus)
  const [readerPanelOpen, setReaderPanelOpen] = useState(false)
  const [libraryState, setLibraryStateValue] = useState<LibraryState | ''>('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null)
  const [reportTarget, setReportTarget] = useState<{ type: 'work' | 'comment'; id: string; label: string } | null>(null)
  const [reportReason, setReportReason] = useState('HARASSMENT')
  const [reportDetails, setReportDetails] = useState('')
  const [reportErrorMessage, setReportErrorMessage] = useState('')
  const [supportEnabled, setSupportEnabled] = useState(false)
  const [offlineSaved, setOfflineSaved] = useState(false)
  const [offlineCandidate, setOfflineCandidate] = useState<WorkDetail | null>(null)
  const [offlineReading, setOfflineReading] = useState(false)
  const pendingScroll = useRef<{chapterId:string;top:number}|null>(null)
  const progressWrites = useRef<Promise<void>>(Promise.resolve())
  const kudosPending=useRef(false)
  const queueProgressWrite = useCallback((accountId:string,method:'record_history'|'save_reading_progress',args:{target_work:string;target_chapter:string;progress?:number;scroll_y?:number}) => {
    if (!supabase) return
    // Supabase builders are lazy: awaiting them actually sends the request.
    // Serialize the outgoing writes so an older chapter cannot overwrite a newer selection.
    progressWrites.current = progressWrites.current.catch(() => undefined).then(async () => {
      const session = (await supabase.auth.getSession()).data.session
      if (!viewerCurrent() || session?.user.id !== accountId) return
      await supabase.rpc(method,args)
    }).catch(() => undefined)
  }, [supabase,viewerCurrent])

  const currentChapter = detail?.chapters.find((chapter) => chapter.id === chapterId) || detail?.chapters[0] || null
  const safeChapterHtml=useMemo(()=>sanitizeStoryHtml(currentChapter?.content||''),[currentChapter?.content])
  chapterRef.current=currentChapter?.id||null
  const isOwner = Boolean(user && detail?.work.creator_id === user.id)

  const loadWork = useCallback(async () => {
    if (!supabase) { setLoading(false); setError('Supabase não configurado.'); return }
    setLoading(true)
    pendingScroll.current = null
    workRequest.current?.abort();const controller=new AbortController();workRequest.current=controller
    const valid=()=>isCurrent()&&!controller.signal.aborted
    const currentUser = verifiedUser
    if(currentUser){
      // Confirm the session announced by auth before loading any private work.
      const checked=await getVerifiedBrowserUser(supabase).catch(()=>null)
      if(!valid())return
      if(checked?.data.user?.id!==currentUser.id){setDetail(null);setError("Não foi possível confirmar sua sessão. Reabra a obra para tentar novamente.");setLoading(false);return}
    }
    setOfflineCandidate(null)
    setOfflineReading(false)
    setOfflineSaved(false)
    const { data, error: detailError, status } = await supabase.rpc('get_work_detail', { target_work: workId }).abortSignal(controller.signal)
    if(!valid())return
    if (detailError || !data || (data as {work?:{id?:string}}).work?.id!==workId) {
      reportClientIssue('reader-load')
      const snapshot = canUseOfflineFallback(status, Boolean(data)) ? readOfflineCopy(offlineStorage(), workId) : null
      if (snapshot) {
        setUser(null)
        setDetail(snapshot)
        setComments([])
        setOfflineReading(true)
        setOfflineSaved(true)
        const requested = new URLSearchParams(window.location.search).get('chapter')
        setChapterId(requested && snapshot.chapters.some(ch => ch.id === requested) ? requested : snapshot.chapters[0]?.id || '')
        setError('')
        setLoading(false)
        return
      }
      if (!canUseOfflineFallback(status, Boolean(data))) removeOfflineCopy(offlineStorage(), workId)
      setDetail(null)
      setComments([])
      setError('Esta obra não existe, não está disponível ou não possui uma cópia pública offline válida.')
      setLoading(false)
      return
    }
    const raw = data as { work: Record<string, unknown>; chapters: Record<string, unknown>[] }
    const next: WorkDetail = { work: normalizeWork(raw.work), chapters: (raw.chapters || []).map(normalizeChapter) }
    if(!currentUser&&(!['PUBLIC','UNLISTED'].includes(next.work.visibility)||next.work.status==='DRAFT')){removeOfflineCopy(offlineStorage(),workId);setDetail(null);setError('Esta obra não está disponível para este visitante.');setLoading(false);return}
    if(!currentUser)next.work={...next.work,kudosed:false,bookmarked:false,subscribed:false}
    if(currentUser?.id!==next.work.creator_id)next.chapters=next.chapters.filter(ch=>ch.status==='PUBLISHED')
    setDetail(next)
    setError('')
    const candidate = makePublicOfflineCopy(workId, raw, next)
    if (candidate) candidate.chapters = candidate.chapters.map(ch => ({ ...ch, content: sanitizeStoryHtml(ch.content) }))
    setOfflineCandidate(candidate)
    // Keep explicitly saved copies current; do not auto-save first visits.
    const previous = readOfflineCopy(offlineStorage(), workId)
    if (candidate && previous) setOfflineSaved(storeOfflineCopy(offlineStorage(), workId, candidate))
    else if (!candidate) removeOfflineCopy(offlineStorage(), workId)
    const [supportResponse, prefResponse, progressResponse, libraryResponse] = await Promise.all([
      supabase.from('creator_support_profiles').select('enabled').eq('user_id', next.work.creator_id).eq('enabled', true).abortSignal(controller.signal).maybeSingle(),
      currentUser ? supabase.rpc('get_reader_preferences').abortSignal(controller.signal) : Promise.resolve({ data: null }),
      currentUser ? supabase.rpc('get_reading_progress', { target_work: next.work.id }).abortSignal(controller.signal) : Promise.resolve({ data: null }),
      currentUser ? supabase.from('library_entries').select('state').eq('user_id', currentUser.id).eq('work_id', next.work.id).abortSignal(controller.signal).maybeSingle() : Promise.resolve({ data: null }),
    ])
    if(!valid())return
    setSupportEnabled(Boolean(supportResponse.data?.enabled))
    const localPrefs=readLocalBasePrefs(prefsKey)
    const remote=Object.fromEntries(Object.entries((prefResponse.data||{}) as Record<string,unknown>).filter(([,value])=>value!==null&&value!==undefined))
    const prefs=normalizeBasePrefs({...localPrefs,...remote})
    setReaderTheme(prefs.theme)
    setReaderFont(prefs.font)
    setFontSize(prefs.font_size)
    setLineHeight(prefs.line_height)
    setReaderWidth(prefs.width)
    setFocusMode(prefs.focus)
    if (libraryResponse.data?.state) setLibraryStateValue(String(libraryResponse.data.state) as LibraryState)
    const progress = (progressResponse.data || {}) as { chapter_id?: string; scroll_offset?: number }
    const requested = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('chapter') : null
    const initialChapter = requested && next.chapters.some(ch => ch.id === requested)
      ? requested
      : progress.chapter_id && next.chapters.some(ch => ch.id === progress.chapter_id)
        ? progress.chapter_id
        : next.chapters[0]?.id || ''
    setChapterId(initialChapter)
    if (progress.chapter_id === initialChapter && Number.isFinite(Number(progress.scroll_offset)) && Number(progress.scroll_offset)>0) {
      pendingScroll.current = {chapterId:initialChapter,top:Number(progress.scroll_offset)}
    }
    setLoading(false)
  }, [supabase, workId,verifiedUser,isCurrent,prefsKey])

  const loadComments = useCallback(async () => {
    if (!isCurrent() || !supabase || !currentChapter || offlineReading) { setComments([]); return }
    commentRequest.current?.abort();const controller=new AbortController();commentRequest.current=controller
    const target=currentChapter.id
    const { data, error: commentsError } = await supabase.from('comments').select('id,chapter_id,user_id,parent_id,body,status,created_at,updated_at,profile:profiles!comments_user_id_fkey(username,display_name)').eq('chapter_id', currentChapter.id).eq('status', 'VISIBLE').order('created_at', { ascending: true }).abortSignal(controller.signal)
    if(!isCurrent()||controller.signal.aborted||chapterRef.current!==target)return
    if (commentsError) { reportClientIssue('reader-comments'); return }
    setComments(((data || []) as unknown as CommentItem[]).filter(item=>item.chapter_id===target).map((item) => ({ ...item, profile: Array.isArray(item.profile) ? item.profile[0] : item.profile })))
  }, [supabase, currentChapter, offlineReading,isCurrent])

  useEffect(() => { void loadWork() }, [loadWork])
  useEffect(() => { setComments([]);if (currentChapter) void loadComments();return()=>commentRequest.current?.abort() }, [currentChapter, loadComments])
  useEffect(() => {
    if (!isCurrent() || loading || !detail || !currentChapter || offlineReading || currentChapter.status !== 'PUBLISHED') return
    // The chapter route records both work and chapter metrics atomically.
    void fetch(`/api/works/${detail.work.id}/chapters/${currentChapter.id}/hit`, { method: 'POST' }).catch(() => undefined)
    if (user) queueProgressWrite(user.id,'record_history',{target_work:detail.work.id,target_chapter:currentChapter.id})
  }, [loading, detail?.work.id, currentChapter?.id, currentChapter?.status, user?.id, queueProgressWrite, offlineReading])

  useEffect(() => {
    if (loading || !currentChapter || pendingScroll.current?.chapterId !== currentChapter.id) return
    const position = pendingScroll.current
    const frame = window.requestAnimationFrame(() => {
      if (pendingScroll.current !== position) return
      pendingScroll.current = null
      window.scrollTo({top:position.top,behavior:'instant'})
    })
    return () => window.cancelAnimationFrame(frame)
  }, [loading,currentChapter?.id])

  useEffect(() => {
    if (loading || offlineReading || !detail || !currentChapter || !user || currentChapter.status !== 'PUBLISHED') return
    const article = document.querySelector('.public-chapter-paper') as HTMLElement|null
    if (!article) return
    const accountId=user.id, target_work=detail.work.id, target_chapter=currentChapter.id
    let timer: number | undefined
    let pending: {target_work:string;target_chapter:string;progress:number;scroll_y:number}|null=null
    const flush = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer=undefined
      if (!pending) return
      const snapshot=pending;pending=null
      queueProgressWrite(accountId,'save_reading_progress',snapshot)
    }
    const onScroll = () => {
      // Capture the position while this exact chapter is still mounted.
      // Never measure the new chapter from the cleanup of the old chapter.
      if (!article.isConnected || article.dataset.readerChapter !== target_chapter) return
      const rect=article.getBoundingClientRect()
      const articleTop=window.scrollY+rect.top
      const travelled=Math.max(0,window.scrollY+window.innerHeight*0.45-articleTop)
      pending={target_work,target_chapter,progress:Math.max(0,Math.min(100,travelled/Math.max(article.offsetHeight,1)*100)),scroll_y:Math.max(0,Math.round(window.scrollY))}
      if (timer !== undefined) window.clearTimeout(timer)
      timer=window.setTimeout(flush,900)
    }
    window.addEventListener('scroll',onScroll,{passive:true})
    return () => {
      window.removeEventListener('scroll',onScroll)
      flush()
    }
  }, [loading, detail?.work.id, currentChapter?.id, currentChapter?.status, user?.id, queueProgressWrite, offlineReading])

  function selectChapter(id:string) {
    if (id===currentChapter?.id) return
    pendingScroll.current={chapterId:id,top:340}
    setReplyTo(null)
    setChapterId(id)
  }

  function notify(value: string) {
    if(!isCurrent())return
    setMessage(value)
    window.clearTimeout(notifyTimer.current)
    notifyTimer.current=window.setTimeout(() => setMessage((current) => current === value ? '' : current), 2800)
  }

  function requireLogin() {
    if(!isCurrent())return false
    if (user) return true
    window.location.href = `/explore?auth=login&return=${encodeURIComponent(`/works/${workId}`)}`
    return false
  }

  async function saveOfflineCopy() {
    if (!isCurrent() || !offlineCandidate || offlineReading) return
    if (storeOfflineCopy(offlineStorage(), workId, offlineCandidate)) {
      setOfflineSaved(true)
      notify('Cópia pública salva para leitura offline por até 24 horas.')
    } else notify('Não foi possível salvar a cópia offline neste dispositivo.')
  }

  async function toggleKudos() {
    if (!detail || !supabase || busy || kudosPending.current || !requireLogin() || !user) return
    const target=detail.work.id,account=user.id
    kudosPending.current=true
    setBusy(true)
    try{
      if(!await verifyAction())return
      const {data,error:actionError}=await supabase.rpc('toggle_kudos',{target_work:target})
      const current=(await supabase.auth.getSession()).data.session
      if(!isCurrent()||current?.user.id!==account)return
      if(actionError||typeof data!=='boolean')return notify(actionError?.message==='RATE_LIMITED'?'Muitos kudos em pouco tempo. Tente novamente em instantes.':'Não foi possível alterar o kudos.')
      // The database returns the authoritative resulting state, including when
      // the user has changed the same kudos in another browser tab.
      setDetail(previous=>previous?.work.id===target?{...previous,work:{...previous.work,kudosed:data,kudos_count:Math.max(0,previous.work.kudos_count+(previous.work.kudosed===data?0:data?1:-1))}}:previous)
      notify(data?'Kudos enviado ♥':'Kudos removido.')
    }finally{kudosPending.current=false;setBusy(false)}
  }

  async function toggleBookmark() {
    if (!detail || !supabase || !requireLogin()) return
    setBusy(true)
    if(!await verifyAction()){setBusy(false);return}
    const { data, error: actionError } = await supabase.rpc('toggle_bookmark', { target_work: detail.work.id })
    setBusy(false)
    if(!isCurrent())return
    if (actionError||typeof data!=='boolean') return notify('Não foi possível alterar o bookmark.')
    setDetail((current) => current ? { ...current, work: { ...current.work, bookmarked: data, bookmarks_count: Math.max(0, current.work.bookmarks_count + (current.work.bookmarked===data?0:data?1:-1)) } } : current)
    notify(data ? 'Obra salva na biblioteca.' : 'Bookmark removido.')
  }

  async function toggleSubscription() {
    if (!detail || !supabase || !requireLogin()) return
    setBusy(true)
    if(!await verifyAction()){setBusy(false);return}
    const { data, error: actionError } = await supabase.rpc('toggle_work_subscription', { target_work: detail.work.id })
    setBusy(false)
    if(!isCurrent())return
    if (actionError) return notify('Não foi possível alterar a inscrição.')
    setDetail((current) => current ? { ...current, work: { ...current.work, subscribed: Boolean(data) } } : current)
    notify(data ? 'Você receberá avisos de novos capítulos.' : 'Inscrição removida.')
  }

  async function saveReaderPreferences(next?: Partial<{ theme:ReaderTheme;font:ReaderFont;font_size:number;line_height:number;width:number;focus:boolean }>) {
    const prefs = {
      theme: next?.theme ?? readerTheme,
      font: next?.font ?? readerFont,
      font_size: next?.font_size ?? fontSize,
      line_height: next?.line_height ?? lineHeight,
      width: next?.width ?? readerWidth,
      focus: next?.focus ?? focusMode,
    }
    if(!isCurrent())return
    try { window.localStorage.setItem(prefsKey, JSON.stringify(prefs)) } catch {}
    if (user && supabase && await verifyAction()) {
      await supabase.rpc('save_reader_preferences', {
        next_theme: prefs.theme,
        next_font: prefs.font,
        next_font_size: prefs.font_size,
        next_line_height: prefs.line_height,
        next_width: prefs.width,
        next_focus: prefs.focus,
      })
    }
  }

  async function setLibraryState(state: LibraryState) {
    if (!detail || !supabase || !requireLogin()) return
    if(!await verifyAction())return
    const { error: libraryError } = await supabase.rpc('set_library_state', { target_work: detail.work.id, next_state: state })
    if(!isCurrent())return
    if (libraryError) return notify('Não foi possível atualizar sua biblioteca.')
    setLibraryStateValue(state)
    notify('Biblioteca atualizada.')
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !detail || !currentChapter || !requireLogin() || !user) return
    const form = event.currentTarget
    const data = new FormData(form)
    const body = String(data.get('comment') || '').trim()
    if (!body) return
    setBusy(true)
    if(!await verifyAction()||chapterRef.current!==currentChapter.id){setBusy(false);return}
    const { error: commentError } = await supabase.from('comments').insert({ chapter_id: currentChapter.id, user_id: user.id, body, parent_id: replyTo?.id || null })
    setBusy(false)
    if(!isCurrent()||chapterRef.current!==currentChapter.id)return
    if (commentError) return notify('Não foi possível publicar o comentário.')
    form.reset()
    setReplyTo(null)
    await loadComments()
    if(!isCurrent()||chapterRef.current!==currentChapter.id)return
    setDetail((current) => current ? { ...current, work: { ...current.work, comments_count: current.work.comments_count + 1 } } : current)
    notify(replyTo ? 'Resposta publicada.' : 'Comentário publicado.')
  }

  function openReport(target: NonNullable<typeof reportTarget>) {
    if (!requireLogin()) return
    setReportReason('HARASSMENT')
    setReportDetails('')
    setReportErrorMessage('')
    setReportTarget(target)
  }

  function closeReport() {
    if (busy) return
    setReportTarget(null)
    setReportDetails('')
    setReportErrorMessage('')
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reportTarget || !supabase || busy || !requireLogin()) return
    setReportErrorMessage('')
    setBusy(true)
    if(!await verifyAction()){setBusy(false);return}
    const { error: reportError } = await supabase.rpc('submit_report', {
      target_work: reportTarget.type === 'work' ? reportTarget.id : null,
      target_comment: reportTarget.type === 'comment' ? reportTarget.id : null,
      report_reason: reportReason,
      report_details: reportDetails.trim() || null,
    })
    setBusy(false)
    if(!isCurrent())return
    if (reportError) {
      setReportErrorMessage(reportError.message === 'RATE_LIMITED' ? 'Limite de denúncias atingido. Tente novamente mais tarde.' : 'Não foi possível enviar a denúncia. Tente novamente.')
      return
    }
    setReportTarget(null)
    setReportDetails('')
    notify('Denúncia enviada para a moderação.')
  }

  const reportDialogRef=useModalFocus<HTMLFormElement>(Boolean(reportTarget),closeReport,busy)
  if (loading) return <><NovaHeader /><main className="public-reader-page"><div className="studio-loading"><span /><h1>{t("Abrindo história…")}</h1></div></main></>
  if (error || !detail) return <><NovaHeader /><main className="public-reader-page"><div className="profile-not-found"><span>☾</span><h1>{error || 'Obra não encontrada.'}</h1><Link className="primary-button" href="/explore">{t("Explorar outras histórias")}</Link></div></main></>

  const work = detail.work
  const topLevel = comments.filter((comment) => !comment.parent_id)
  const repliesFor = (id: string) => comments.filter((comment) => comment.parent_id === id)

  return (
    <>
      <NovaHeader />
      <main className={`public-reader-page reader-pro reader-theme-${readerTheme.toLowerCase()} reader-font-${readerFont.toLowerCase()} ${focusMode ? 'reader-focus-mode' : ''}`} style={{ '--reader-size': `${fontSize}px`, '--reader-line': String(lineHeight), '--reader-width': `${readerWidth}px` } as CSSProperties}>
        <section className="public-work-hero">
          {COVER_ENABLED&&!offlineReading?<PublicWorkCover key={work.id} id={work.id} title={work.title}/>:null}
          <div className="public-work-details"><div className="public-work-kicker"><span className="rating-badge">{work.rating === 'GENERAL' ? 'G' : work.rating === 'TEEN' ? 'T' : work.rating === 'MATURE' ? 'M' : work.rating === 'EXPLICIT' ? 'E' : '?'}</span><span>{translateKnownMessage(ratingLabel(work.rating))}</span><i>•</i><span>{work.status === 'COMPLETE' ? t('Concluída') : work.status === 'HIATUS' ? t('Em hiato') : t('Em andamento')}</span></div>
          <h1>{work.title}</h1>
          <p className="public-work-author">{t("por")}{' '}<Link href={`/users/${encodeURIComponent(work.author_username)}`}>{work.author_display_name}</Link></p>
          <p className="public-work-summary">{work.summary || t('Sem resumo.')}</p>
          <div className="public-work-taxonomy"><div>{work.fandoms.map((item) => <span className="primary" key={item}>{item}</span>)}</div><div>{work.tags.map((item) => <span key={item}>{item}</span>)}</div></div>
          <div className="public-work-stats"><span><strong>{fmt(work.word_count, locale)}</strong>{' '}{t("palavras")}</span><span><strong>{work.chapter_count}{work.expected_chapters ? `/${work.expected_chapters}` : ''}</strong>{' '}{t("capítulos")}</span><span><strong>{fmt(work.hits_count, locale)}</strong>{' '}{t("leituras")}</span><span><strong>{fmt(work.kudos_count, locale)}</strong> kudos</span><span><strong>{fmt(work.comments_count, locale)}</strong>{' '}{t("comentários")}</span></div>
          {work.series?.length ? <div className="public-work-series">{work.series.map((item) => <Link key={item.id} href={`/series/${item.id}`}><span >{t('Parte')} {item.position}</span><strong>{item.title}</strong></Link>)}</div> : null}
          <div className="public-work-actions">
            {currentChapter ? <a className="reader-primary-reading" href="#nova-reader-chapter">{locale === 'en' ? 'Read chapter' : 'Ler capítulo'}</a> : null}
            <button
              className={`reader-social-button reader-social-primary kudos ${work.kudosed ? 'active' : ''}`}
              disabled={busy}
              aria-pressed={Boolean(work.kudosed)}
              onClick={toggleKudos}
            >
              <span className="reader-social-icon"><NovaIcon name="heart" size={23} strokeWidth={2} variant={work.kudosed ? 'solid' : 'outline'} /></span>
              <span>{work.kudosed ? 'Kudos' : t('Dar kudos')}</span>
            </button>
            <button
              className={`reader-social-button reader-social-primary bookmark ${work.bookmarked ? 'active' : ''}`}
              disabled={busy}
              aria-pressed={Boolean(work.bookmarked)}
              onClick={toggleBookmark}
            >
              <span className="reader-social-icon"><NovaIcon name="bookmark" size={23} strokeWidth={2} variant={work.bookmarked ? 'solid' : 'outline'} /></span>
              <span>{work.bookmarked ? t('Salva') : 'Bookmark'}</span>
            </button>
            {!isOwner ? <button className={`reader-social-button ${work.subscribed ? 'active' : ''}`} disabled={busy} aria-pressed={Boolean(work.subscribed)} onClick={toggleSubscription}>{work.subscribed ? <><NovaIcon name="check" size={19} />{' '}{t("Acompanhando")}</> : <><NovaIcon name="plus" size={19} />{' '}{t("Acompanhar")}</>}</button> : <Link className="reader-social-button active" href={`/works/${work.id}/manage`}><NovaIcon name="settings" size={19} />{' '}{t("Gerenciar")}</Link>}
            {isOwner ? <Link className="reader-social-button" href={`/works/${work.id}/contribute`}><NovaIcon name="branch" size={19} />{' '}{t("Contribuições")}</Link> : work.allow_contributions ? <Link className="reader-social-button" href={`/works/${work.id}/contribute`}><NovaIcon name="branch" size={19} />{' '}{t("Contribuir")}</Link> : null}
            {!isOwner && supportEnabled ? <Link className="reader-social-button support" href={`/support/${encodeURIComponent(work.author_username)}`}><NovaIcon name="heart" size={19} />{' '}{t("Apoiar autor")}</Link> : null}
            {!isOwner ? <button className="reader-social-button subtle" onClick={event => {event.currentTarget.focus({preventScroll:true});openReport({ type: 'work', id: work.id, label: work.title })}}><NovaIcon name="flag" size={19} />{' '}{t("Denunciar")}</button> : null}
            {offlineCandidate ? <button className={`reader-social-button ${offlineSaved ? 'active' : ''}`} onClick={() => void saveOfflineCopy()}><NovaIcon name="cloud" size={19} /> {offlineSaved ? 'Offline ✓' : t('Salvar offline')}</button> : offlineReading ? <span className="reader-social-button" role="status"><NovaIcon name="cloud" size={19} />{' '}{t("Leitura offline")}</span> : null}
            {!isOwner ? <select className="reader-library-select" value={libraryState} onChange={(event) => { if (event.target.value) void setLibraryState(event.target.value as LibraryState) }} aria-label={t("Adicionar à biblioteca")}><option value="">{t("Biblioteca…")}</option><option value="TO_READ">{t("Quero ler")}</option><option value="READING">{t("Lendo")}</option><option value="COMPLETED">{t("Concluída")}</option><option value="FAVORITE">{t("Favorita")}</option></select> : null}
          </div></div>
        </section>

        <div className="public-reader-layout">
          <aside className="public-chapter-sidebar">
            <div className="public-chapter-sidebar-head"><span>{t("CAPÍTULOS")}</span><b>{detail.chapters.length}</b></div>
            <nav>{detail.chapters.map((chapter) => <button key={chapter.id} className={chapter.id === currentChapter?.id ? 'active' : ''} aria-current={chapter.id === currentChapter?.id ? 'step' : undefined} onClick={() => selectChapter(chapter.id)}><strong>{String(chapter.chapter_number).padStart(2, '0')}</strong><span>{chapter.title || `${t("Capítulo")} ${chapter.chapter_number}`}</span><small>{fmt(chapter.word_count, locale)} {t('palavras')}</small></button>)}</nav>
          </aside>

          <section className="public-reader-main">
            <div id="nova-reader-chapter" className="nova-reader-chapter-area">
            <div className="public-reader-controls reader-pro-controls"><div><button type="button" aria-label={t("Diminuir tamanho do texto")} onClick={() => { const next=Math.max(14,fontSize-1);setFontSize(next);void saveReaderPreferences({font_size:next}) }}>A−</button><span aria-live="polite" aria-atomic="true">{fontSize}px</span><button type="button" aria-label={t("Aumentar tamanho do texto")} onClick={() => { const next=Math.min(32,fontSize+1);setFontSize(next);void saveReaderPreferences({font_size:next}) }}>A＋</button><button type="button" aria-label={t("Preferências de leitura")} aria-expanded={readerPanelOpen} aria-controls={readerPanelOpen ? 'nova-reader-preferences' : undefined} className={readerPanelOpen ? 'active' : ''} onClick={() => setReaderPanelOpen(v=>!v)}>Aa</button></div><span>{currentChapter ? `${t("Capítulo")} ${currentChapter.chapter_number} ${t("de")} ${detail.chapters.length}` : ''}</span></div>
            {readerPanelOpen ? <div id="nova-reader-preferences" className="reader-pro-panel">
              <label>{t("Tema")}<select value={readerTheme} onChange={(event) => { const next=event.target.value as ReaderTheme;setReaderTheme(next);void saveReaderPreferences({theme:next}) }}><option value="DARK">{t("Escuro")}</option><option value="LIGHT">{t("Claro")}</option><option value="SEPIA">{t("Sépia")}</option></select></label>
              <label>{t("Fonte")}<select value={readerFont} onChange={(event) => { const next=event.target.value as ReaderFont;setReaderFont(next);void saveReaderPreferences({font:next}) }}><option value="SERIF">Serif</option><option value="SANS">Sans</option><option value="MONO">Mono</option></select></label>
              <label>{t("Espaçamento")}<input type="range" min="1.3" max="2.4" step="0.1" value={lineHeight} onChange={(event) => { const next=Number(event.target.value);setLineHeight(next);void saveReaderPreferences({line_height:next}) }} /><span>{lineHeight.toFixed(1)}</span></label>
              <label>{t("Largura")}<input type="range" min="560" max="1050" step="20" value={readerWidth} onChange={(event) => { const next=Number(event.target.value);setReaderWidth(next);void saveReaderPreferences({width:next}) }} /><span>{readerWidth}px</span></label>
              <label className="reader-focus-toggle"><input type="checkbox" checked={focusMode} onChange={(event) => { const next=event.target.checked;setFocusMode(next);void saveReaderPreferences({focus:next}) }} /><span>{t("Modo foco")}</span></label>
              <ReaderPaperStudio value={paper} theme={readerTheme} baseFont={readerFont} onChange={updatePaper} stored={paperStored}/>
              {readerVisitor.available?<label className="nova-reader-visit-toggle"><input type="checkbox" checked={readerVisitor.enabled} onChange={event=>{if(!readerVisitor.toggle(event.target.checked))notify('Não foi possível salvar a preferência neste navegador.')}}/><span>Visitas do mascote na margem<small>{t("Opcional, neste navegador. Raras e sempre pausadas no modo foco.")}</small></span></label>:null}
            </div> : null}
            {currentChapter ? <article key={currentChapter.id} data-reader-chapter={currentChapter.id} {...readerPaperData(paper,readerTheme)} style={readerPaperStyle(paper,readerTheme)} className={"public-chapter-paper"+(readerVisitor.enabled&&!offlineReading&&!focusMode?" nova-reader-visit-reserved":"")}>
              {readerVisitor.enabled&&!offlineReading?<NovaContextVisitor kind="reader" paused={focusMode||readerPanelOpen||Boolean(reportTarget)}/>:null}
              <header><p className="eyebrow">{t("Capítulo")}{' '}{String(currentChapter.chapter_number).padStart(2, '0')}</p><h2>{currentChapter.title || `${t("Capítulo")} ${currentChapter.chapter_number}`}</h2>{currentChapter.notes_before ? <div className="chapter-note before"><strong>{t("Nota do autor")}</strong><p>{currentChapter.notes_before}</p></div> : null}</header>
              <div className="reader-rich-text public-reader-rich" lang={contentLanguage(work.language)} dangerouslySetInnerHTML={{ __html: safeChapterHtml }} />
              {currentChapter.notes_after ? <div className="chapter-note after"><strong>{t("Nota final")}</strong><p>{currentChapter.notes_after}</p></div> : null}
              <footer className="public-chapter-footer"><button disabled={!detail.chapters.some((chapter) => chapter.chapter_number < currentChapter.chapter_number)} onClick={() => { const index = detail.chapters.findIndex((chapter) => chapter.id === currentChapter.id); const prev = detail.chapters[index - 1]; if (prev) selectChapter(prev.id) }}>{t("← Anterior")}</button><span>✦</span><button disabled={!detail.chapters.some((chapter) => chapter.chapter_number > currentChapter.chapter_number)} onClick={() => { const index = detail.chapters.findIndex((chapter) => chapter.id === currentChapter.id); const next = detail.chapters[index + 1]; if (next) selectChapter(next.id) }}>{t("Próximo →")}</button></footer>
            </article> : <div className="studio-empty"><p>{t("Esta obra ainda não possui capítulos disponíveis.")}</p></div>}
            </div>

            {currentChapter ? <section className="public-comments">
              <header><div><p className="eyebrow">{t("Conversa")}</p><h2>{t("Comentários")}</h2></div><span>{comments.length}</span></header>
              {work.allow_comments ? <form key={currentChapter.id} className="public-comment-form" onSubmit={submitComment}>{replyTo ? <div className="reply-context"><span>{t("Respondendo a")}{' '}<strong>@{replyTo.profile?.username}</strong></span><button type="button" onClick={() => setReplyTo(null)} aria-label={t("Cancelar resposta")}><NovaIcon name="close" size={15} /></button></div> : null}<textarea name="comment" maxLength={20000} placeholder={user ? t('Deixe um comentário sobre este capítulo…') : t('Entre para comentar…')} disabled={!user || busy} rows={4} /><div><small>{t('Seja gentil com outros leitores e autores.')}</small>{user ? <button className="primary-button" disabled={busy}>{t("Publicar comentário")}</button> : <Link className="primary-button" href={`/explore?auth=login&return=${encodeURIComponent(`/works/${work.id}`)}`}>{t("Entrar para comentar")}</Link>}</div></form> : <div className="comments-closed">{t("Os comentários estão desativados nesta obra.")}</div>}
              <div className="public-comment-list">{topLevel.map((comment) => <article className="public-comment-thread" key={comment.id}><div className="public-comment-item"><Link className="studio-avatar" href={`/users/${encodeURIComponent(comment.profile?.username || '')}`}>{(comment.profile?.display_name || comment.profile?.username || 'U').slice(0,1).toUpperCase()}</Link><div><p><Link href={`/users/${encodeURIComponent(comment.profile?.username || '')}`}><strong>{comment.profile?.display_name || comment.profile?.username || t('Usuário')}</strong></Link><small>{new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(comment.created_at))}</small></p><div className="comment-body">{comment.body}</div><footer>{user ? <button onClick={() => setReplyTo(comment)}>{t('Responder')}</button> : null}{user?.id !== comment.user_id ? <button onClick={event => {event.currentTarget.focus({preventScroll:true});openReport({ type: 'comment', id: comment.id, label: `${locale==='en'?'comment by':'comentário de'} @${comment.profile?.username || (locale==='en'?'user':'usuário')}` })}}>{t("Denunciar")}</button> : null}</footer></div></div>{repliesFor(comment.id).map((reply) => <div className="public-comment-item reply" key={reply.id}><Link className="studio-avatar" href={`/users/${encodeURIComponent(reply.profile?.username || '')}`}>{(reply.profile?.display_name || reply.profile?.username || 'U').slice(0,1).toUpperCase()}</Link><div><p><Link href={`/users/${encodeURIComponent(reply.profile?.username || '')}`}><strong>{reply.profile?.display_name || reply.profile?.username || t('Usuário')}</strong></Link><small>{new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(new Date(reply.created_at))}</small></p><div className="comment-body">{reply.body}</div><footer>{user?.id !== reply.user_id ? <button onClick={event => {event.currentTarget.focus({preventScroll:true});openReport({ type: 'comment', id: reply.id, label: `${locale==='en'?'reply by':'resposta de'} @${reply.profile?.username || (locale==='en'?'user':'usuário')}` })}}>{t("Denunciar")}</button> : null}</footer></div></div>)}</article>)}</div>
            </section> : null}
            {DISCOVERY_SHELVES_ENABLED&&!focusMode&&!offlineReading&&['PUBLIC','UNLISTED'].includes(work.visibility)&&work.status!=='DRAFT'?<ReaderRelatedWorks key={work.id} supabase={supabase} workId={work.id} creatorId={work.creator_id} authorUsername={work.author_username} authorName={work.author_display_name} viewerId={user?.id||null} isCurrent={isCurrent}/>:null}
          </section>
        </div>
      </main>

      {reportTarget ? <div className="report-backdrop nova-report-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) closeReport() }}>
        <form ref={reportDialogRef} className="report-dialog nova-report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" aria-busy={busy} tabIndex={-1} onSubmit={submitReport}>
          <header><div><p className="eyebrow">{t('Segurança da comunidade')}</p><h2 id="report-dialog-title" tabIndex={-1} data-modal-initial>{t("Denunciar")}{' '}{reportTarget.label}</h2><span className="nova-report-kind">{reportTarget.type==='work'?(locale==='en'?'Work':'Obra'):(locale==='en'?'Comment':'Comentário')}</span></div><button type="button" onClick={closeReport} disabled={busy} aria-label={t("Fechar denúncia")}><NovaIcon name="close" size={18} /></button></header>
          <p className="nova-report-intro">{locale==='en'?'Choose the reason for moderator review. A report does not automatically remove content.':'Escolha o motivo para revisão da moderação. Uma denúncia não remove conteúdo automaticamente.'}</p>
          <label>{t("Motivo")}<select aria-describedby="nova-report-guidance" value={reportReason} disabled={busy} onChange={(event) => setReportReason(event.target.value)}><option value="HARASSMENT">{t("Assédio ou ataque pessoal")}</option><option value="HATE">{t("Discurso de ódio")}</option><option value="SPAM">Spam</option><option value="PLAGIARISM">{t("Plágio")}</option><option value="ILLEGAL">{t("Conteúdo ilegal")}</option><option value="OTHER">{t("Outro")}</option></select></label>
          <div className="nova-report-guidance" id="nova-report-guidance"><NovaIcon name="flag" size={18}/><p>{(REPORT_GUIDANCE[reportReason]||REPORT_GUIDANCE.OTHER)[locale==='en'?0:1]}</p></div>
          <label>{t("Detalhes")} <span className="nova-report-optional">{locale==='en'?'Optional':'Opcional'}</span><textarea aria-describedby="nova-report-guidance nova-report-privacy" value={reportDetails} disabled={busy} onChange={(event) => setReportDetails(event.target.value)} rows={4} maxLength={5000} placeholder={t("Explique o problema para a equipe de moderação.")} /></label>
          <div className="nova-report-note"><p id="nova-report-privacy">{t("Relate apenas o necessário. Não inclua senhas ou dados pessoais desnecessários.")}</p><span aria-hidden="true">{reportDetails.length.toLocaleString(locale)} / {(5000).toLocaleString(locale)}</span></div>
          {reportErrorMessage ? <p role="alert" className="nova-report-error">{translateKnownMessage(reportErrorMessage)}</p> : null}
          <footer><button className="ghost-button" type="button" onClick={closeReport} disabled={busy}>{t("Cancelar")}</button><button className="primary-button" disabled={busy}>{busy ? t('Enviando…') : t('Enviar denúncia')}</button></footer>
        </form></div> : null}
      {message ? <div className="reader-page-toast" role="status">{translateKnownMessage(message)}</div> : null}
    </>
  )
}
