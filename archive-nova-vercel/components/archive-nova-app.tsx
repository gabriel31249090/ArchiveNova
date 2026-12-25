'use client'

import { contentLanguage } from '@/lib/ui-locale'

import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import {useNavigationDisclosure} from '@/hooks/use-navigation-disclosure'
import {useVisibleFandoms} from '@/hooks/use-visible-fandoms'

import { publicLoginError, publicLoginRetrySeconds, publicSignupError } from '@/lib/auth-public-error'
import { NovaQueueChallenge } from '@/components/shared/nova-queue-challenge'

import Link from 'next/link'
import {readThemeMode,resolvedTheme,saveThemeMode,subscribeAppearance,initializeNewAppearanceAccount} from '@/lib/nova-appearance'
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { WorkCard } from '@/components/work-card'
import { NovaIcon } from '@/components/ui/nova-icon'
import type {
  ArchiveView,
  AuthMode,
  Chapter,
  CommentItem,
  FandomStat,
  LayoutMode,
  PlatformStats,
  Profile,
  SortMode,
  WorkCardData,
  WorkDetail,
  WorkFilters,
} from '@/lib/types'
import { compactNumber, formatDate, fullNumber, ratingLabel } from '@/lib/format'
import { sanitizeStoryHtml } from '@/lib/writer-draft'
import { QUEUED_SIGNUP, LEGAL_VERSION, waitForSignupSlot, safeReturnPath, setQueueResume, hasQueueResume, readQueueResume, QueueChallengeRequired, publicQueueWaitError, type QueueWaitNotice } from '@/lib/nova-queue/client'
import {NovaQueueWaitCard} from '@/components/shared/nova-queue-wait-card'
import '@/app/nova-signup.css'

const PAGE_SIZE = 12
const EMPTY_STATS: PlatformStats = { works: 0, fandoms: 0, users: 0, words: 0 }
const EMPTY_FILTERS: WorkFilters = {
  fandom: '',
  rating: '',
  status: '',
  minWords: '',
  includeTag: '',
  excludeTag: '',
  hideExplicit: false,
}

function normalizeWork(row: Record<string, unknown>): WorkCardData {
  return {
    id: String(row.id || ''),
    creator_id: String(row.creator_id || ''),
    title: String(row.title || ''),
    summary: String(row.summary || ''),
    rating: String(row.rating || 'NOT_RATED') as WorkCardData['rating'],
    status: String(row.status || 'ONGOING') as WorkCardData['status'],
    visibility: String(row.visibility || 'PUBLIC') as WorkCardData['visibility'],
    language: String(row.language || 'pt-BR'),
    expected_chapters: row.expected_chapters == null ? null : Number(row.expected_chapters),
    word_count: Number(row.word_count || 0),
    chapter_count: Number(row.chapter_count || 0),
    kudos_count: Number(row.kudos_count || 0),
    bookmarks_count: Number(row.bookmarks_count || 0),
    comments_count: Number(row.comments_count || 0),
    hits_count: Number(row.hits_count || 0),
    allow_comments: Boolean(row.allow_comments),
    published_at: row.published_at ? String(row.published_at) : null,
    updated_at: String(row.updated_at || ''),
    created_at: String(row.created_at || ''),
    author_username: String(row.author_username || ''),
    author_display_name: String(row.author_display_name || row.author_username || ''),
    fandoms: Array.isArray(row.fandoms) ? row.fandoms.map(String) : [],
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    kudosed: Boolean(row.kudosed),
    bookmarked: Boolean(row.bookmarked),
    total_count: row.total_count == null ? undefined : Number(row.total_count),
  }
}

function normalizeChapter(row: Record<string, unknown>): Chapter {
  return {
    id: String(row.id || ''),
    work_id: String(row.work_id || ''),
    chapter_number: Number(row.chapter_number || 0),
    title: row.title == null ? null : String(row.title),
    content: String(row.content || ''),
    notes_before: row.notes_before == null ? null : String(row.notes_before),
    notes_after: row.notes_after == null ? null : String(row.notes_after),
    word_count: Number(row.word_count || 0),
    status: String(row.status || 'PUBLISHED') as Chapter['status'],
    published_at: row.published_at == null ? null : String(row.published_at),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function readFormString(form: FormData, key: string) {
  return String(form.get(key) || '').trim()
}

export function ArchiveNovaApp({ initialView = 'home' }: { initialView?: ArchiveView }) {
  const { t, translateKnownMessage } = useUiLocale()
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])

  const readerDialog = useRef<HTMLDialogElement>(null)
  const readerRequest = useRef<AbortController|null>(null)
  const readerViewer = useRef<string|null>(null)
  const readerWrites = useRef<Promise<void>>(Promise.resolve())
  const readerKudosPending=useRef(false)
  const [readerKudosBusy,setReaderKudosBusy]=useState(false)
  const commentRequest = useRef<AbortController|null>(null)
  const authDialog = useRef<HTMLDialogElement>(null)
  const queueAbort = useRef<AbortController | null>(null)
  const signupProcessing = useRef(false)
  const queueCard=useRef<HTMLDivElement>(null),queueCancel=useRef<HTMLButtonElement>(null),queueRestoreFocus=useRef(false)
  const featuredRequest = useRef<AbortController | null>(null)
  const resultsRequest = useRef<AbortController | null>(null)
  const requestViewer = useRef<string | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)

  const [view, setView] = useState<ArchiveView>(initialView)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authUser, setAuthUser] = useState<User | null>(null)
  const [stats, setStats] = useState<PlatformStats>(EMPTY_STATS)
  const {fandoms,refresh:refreshFandoms}=useVisibleFandoms(supabase,12)
  const [featured, setFeatured] = useState<WorkCardData[]>([])
  const [results, setResults] = useState<WorkCardData[]>([])
  const [library, setLibrary] = useState<WorkCardData[]>([])
  const [history, setHistory] = useState<WorkCardData[]>([])
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [filters, setFilters] = useState<WorkFilters>(EMPTY_FILTERS)
  const [sortMode, setSortMode] = useState<SortMode>('recent')
  const [layout, setLayout] = useState<LayoutMode>('grid')
  const [page, setPage] = useState(0)
  const [resultTotal, setResultTotal] = useState(0)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [resultsLoading, setResultsLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const sidebar=useNavigationDisclosure(sidebarOpen,setSidebarOpen)
  const [reader, setReader] = useState<WorkDetail | null>(null)
  const [currentChapterId, setCurrentChapterId] = useState<string | null>(null)
  const [comments, setComments] = useState<CommentItem[]>([])
  const [readerFont, setReaderFont] = useState(19)
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [authError, setAuthError] = useState('')
  const [loginRetryUntil,setLoginRetryUntil]=useState(0)
  const loginRetryRef=useRef(0)
  const loginInFlight=useRef(false)
  useEffect(()=>{
    if(!loginRetryUntil)return
    const timer=window.setTimeout(()=>{
      loginRetryRef.current=0
      setLoginRetryUntil(0)
    },Math.max(0,loginRetryUntil-Date.now()))
    return()=>window.clearTimeout(timer)
  },[loginRetryUntil])
  function delayManualLoginRetry(seconds:number){
    if(seconds<=0)return
    const until=Date.now()+seconds*1000
    loginRetryRef.current=until
    setLoginRetryUntil(until)
  }
  const [queueStatus, setQueueStatus] = useState<QueueWaitNotice|null>(null)
  const [resumeStatus,setResumeStatus]=useState('')
  const [challengeRequired,setChallengeRequired]=useState(false)
  const [challengeToken,setChallengeToken]=useState<string|null>(null)
  const [challengeAttempt,setChallengeAttempt]=useState(0)
  const [challengeEditing,setChallengeEditing]=useState(false)
  useEffect(()=>{
    if(!QUEUED_SIGNUP||authMode!=='register'||!hasQueueResume()){setResumeStatus('');return}
    const controller=new AbortController()
    void readQueueResume(controller.signal).then(message=>{if(!controller.signal.aborted)setResumeStatus(message)}).catch(()=>{})
    return()=>controller.abort()
  },[authMode])
  const [busy, setBusy] = useState(false)
  useEffect(()=>{
    if(queueStatus?.phase==='checking')queueCancel.current?.focus({preventScroll:true})
    if(queueStatus?.phase==='creating')queueCard.current?.focus({preventScroll:true})
    if(!queueStatus&&!busy&&queueRestoreFocus.current){
      queueRestoreFocus.current=false
      if(authDialog.current?.open&&authMode==='register'){
        const target=challengeRequired?authDialog.current.querySelector<HTMLElement>('.nova-queue-challenge'):authDialog.current.querySelector<HTMLInputElement>('input[name="username"]')
        target?.focus()
      }
    }
  },[queueStatus?.phase,busy,authMode,challengeRequired])
  const [toast, setToast] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  const currentChapter = reader?.chapters.find((chapter) => chapter.id === currentChapterId) || reader?.chapters[0] || null

  const notify = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast((current) => current === message ? '' : current), 2500)
  }, [])

  const loadProfile = useCallback(async (user: User | null) => {
    const nextViewer=user?.id||null
    if(requestViewer.current!==nextViewer){
      requestViewer.current=nextViewer;featuredRequest.current?.abort();resultsRequest.current?.abort();
      setFeatured([]);setResults([]);setResultTotal(0);setProfile(null);setLibrary([]);setHistory([]);
      if(readerViewer.current!==nextViewer){
        readerRequest.current?.abort(); commentRequest.current?.abort(); readerViewer.current=null;
        readerDialog.current?.close(); setReader(null);setCurrentChapterId(null);setComments([]);
      }
    }
    setAuthUser(user)
    if (!supabase || !user) {
      setProfile(null)
      return
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id,username,display_name,bio,role,status')
      .eq('id', user.id)
      .single()

    if(requestViewer.current!==user.id)return
    if (error) {
      reportClientIssue('legacy-profile')
      setProfile(null)
      return
    }
    if(requestViewer.current===user.id)setProfile(data as Profile)
  }, [supabase])

  const loadPlatformStats = useCallback(async () => {
    if (!supabase) return
    const statsResponse = await supabase.rpc('platform_stats')

    if (statsResponse.error) reportClientIssue('legacy-stats')

    const rawStats = statsResponse.data as Record<string, unknown> | null
    setStats(rawStats ? {
      works: Number(rawStats.works || 0),
      fandoms: Number(rawStats.fandoms || 0),
      users: Number(rawStats.users || 0),
      words: Number(rawStats.words || 0),
    } : EMPTY_STATS)
  }, [supabase])

  const runWorkSearch = useCallback(async ({
    search,
    filterState,
    sort,
    requestedPage,
    size = PAGE_SIZE,
    signal,
  }: {
    search: string
    filterState: WorkFilters
    sort: SortMode
    requestedPage: number
    size?: number
    signal: AbortSignal
  }) => {
    if (!supabase) return { works: [] as WorkCardData[], total: 0 }

    const { data, error } = await supabase.rpc('search_works', {
      search_text: search || null,
      fandom_filter: filterState.fandom || null,
      rating_filter: filterState.rating || null,
      status_filter: filterState.status || null,
      min_words: filterState.minWords ? Number(filterState.minWords) : 0,
      include_tag: filterState.includeTag || null,
      exclude_tag: filterState.excludeTag || null,
      hide_explicit: filterState.hideExplicit,
      sort_mode: sort,
      page_size: size,
      page_offset: requestedPage * size,
    }).abortSignal(signal)

    if (error) throw error
    const works = ((data || []) as Record<string, unknown>[]).map(normalizeWork)
    const total = works[0]?.total_count || 0
    return { works, total }
  }, [supabase])

  const loadFeatured = useCallback(async () => {
    featuredRequest.current?.abort()
    const controller=new AbortController();featuredRequest.current=controller
    try {
      const { works } = await runWorkSearch({ search: '', filterState: EMPTY_FILTERS, sort: sortMode, requestedPage: 0, size: 6, signal:controller.signal })
      if(!controller.signal.aborted)setFeatured(works)
    } catch (error) {
      if(!controller.signal.aborted)reportClientIssue('legacy-featured')
    }
  }, [runWorkSearch, sortMode])

  const loadResults = useCallback(async () => {
    resultsRequest.current?.abort()
    const controller=new AbortController();resultsRequest.current=controller
    setResultsLoading(true)
    try {
      const { works, total } = await runWorkSearch({search:debouncedQuery,filterState:filters,sort:sortMode,requestedPage:page,signal:controller.signal})
      if(!controller.signal.aborted){setResults(works);setResultTotal(total)}
    } catch (error) {
      if(!controller.signal.aborted){reportClientIssue('legacy-search');notify('Não foi possível carregar as obras.')}
    } finally {
      if(!controller.signal.aborted)setResultsLoading(false)
    }
  }, [runWorkSearch, notify, debouncedQuery, filters, sortMode, page])

  const loadLibrary = useCallback(async () => {
    if (!supabase || !profile) return
    const { data, error } = await supabase.rpc('my_bookmarks', { limit_count: 100 })
    if(requestViewer.current!==profile.id)return
    if (error) {
      reportClientIssue('legacy-library')
      notify('Não foi possível carregar sua biblioteca.')
      return
    }
    setLibrary(((data || []) as Record<string, unknown>[]).map((row) => ({ ...normalizeWork(row), bookmarked: true })))
  }, [supabase, profile, notify])

  const loadHistory = useCallback(async () => {
    if (!supabase || !profile) return
    await readerWrites.current
    if(requestViewer.current!==profile.id)return
    const { data, error } = await supabase.rpc('my_history', { limit_count: 100 })
    if(requestViewer.current!==profile.id)return
    if (error) {
      reportClientIssue('legacy-history')
      notify('Não foi possível carregar seu histórico.')
      return
    }
    setHistory(((data || []) as Record<string, unknown>[]).map(normalizeWork))
  }, [supabase, profile, notify])

  const refreshPublic = useCallback(async () => {
    refreshFandoms()
    await Promise.all([loadPlatformStats(),view==='home'?loadFeatured():view==='explore'?loadResults():Promise.resolve()])
  }, [loadPlatformStats, loadFeatured, loadResults, view,refreshFandoms])

  useEffect(() => {
    const sync=()=>setTheme(resolvedTheme(readThemeMode()));sync();return subscribeAppearance(sync)
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('auth') === 'login' || params.get('auth') === 'register') {
      setAuthMode(params.get('auth') === 'register' ? 'register' : 'login')
      setAuthError('')
      window.requestAnimationFrame(() => authDialog.current?.showModal())
    }
  }, [])

  useEffect(() => {
    if (!supabase) return
    const workId = new URLSearchParams(window.location.search).get('work')
    if (workId) window.requestAnimationFrame(() => void openWork(workId))
    // openWork is a function declaration and uses the current Supabase client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])

  useEffect(() => {
    if (!supabase) return
    let active = true, authEpoch=0
    const first=++authEpoch
    void getVerifiedBrowserUser(supabase).then(({data})=>{
      if(active&&first===authEpoch)void loadProfile(data.user)
    }).catch(()=>{if(active&&first===authEpoch)void loadProfile(null)})

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if(event==='INITIAL_SESSION')return
      ++authEpoch
      if(active)void loadProfile(session?.user || null)
    })

    return () => {
      active = false
      ++authEpoch
      subscription.subscription.unsubscribe()
    }
  }, [supabase, loadProfile])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 260)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!supabase) return
    void loadPlatformStats()
  }, [supabase, loadPlatformStats])

  useEffect(() => {
    if (!supabase||view!=='home') return
    void loadFeatured()
    return ()=>featuredRequest.current?.abort()
  }, [supabase,view,loadFeatured,authUser?.id])

  useEffect(() => {
    if (!supabase||view!=='explore') return
    void loadResults()
    return ()=>resultsRequest.current?.abort()
  }, [supabase,view,loadResults,authUser?.id])

  useEffect(() => {
    if (view === 'library' && profile) void loadLibrary()
    if (view === 'history' && profile) void loadHistory()
  }, [view, profile, loadLibrary, loadHistory])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.focus()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  function ensureConfigured() {
    if (configured && supabase) return true
    notify('Configure as variáveis do Supabase para ativar o site.')
    return false
  }

  function requireUser() {
    if (profile) return true
    if (!ensureConfigured()) return false
    setAuthMode('login')
    setAuthError('')
    authDialog.current?.showModal()
    notify('Entre na sua conta para continuar.')
    return false
  }

  function changeView(next: ArchiveView) {
    if ((next === 'library' || next === 'history') && !profile) {
      requireUser()
      return
    }
    setView(next)
    if(sidebarOpen)sidebar.close()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function chooseFandom(fandom: FandomStat) {
    setFilters((current) => ({ ...current, fandom: fandom.slug }))
    setPage(0)
    setView('explore')
    if(sidebarOpen)sidebar.close()
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS)
    setQuery('')
    setDebouncedQuery('')
    setPage(0)
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    saveThemeMode(next)
  }

  function queueLegacyHistory(accountId:string|null,workId:string,chapter:Chapter|null) {
    if (!supabase || !accountId || !chapter || chapter.status!=='PUBLISHED') return
    const target_chapter=chapter.id
    readerWrites.current=readerWrites.current.catch(()=>undefined).then(async()=>{
      const session=(await supabase.auth.getSession()).data.session
      if(session?.user.id!==accountId)return
      await supabase.rpc('record_history',{target_work:workId,target_chapter})
    }).catch(()=>undefined)
  }

  async function openWork(id: string) {
    if (!ensureConfigured() || !supabase) return
    readerRequest.current?.abort()
    const controller=new AbortController()
    readerRequest.current=controller
    try {
      const accountId=(await supabase.auth.getSession()).data.session?.user.id||null
      if(controller.signal.aborted)return
      readerViewer.current=accountId
      const { data, error } = await supabase.rpc('get_work_detail', { target_work: id }).abortSignal(controller.signal)
      if(controller.signal.aborted)return
      if (error) throw error
      const raw = data as { work: Record<string, unknown>; chapters: Record<string, unknown>[] }|null
      if(!raw?.work || String(raw.work.id)!==id || !Array.isArray(raw.chapters))throw new Error('WORK_NOT_FOUND')
      const detail: WorkDetail = {
        work: normalizeWork(raw.work),
        chapters: raw.chapters.map(normalizeChapter),
      }
      let selected=detail.chapters[0]||null
      if(accountId){
        const {data:progress}=await supabase.rpc('get_reading_progress',{target_work:id}).abortSignal(controller.signal)
        const resume=(progress as {chapter_id?:string}|null)?.chapter_id
        selected=detail.chapters.find(ch=>ch.id===resume&&ch.status==='PUBLISHED')||selected
      }
      if(controller.signal.aborted||(await supabase.auth.getSession()).data.session?.user.id!== (accountId||undefined))return
      commentRequest.current?.abort()
      setComments([]);setReader(detail)
      setCurrentChapterId(selected?.id || null)
      requestAnimationFrame(() => {if(!controller.signal.aborted&&!readerDialog.current?.open)readerDialog.current?.showModal()})
      void fetch(selected ? `/api/works/${id}/chapters/${selected.id}/hit` : `/api/works/${id}/hit`, { method: 'POST' }).catch(()=>undefined)
      queueLegacyHistory(accountId,id,selected)
    } catch (error) {
      if(controller.signal.aborted)return
      reportClientIssue('legacy-work-open')
      notify('Não foi possível abrir essa obra.')
    }
  }

  const loadComments = useCallback(async () => {
    commentRequest.current?.abort()
    if (!supabase || !currentChapter) {
      setComments([])
      return
    }
    const controller=new AbortController();commentRequest.current=controller
    const { data, error } = await supabase
      .from('comments')
      .select('id,chapter_id,user_id,parent_id,body,status,created_at,updated_at,profile:profiles!comments_user_id_fkey(username,display_name)')
      .eq('chapter_id', currentChapter.id)
      .eq('status', 'VISIBLE')
      .order('created_at', { ascending: true }).abortSignal(controller.signal)

    if(controller.signal.aborted)return
    if (error) {
      reportClientIssue('legacy-comment-load')
      setComments([])
      return
    }

    setComments(((data || []) as unknown as CommentItem[]).map((item) => ({
      ...item,
      profile: Array.isArray(item.profile) ? item.profile[0] : item.profile,
    })))
  }, [supabase, currentChapter])

  useEffect(() => {
    setComments([])
    if (currentChapter) void loadComments()
    return ()=>commentRequest.current?.abort()
  }, [currentChapter?.id, loadComments])

  async function refreshReader() {
    if (!supabase || !reader) return
    const current = currentChapterId
    const request=readerRequest.current
    if(!request||request.signal.aborted)return
    const { data, error } = await supabase.rpc('get_work_detail', { target_work: reader.work.id }).abortSignal(request.signal)
    if (error || request.signal.aborted || readerRequest.current!==request) return
    const raw = data as { work: Record<string, unknown>; chapters: Record<string, unknown>[] }|null
    if(!raw?.work||String(raw.work.id)!==reader.work.id||!Array.isArray(raw.chapters))return
    const detail: WorkDetail = { work: normalizeWork(raw.work), chapters: raw.chapters.map(normalizeChapter) }
    setReader(detail)
    setCurrentChapterId(detail.chapters.some((chapter) => chapter.id === current) ? current : detail.chapters[0]?.id || null)
  }

  async function toggleBookmark(work: WorkCardData) {
    if (!requireUser() || !supabase) return
    try {
      const { error } = await supabase.rpc('toggle_bookmark', { target_work: work.id })
      if (error) throw error
      notify(work.bookmarked ? 'Bookmark removido.' : 'Bookmark salvo.')
      await Promise.all([refreshPublic(), loadLibrary()])
      if (reader?.work.id === work.id) await refreshReader()
    } catch (error) {
      reportClientIssue('legacy-bookmark')
      notify('Não foi possível alterar o bookmark.')
    }
  }

  async function toggleReaderBookmark() {
    if (!reader) return
    await toggleBookmark(reader.work)
  }

  async function toggleReaderKudos() {
    if (!reader || !requireUser() || !supabase || readerKudosPending.current) return
    const request=readerRequest.current,account=readerViewer.current
    if(!request||request.signal.aborted||!account)return
    readerKudosPending.current=true;setReaderKudosBusy(true)
    try {
      const {data,error}=await supabase.rpc('toggle_kudos',{target_work:reader.work.id})
      if(request.signal.aborted||readerRequest.current!==request||readerViewer.current!==account)return
      if(error||typeof data!=='boolean'){
        notify(error?.message==='RATE_LIMITED'?'Muitos kudos em pouco tempo. Tente novamente em instantes.':'Não foi possível alterar seu kudos.')
        return
      }
      notify(data?'Kudos enviado.':'Kudos removido.')
      await Promise.all([refreshReader(),refreshPublic()])
    } finally{readerKudosPending.current=false;setReaderKudosBusy(false)}
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!currentChapter || !reader || !requireUser() || !supabase || !profile) return
    const form = new FormData(formElement)
    const body = readFormString(form, 'comment')
    if (!body) return

    setBusy(true)
    const { error } = await supabase.from('comments').insert({
      chapter_id: currentChapter.id,
      user_id: profile.id,
      body,
    })
    setBusy(false)

    if (error) {
      reportClientIssue('legacy-comment-write')
      notify('Não foi possível publicar o comentário.')
      return
    }
    formElement.reset()
    await Promise.all([loadComments(), refreshReader()])
    notify('Comentário publicado.')
  }

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!ensureConfigured() || !supabase) return
    if(loginInFlight.current || loginRetryRef.current>Date.now())return
    loginInFlight.current=true
    const form = new FormData(formElement)
    setBusy(true)
    setAuthError('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: readFormString(form, 'email'),
        password: String(form.get('password') || ''),
      })

      if (error) {
        setAuthError(publicLoginError(error))
        delayManualLoginRetry(publicLoginRetrySeconds(error))
        return
      }

      formElement.reset()
      authDialog.current?.close()
      notify('Você entrou na sua conta.')
      const returnTo = new URLSearchParams(window.location.search).get('return')
      const safeReturn = safeReturnPath(returnTo)
      if (safeReturn) window.location.href = safeReturn
    } catch {
      setAuthError('O acesso está temporariamente indisponível. Tente novamente mais tarde.')
      delayManualLoginRetry(publicLoginRetrySeconds(null))
    } finally {
      loginInFlight.current=false
      setBusy(false)
    }
  }

  async function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!ensureConfigured() || !supabase) return
    const form = new FormData(formElement)
    const username = readFormString(form, 'username')
    const email = readFormString(form, 'email')
    const password = String(form.get('password') || '')
    const displayName = readFormString(form, 'displayName')

    if (!/^[A-Za-z0-9_]{3,40}$/.test(username)) {
      setAuthError('O usuário deve ter de 3 a 40 caracteres: letras, números ou _.')
      return
    }

    setBusy(true)
    setAuthError('')

    if (QUEUED_SIGNUP) {
      if (!LEGAL_VERSION || form.get('acceptedTerms') !== 'on') {
        setAuthError('Leia e aceite a versão atual dos termos de uso.')
        setBusy(false)
        return
      }
      const controller = new AbortController()
      queueAbort.current?.abort()
      queueAbort.current = controller
      setResumeStatus('')
      setQueueResume(true)
      setQueueStatus({phase:'checking',message:'Verificando disponibilidade para o cadastro…'})
      try {
        const oneTimeChallenge=challengeToken||undefined
        setChallengeToken(null)
        await waitForSignupSlot(controller.signal,notice=>setQueueStatus(previous=>previous?.phase===notice.phase&&previous.message===notice.message&&previous.position===notice.position?previous:notice),oneTimeChallenge)
        if (controller.signal.aborted) return
        setChallengeRequired(false);setChallengeToken(null)
        signupProcessing.current = true
        setQueueStatus({phase:'creating',message:'Criando a sua conta…'})
        // Do not automatically retry account creation on an ambiguous network failure.
        const response = await fetch('/api/nova-signup', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, email, password, displayName, acceptedTerms: true, termsVersion: LEGAL_VERSION }),
        })
        const result = await response.json()
        if (!response.ok || result.state !== 'created') {
          setAuthError(result.state === 'username_unavailable' ? 'Esse nome de usuário já está em uso.'
            : result.state === 'reservation_required' ? 'A reserva expirou. Envie o formulário novamente.'
            : 'Não foi possível confirmar o cadastro. Se sua conta já foi criada, tente entrar.')
          return
        }
        setQueueResume(false)
        const login = await supabase.auth.signInWithPassword({ email, password })
        if (login.error) {
          setAuthMode('login')
          setAuthError('Conta criada. Entre com o e-mail e a senha escolhidos.')
          return
        }
        initializeNewAppearanceAccount(login.data.user?.id)
        formElement.reset()
        authDialog.current?.close()
        notify('Conta criada e conectada.')
        const safeReturn = safeReturnPath(new URLSearchParams(window.location.search).get('return'))
        if (safeReturn) window.location.href = safeReturn
      } catch (error) {
        if (!controller.signal.aborted && error instanceof QueueChallengeRequired) {setChallengeRequired(true);setChallengeToken(null);setChallengeAttempt(n=>n+1);setChallengeEditing(false);setAuthError('')}
        else if (!controller.signal.aborted) {
          if(challengeRequired&&!signupProcessing.current)setChallengeAttempt(n=>n+1)
          setAuthError(signupProcessing.current
            ? 'Não foi possível confirmar o cadastro. Tente entrar antes de repetir.'
            : publicQueueWaitError(error))
        }
      } finally {
        signupProcessing.current = false
        if (queueAbort.current === controller) {
          queueAbort.current = null
          queueRestoreFocus.current=Boolean(authDialog.current?.open)
          setQueueStatus(null)
          setBusy(false)
        }
      }
      return
    }

    try {
      const availability = await supabase.rpc('is_username_available', { candidate: username })
      if (availability.error || availability.data !== true) {
        setAuthError(availability.error ? 'Não foi possível verificar o nome de usuário. Tente novamente.' : 'Esse nome de usuário já está em uso.')
        return
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { username, display_name: displayName || null },
        },
      })

      if (error) {
        reportClientIssue('signup-provider')
        setAuthError(publicSignupError(error))
        return
      }

      formElement.reset()
      if (data.session) {
        initializeNewAppearanceAccount(data.session.user.id)
        authDialog.current?.close()
        notify('Conta criada e conectada.')
        const returnTo = new URLSearchParams(window.location.search).get('return')
        const safeReturn = safeReturnPath(returnTo)
        if (safeReturn) window.location.href = safeReturn
      } else {
        setAuthError('Conta criada. Confira seu e-mail para confirmar o cadastro.')
      }
    } catch (error) {
      reportClientIssue('signup-unexpected')
      setAuthError('Ocorreu um erro inesperado ao criar sua conta.')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    if (!supabase) return
    await supabase.auth.signOut()
    authDialog.current?.close()
    setProfile(null)
    setAuthUser(null)
    if (view === 'library' || view === 'history') setView('home')
    notify('Você saiu da conta.')
  }

  async function randomWork() {
    if (!ensureConfigured() || !supabase) return
    const { data, error } = await supabase.rpc('random_public_work')
    if (error || !data) {
      notify('Ainda não existem obras públicas no arquivo.')
      return
    }
    await openWork(String(data))
  }

  function updateFilter<K extends keyof WorkFilters>(key: K, value: WorkFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(0)
  }

  function updateSort(mode: SortMode) {
    setSortMode(mode)
    setPage(0)
  }

  function clearSingleFilter(key: keyof WorkFilters) {
    if (key === 'hideExplicit') updateFilter(key, false)
    else updateFilter(key, '' as WorkFilters[typeof key])
  }

  const activeFilterCount = useMemo(() => {
    return [
      filters.fandom,
      filters.rating,
      filters.status,
      filters.minWords,
      filters.includeTag,
      filters.excludeTag,
      filters.hideExplicit ? '1' : '',
    ].filter(Boolean).length
  }, [filters])

  const fandomLabel = filters.fandom
    ? fandoms.find((fandom) => fandom.slug === filters.fandom || fandom.name === filters.fandom)?.name || filters.fandom
    : ''

  const ratingLabels: Record<string, string> = {
    GENERAL: 'Livre',
    TEEN: 'Teen',
    MATURE: 'Mature',
    EXPLICIT: 'Explicit',
    NOT_RATED: 'Não classificada',
  }

  const statusLabels: Record<string, string> = { COMPLETE: 'Concluída', ONGOING: 'Em andamento', HIATUS: 'Hiato' }

  const chapterParagraphs = currentChapter?.content.split(/\n\s*\n/).filter(Boolean) || []
  const totalPages = Math.max(1, Math.ceil(resultTotal / PAGE_SIZE))
  const isOwner = Boolean(profile && reader && reader.work.creator_id === profile.id)

  return (
    <>
      {!configured && (
        <div className="setup-banner">
          <strong>Supabase ainda não configurado.</strong> O layout está ativo, mas o banco permanece desconectado até você preencher <code>.env.local</code>.
        </div>
      )}

      <div className="app-shell">
        <aside ref={sidebar.panelRef} id="nova-sidebar-navigation" className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label={t("Navegação principal")}>
          <button type="button" className="icon-button nova-sidebar-close" data-nova-menu-initial-focus aria-label={t("Fechar navegação")} onClick={sidebar.close}>×</button>
          <Link prefetch={false} className="brand brand-link" href="/" aria-labelledby="legacy-brand-title legacy-brand-subtitle">
            <div className="brand-mark" aria-hidden="true">✦</div>
            <div><strong id="legacy-brand-title">Archive Nova</strong>{' '}<span id="legacy-brand-subtitle">{t("histórias, bem organizadas")}</span></div>
          </Link>

          <nav className="nav-stack">
            <Link prefetch={false} className={`nav-item ${view === 'home' ? 'active' : ''}`} href="/home"><span><NovaIcon name="archive" size={18} /></span>{' '}{t("Início")}</Link>
            <button className={`nav-item ${view === 'explore' ? 'active' : ''}`} onClick={() => changeView('explore')}><span><NovaIcon name="search" size={18} /></span>{' '}{t("Explorar")}</button>
            <Link prefetch={false} className="nav-item" href="/feed"><span><NovaIcon name="feed" size={18} /></span> Feed</Link>
            <Link prefetch={false} className="nav-item" href="/posts"><span><NovaIcon name="posts" size={18} /></span> Posts</Link>
            <button className={`nav-item ${view === 'library' ? 'active' : ''}`} onClick={() => changeView('library')}><span><NovaIcon name="book" size={18} /></span>{' '}{t("Minha biblioteca")}</button>
            <button className={`nav-item ${view === 'history' ? 'active' : ''}`} onClick={() => changeView('history')}><span><NovaIcon name="history" size={18} /></span>{' '}{t("Histórico")}</button>
            <Link prefetch={false} className="nav-item" href="/dashboard"><span><NovaIcon name="studio" size={18} /></span> Creator Studio</Link>
            <Link prefetch={false} className="nav-item" href="/notifications"><span><NovaIcon name="bell" size={18} /></span>{' '}{t("Notificações")}</Link>
            <Link prefetch={false} className="nav-item" href="/faq"><span><NovaIcon name="help" size={18} /></span> FAQ</Link>
          </nav>

          <div className="sidebar-section">
            <p className="eyebrow">{t("Fandoms ativos")}</p>
            <div className="dynamic-links">
              {fandoms.length ? fandoms.slice(0, 6).map((fandom) => (
                <button className="mini-link" key={fandom.id} onClick={() => chooseFandom(fandom)}>{fandom.name}</button>
              )) : <span className="muted-small">{t("Nenhum fandom publicado ainda.")}</span>}
            </div>
          </div>

          <div className="sidebar-bottom"><UiLanguageSwitch/>
            <button className="theme-toggle" onClick={toggleTheme} aria-labelledby="legacy-theme-label">
              <span aria-hidden="true">{theme === 'dark' ? <NovaIcon name="sun" size={18} /> : <NovaIcon name="moon" size={18} />}</span><span id="legacy-theme-label">{theme === 'dark' ? t("Tema claro") : t("Tema escuro")}</span>
            </button>
            <Link prefetch={false} className="theme-toggle nova-appearance-link" href="/settings/appearance"><span aria-hidden="true">✦</span>{t("Aparência")}</Link>
            <button className="profile-mini profile-button" aria-label={profile?`${profile.display_name||profile.username} @${profile.username}`:"Entrar ou criar uma conta"} onClick={() => { if (profile) { window.location.href = `/users/${encodeURIComponent(profile.username)}`; return } setAuthError(''); authDialog.current?.showModal() }}>
              <div className="avatar" aria-hidden="true" data-profile-decoration={profile?.username?.slice(0, 1).toUpperCase() || '?'}/>
              <div>
                <strong>{profile?.display_name || profile?.username || t("Entrar")}</strong>{' '}
                <span>{profile ? `@${profile.username}` : t("ou criar uma conta")}</span>
              </div>
              <span aria-hidden="true" data-profile-decoration="•••"/>
            </button>
          </div>
        </aside>

        <main className="main" id="main">
          <header className="topbar">
            <button ref={sidebar.triggerRef} className="icon-button menu-button" type="button" aria-controls="nova-sidebar-navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((value) => !value)} aria-label={sidebarOpen ? t("Fechar menu") : t("Abrir menu")}><NovaIcon name="menu" size={20} /></button>
            <div className="global-search">
              <span aria-hidden="true"><NovaIcon name="search" size={18} /></span>
              <input
                ref={searchInput}
                type="search"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setPage(0); setView('explore') }}
                placeholder={t("Buscar obras, autores, fandoms ou tags…")}
                autoComplete="off"
              />
              <kbd>Ctrl K</kbd>
            </div>
            <button className="secondary-button" onClick={() => { setView('explore'); setFiltersOpen((value) => !value) }}>{t("Filtros")}{activeFilterCount ? ` (${activeFilterCount})` : ''}</button>
            <button className="primary-button nova-button-with-icon" onClick={() => { window.location.href = '/write' }}><NovaIcon name="write" size={17} />{' '}{t("Escrever")}</button>
          </header>

          <section className={`view home-v4 ${view === 'home' ? 'active' : ''}`}>
            <section className="home-v4-hero">
              <div className="home-v4-hero-copy">
                <div className="home-v4-kicker"><span>✦</span> Seu arquivo começa aqui</div>
                <h1>Leia, descubra e participe do <em>Archive Nova.</em></h1>
                <p>Histórias recentes, recomendações transparentes, posts da comunidade e ferramentas para quem escreve — tudo conectado ao seu arquivo pessoal.</p>
                <div className="home-v4-actions">
                  <button className="primary-button large" onClick={() => changeView('explore')}>Explorar histórias</button>
                  <Link prefetch={false} className="secondary-button large" href="/feed">Abrir meu feed</Link>
                  <button className="ghost-button large" onClick={randomWork}>Surpreenda-me</button>
                </div>
                <div className="home-v4-pulse">
                  <span><i /> {fullNumber(stats.works)} obras</span>
                  <span>{fullNumber(stats.fandoms)} fandoms</span>
                  <span>{compactNumber(stats.words)} palavras</span>
                </div>
              </div>

              <div className="home-v4-spotlight" aria-label="Resumo da plataforma">
                <div className="home-v4-spotlight-head"><span>AGORA NO ARQUIVO</span><b>✦</b></div>
                <div className="home-v4-spotlight-stat"><strong>{fullNumber(stats.users)}</strong><span>contas na comunidade</span></div>
                <div className="home-v4-spotlight-stat"><strong>{fullNumber(stats.works)}</strong><span>{t("obras públicas")}</span></div>
                <div className="home-v4-spotlight-line"><i /><span>Arquivo vivo, sem ranking secreto.</span></div>
              </div>
            </section>

            <section className="home-v4-shortcuts" aria-label="Atalhos do Archive Nova">
              <Link prefetch={false} href="/feed"><span><NovaIcon name="feed" size={19} /></span><div><strong>Para você</strong><small>Recomendações explicadas</small></div><b><NovaIcon name="arrowRight" size={16} /></b></Link>
              <Link prefetch={false} href="/posts"><span><NovaIcon name="posts" size={19} /></span><div><strong>{t("Comunidade")}</strong><small>Posts, enquetes e conversas</small></div><b><NovaIcon name="arrowRight" size={16} /></b></Link>
              <Link prefetch={false} href="/write"><span><NovaIcon name="write" size={19} /></span><div><strong>Continuar escrevendo</strong><small>Writer Cloud e autosave</small></div><b><NovaIcon name="arrowRight" size={16} /></b></Link>
              <Link prefetch={false} href="/dashboard"><span><NovaIcon name="studio" size={19} /></span><div><strong>Creator Studio</strong><small>Obras, drafts e métricas</small></div><b><NovaIcon name="arrowRight" size={16} /></b></Link>
            </section>

            <section className="section-block home-v4-section">
              <div className="section-heading">
                <div><p className="eyebrow">Descoberta</p><h2>Fandoms em movimento</h2><p className="home-v4-section-copy">Entre pelo universo que você já conhece ou encontre um novo canto do arquivo.</p></div>
                <button className="text-button" onClick={() => changeView('explore')}>Ver tudo →</button>
              </div>
              {fandoms.length ? (
                <div className="category-grid home-v4-fandoms">
                  {fandoms.slice(0, 8).map((fandom, index) => (
                    <button className="category-card" key={fandom.id} onClick={() => chooseFandom(fandom)}>
                      <span className="home-v4-fandom-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="category-icon">✦</span>
                      <strong>{fandom.name}</strong>
                      <span>{fullNumber(fandom.work_count)} obras · {compactNumber(fandom.total_words)} palavras</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty-state centered compact-empty"><span>✦</span><h2>O arquivo ainda está crescendo</h2><p>Os fandoms aparecem aqui conforme novas obras são publicadas.</p></div>
              )}
            </section>

            <section className="section-block home-v4-section">
              <div className="section-heading">
                <div><p className="eyebrow">Sua próxima leitura</p><h2>Do arquivo para você</h2><p className="home-v4-section-copy">Alterne entre tendências, novidades e histórias longas sem perder o controle da descoberta.</p></div>
                <div className="segmented" role="group" aria-label="Ordenar obras">
                  {(['hot', 'recent', 'long'] as SortMode[]).map((mode) => (
                    <button key={mode} className={sortMode === mode ? 'active' : ''} onClick={() => setSortMode(mode)}>
                      {mode === 'hot' ? t("Em alta") : mode === 'recent' ? t("Recentes") : t("Longas")}
                    </button>
                  ))}
                </div>
              </div>
              {featured.length ? (
                <div className="work-grid home-v4-work-grid">{featured.map((work) => <WorkCard key={work.id} work={work} onOpen={openWork} onBookmark={toggleBookmark} />)}</div>
              ) : (
                <div className="empty-state centered compact-empty"><span>⌁</span><h2>Nenhuma obra publicada ainda</h2><p>Quando a primeira história chegar, ela aparecerá aqui.</p></div>
              )}
            </section>

            <section className="home-v4-bottom-grid">
              <Link prefetch={false} href="/posts" className="home-v4-community-card">
                <p className="eyebrow">{t("Comunidade")}</p>
                <h2>O arquivo também conversa.</h2>
                <p>Acompanhe atualizações de escritores, vote em enquetes e participe das discussões.</p>
                <span>Ir para Posts →</span>
              </Link>
              <Link prefetch={false} href="/faq" className="home-v4-help-card">
                <span><NovaIcon name="help" size={22} /></span>
                <div><strong>Precisa de ajuda?</strong><p>Veja como publicar, colaborar, apoiar autores e usar os recursos do Archive Nova.</p></div>
                <b>FAQ →</b>
              </Link>
            </section>
          </section>

          <section className={`view explore-view ${view === 'explore' ? 'active' : ''}`}>
            <div className="explore-hero-v4">
              <div className="explore-title-row">
                <div>
                  <p className="eyebrow">Descoberta</p>
                  <h1>Encontre sua próxima história.</h1>
                  <p>Pesquise por título, autor, fandom ou tag e refine sem transformar a busca em um formulário gigante.</p>
                </div>
                <div className="explore-result-badge" aria-live="polite">
                  <strong>{resultsLoading ? '…' : fullNumber(resultTotal)}</strong>
                  <span>{resultTotal === 1 ? 'obra encontrada' : 'obras encontradas'}</span>
                </div>
              </div>

              <div className="explore-search-box">
                <span className="explore-search-icon" aria-hidden="true">⌕</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); setPage(0) }}
                  placeholder="Busque uma obra, autor, fandom ou tag…"
                  autoComplete="off"
                  aria-label="Buscar no acervo"
                />
                {query ? <button type="button" className="explore-search-clear" onClick={() => { setQuery(''); setDebouncedQuery(''); setPage(0) }} aria-label="Limpar busca">×</button> : <span className="explore-search-hint">Ctrl K</span>}
              </div>

              <div className="explore-quick-row" aria-label="Filtros rápidos">
                <button className={!filters.status && !filters.minWords ? 'active' : ''} onClick={() => { updateFilter('status', ''); updateFilter('minWords', '') }}>{t("Todas")}</button>
                <button className={filters.status === 'COMPLETE' ? 'active' : ''} onClick={() => updateFilter('status', filters.status === 'COMPLETE' ? '' : 'COMPLETE')}>✓ Concluídas</button>
                <button className={filters.status === 'ONGOING' ? 'active' : ''} onClick={() => updateFilter('status', filters.status === 'ONGOING' ? '' : 'ONGOING')}>↗ Em andamento</button>
                <button className={filters.minWords === '50000' ? 'active' : ''} onClick={() => updateFilter('minWords', filters.minWords === '50000' ? '' : '50000')}>50 mil+ palavras</button>
                <button className={filters.hideExplicit ? 'active' : ''} onClick={() => updateFilter('hideExplicit', !filters.hideExplicit)}>Sem Explicit</button>
              </div>
            </div>

            <div className="explore-toolbar-v4">
              <div className="explore-toolbar-left">
                <button className={`filter-trigger ${filtersOpen ? 'active' : ''}`} onClick={() => setFiltersOpen((value) => !value)}>
                  <span><NovaIcon name="filter" size={17} /></span>{' '}{t("Filtros")}{' '}{activeFilterCount > 0 && <b>{activeFilterCount}</b>}
                </button>
                <div className="sort-control">
                  <span>Ordenar</span>
                  <select value={sortMode} onChange={(event) => updateSort(event.target.value as SortMode)} aria-label={t("Ordenar resultados")}>
                    <option value="recent">Mais recentes</option>
                    <option value="hot">{t("Em alta")}</option>
                    <option value="long">Mais longas</option>
                  </select>
                </div>
              </div>
              <div className="view-tools explore-view-tools">
                <button className={`icon-button ${layout === 'grid' ? 'active' : ''}`} onClick={() => setLayout('grid')} aria-label="Visualização em grade"><NovaIcon name="grid" size={18} /></button>
                <button className={`icon-button ${layout === 'list' ? 'active' : ''}`} onClick={() => setLayout('list')} aria-label="Visualização em lista"><NovaIcon name="list" size={18} /></button>
              </div>
            </div>

            {(activeFilterCount > 0 || debouncedQuery) && (
              <div className="active-filter-bar">
                <span className="active-filter-label">Ativos</span>
                {debouncedQuery && <button onClick={() => { setQuery(''); setDebouncedQuery(''); setPage(0) }}>Busca: “{debouncedQuery}” <span>×</span></button>}
                {filters.fandom && <button onClick={() => clearSingleFilter('fandom')}>Fandom: {fandomLabel} <span>×</span></button>}
                {filters.rating && <button onClick={() => clearSingleFilter('rating')}>{ratingLabels[filters.rating] || filters.rating} <span>×</span></button>}
                {filters.status && <button onClick={() => clearSingleFilter('status')}>{statusLabels[filters.status] || filters.status} <span>×</span></button>}
                {filters.minWords && <button onClick={() => clearSingleFilter('minWords')}>{fullNumber(Number(filters.minWords))}+ palavras <span>×</span></button>}
                {filters.includeTag && <button onClick={() => clearSingleFilter('includeTag')}>Tag: {filters.includeTag} <span>×</span></button>}
                {filters.excludeTag && <button onClick={() => clearSingleFilter('excludeTag')}>Excluir: {filters.excludeTag} <span>×</span></button>}
                {filters.hideExplicit && <button onClick={() => clearSingleFilter('hideExplicit')}>Sem Explicit <span>×</span></button>}
                <button className="clear-filter-chip" onClick={clearFilters}>Limpar tudo</button>
              </div>
            )}

            <div className={`explore-layout-v4 ${filtersOpen ? 'filters-visible' : ''}`}>
              {filtersOpen && <button className="filters-backdrop" aria-label="Fechar filtros" onClick={() => setFiltersOpen(false)} />}
              <aside className={`filters-panel-v4 ${filtersOpen ? 'open' : ''}`} aria-label="Filtros de busca">
                <div className="filters-v4-head">
                  <div><p className="eyebrow">{t("Refinar")}</p><h2>{t("Filtros")}</h2></div>
                  <div className="filters-v4-head-actions"><button className="text-button" onClick={clearFilters}>{t("Limpar")}</button><button className="filter-close" onClick={() => setFiltersOpen(false)} aria-label="Fechar filtros">×</button></div>
                </div>

                <div className="filter-group-v4">
                  <div className="filter-group-title"><strong>Fandom</strong><span>{fandomLabel || 'Todos'}</span></div>
                  <div className="filter-choice-list fandom-choice-list">
                    <button className={!filters.fandom ? 'active' : ''} onClick={() => updateFilter('fandom', '')}>{t("Todos")}</button>
                    {fandoms.slice(0, 10).map((fandom) => <button key={fandom.id} className={filters.fandom === fandom.slug ? 'active' : ''} onClick={() => updateFilter('fandom', filters.fandom === fandom.slug ? '' : fandom.slug)}>{fandom.name}<small>{fullNumber(fandom.work_count)}</small></button>)}
                  </div>
                </div>

                <div className="filter-group-v4">
                  <div className="filter-group-title"><strong>{t("Classificação")}</strong><span>{filters.rating ? ratingLabels[filters.rating] : 'Todas'}</span></div>
                  <div className="rating-filter-grid">
                    {[['GENERAL','G','Livre'],['TEEN','T','Teen'],['MATURE','M','Mature'],['EXPLICIT','E','Explicit'],['NOT_RATED','?','Não classificada']].map(([value, short, label]) => (
                      <button key={value} className={filters.rating === value ? 'active' : ''} onClick={() => updateFilter('rating', filters.rating === value ? '' : value)}><b>{short}</b><span>{label}</span></button>
                    ))}
                  </div>
                </div>

                <div className="filter-group-v4">
                  <div className="filter-group-title"><strong>Status</strong><span>{filters.status ? statusLabels[filters.status] : 'Todos'}</span></div>
                  <div className="filter-choice-list compact">
                    <button className={!filters.status ? 'active' : ''} onClick={() => updateFilter('status', '')}>{t("Todos")}</button>
                    <button className={filters.status === 'ONGOING' ? 'active' : ''} onClick={() => updateFilter('status', filters.status === 'ONGOING' ? '' : 'ONGOING')}>{t("Em andamento")}</button>
                    <button className={filters.status === 'COMPLETE' ? 'active' : ''} onClick={() => updateFilter('status', filters.status === 'COMPLETE' ? '' : 'COMPLETE')}>{t("Concluída")}</button>
                    <button className={filters.status === 'HIATUS' ? 'active' : ''} onClick={() => updateFilter('status', filters.status === 'HIATUS' ? '' : 'HIATUS')}>{t("Hiato")}</button>
                  </div>
                </div>

                <div className="filter-group-v4">
                  <div className="filter-group-title"><strong>Tamanho mínimo</strong><span>{filters.minWords ? `${fullNumber(Number(filters.minWords))}+` : 'Qualquer'}</span></div>
                  <div className="word-presets">
                    {[['','Qualquer'],['1000','1k+'],['10000','10k+'],['50000','50k+'],['100000','100k+']].map(([value, label]) => <button key={label} className={filters.minWords === value ? 'active' : ''} onClick={() => updateFilter('minWords', value)}>{label}</button>)}
                  </div>
                  <label className="filter-input-label">Ou digite o mínimo
                    <input type="number" min="0" step="1000" value={filters.minWords} onChange={(event) => updateFilter('minWords', event.target.value)} placeholder="Ex.: 25000" />
                  </label>
                </div>

                <div className="filter-group-v4">
                  <div className="filter-group-title"><strong>Tags</strong><span>Inclua ou evite</span></div>
                  <label className="filter-input-label">{t("Incluir tag")}{' '}<input value={filters.includeTag} onChange={(event) => updateFilter('includeTag', event.target.value)} placeholder="Ex.: Slow Burn" />
                  </label>
                  <label className="filter-input-label">{t("Excluir tag")}{' '}<input value={filters.excludeTag} onChange={(event) => updateFilter('excludeTag', event.target.value)} placeholder="Ex.: Major Character Death" />
                  </label>
                </div>

                <label className="explicit-toggle-v4">
                  <span><strong>Ocultar Explicit</strong><small>Remove obras classificadas como conteúdo explícito.</small></span>
                  <input type="checkbox" checked={filters.hideExplicit} onChange={(event) => updateFilter('hideExplicit', event.target.checked)} />
                  <i aria-hidden="true" />
                </label>

                <button className="primary-button filter-mobile-done" onClick={() => setFiltersOpen(false)}>Ver {fullNumber(resultTotal)} resultados</button>
              </aside>

              <div className="results-pane-v4">
                <div className="results-status-line" aria-live="polite">
                  <span>{resultsLoading ? 'Atualizando resultados…' : debouncedQuery ? <>Resultados para <strong>“{debouncedQuery}”</strong></> : 'Todo o acervo público'}</span>
                  {activeFilterCount > 0 && <span>{activeFilterCount} filtro{activeFilterCount === 1 ? '' : 's'} aplicado{activeFilterCount === 1 ? '' : 's'}</span>}
                </div>
                {resultsLoading && results.length === 0 ? (
                  <div className="search-skeleton-grid" aria-label="Carregando obras">{Array.from({ length: 6 }).map((_, index) => <div className="search-skeleton-card" key={index}><span /><b /><i /><i /></div>)}</div>
                ) : results.length ? (
                  <div className={`work-grid ${layout === 'list' ? 'list' : ''} ${resultsLoading ? 'results-refreshing' : ''}`}>{results.map((work) => <WorkCard key={work.id} work={work} onOpen={openWork} onBookmark={toggleBookmark} />)}</div>
                ) : (
                  <div className="empty-state centered explore-empty"><span>⌕</span><h2>Nenhuma história por aqui</h2><p>Tente remover um filtro, buscar outro termo ou explorar um fandom diferente.</p><button className="secondary-button" onClick={clearFilters}>Limpar busca e filtros</button></div>
                )}
                {resultTotal > PAGE_SIZE && (
                  <div className="pager pager-v4">
                    <button className="secondary-button" disabled={page <= 0} onClick={() => { setPage((value) => Math.max(0, value - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t("← Anterior")}</button>
                    <div><strong>{page + 1}</strong><span>{t("de")}{' '}{totalPages}</span></div>
                    <button className="secondary-button" disabled={page + 1 >= totalPages} onClick={() => { setPage((value) => value + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t("Próxima →")}</button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className={`view ${view === 'library' ? 'active' : ''}`}>
            <div className="page-header"><div><p className="eyebrow">Sua conta</p><h1>{t("Minha biblioteca")}</h1><p>Bookmarks salvos na sua conta.</p></div></div>
            {library.length ? <div className="work-grid">{library.map((work) => <WorkCard key={work.id} work={work} onOpen={openWork} onBookmark={toggleBookmark} />)}</div> : <div className="empty-state centered compact-empty"><span>♡</span><h2>Nenhum bookmark</h2><p>Salve uma obra e ela aparecerá aqui.</p></div>}
          </section>

          <section className={`view ${view === 'history' ? 'active' : ''}`}>
            <div className="page-header"><div><p className="eyebrow">Sua conta</p><h1>Histórico de leitura</h1><p>Obras abertas enquanto você estava conectado.</p></div></div>
            {history.length ? <div className="work-grid">{history.map((work) => <WorkCard key={work.id} work={work} onOpen={openWork} onBookmark={toggleBookmark} />)}</div> : <div className="empty-state centered compact-empty"><span>↺</span><h2>Histórico vazio</h2><p>Abra uma obra e ela aparecerá aqui.</p></div>}
          </section>
        </main>
      </div>

      <dialog ref={readerDialog} className="reader-dialog" onClose={() => { readerRequest.current?.abort();commentRequest.current?.abort();setReader(null);setCurrentChapterId(null);setComments([]) }}>
        <div className="reader-toolbar">
          <button className="icon-button" onClick={() => readerDialog.current?.close()} aria-label={t("Fechar")}>←</button>
          <div className="reader-title">
            <strong>{reader?.work.title || ''}</strong>
            <span>{reader ? `${reader.work.author_display_name} • ${(reader.work.fandoms || []).join(', ')} • ${fullNumber(reader.work.word_count)} palavras` : ''}</span>
          </div>
          <div className="reader-actions">
            <button className="icon-button" onClick={() => setReaderFont((value) => Math.max(14, value - 1))} aria-label="Diminuir fonte">A−</button>
            <button className="icon-button" onClick={() => setReaderFont((value) => Math.min(30, value + 1))} aria-label="Aumentar fonte">A＋</button>
            <button className={`icon-button ${reader?.work.kudosed ? 'active' : ''}`} onClick={toggleReaderKudos} disabled={readerKudosBusy} aria-pressed={Boolean(reader?.work.kudosed)} aria-label="Dar kudos">{reader?.work.kudosed ? '♥' : '♡'}</button>
            <button className={`icon-button ${reader?.work.bookmarked ? 'active' : ''}`} onClick={toggleReaderBookmark} aria-label="Adicionar bookmark">{reader?.work.bookmarked ? '★' : '☆'}</button>
          </div>
        </div>

        {reader && (
          <>
            <div className="chapter-nav">
              <label>Capítulo
                <select
                  value={currentChapterId || ''}
                  onChange={(event) => {
                    const next = event.target.value
                    setCurrentChapterId(next)
                    queueLegacyHistory(readerViewer.current,reader.work.id,reader.chapters.find(ch=>ch.id===next)||null)
                  }}
                >
                  {reader.chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.chapter_number}. {chapter.title || `Capítulo ${chapter.chapter_number}`}</option>)}
                </select>
              </label>
              <div className="reader-page-links"><Link prefetch={false} className="secondary-button reader-manage-link" href={`/works/${reader.work.id}`} onClick={() => readerDialog.current?.close()}>↗ Página da obra</Link>{isOwner && <Link prefetch={false} className="secondary-button reader-manage-link" href={`/works/${reader.work.id}/manage`} onClick={() => readerDialog.current?.close()}>⚙ Gerenciar obra</Link>}</div>
            </div>

            <article className="reader-content" style={{ '--reader-size': `${readerFont}px` } as CSSProperties}>
              <h1>{reader.work.title}</h1>
              <div className="byline">por <Link prefetch={false} href={`/users/${encodeURIComponent(reader.work.author_username)}`} onClick={() => readerDialog.current?.close()}>{reader.work.author_display_name}</Link> • {ratingLabel(reader.work.rating)} • {reader.work.tags.join(' · ')}</div>
              {currentChapter ? (
                <>
                  {currentChapter.title && <h2>{currentChapter.title}</h2>}
                  {currentChapter.notes_before && <aside className="chapter-note">{currentChapter.notes_before}</aside>}
                  {/<\/?(?:p|h[1-3]|ul|ol|li|blockquote|strong|em|u|s|hr|br)\b/i.test(currentChapter.content) ? (
                    <div className="reader-rich-text" lang={contentLanguage(reader.work.language)} dangerouslySetInnerHTML={{ __html: sanitizeStoryHtml(currentChapter.content) }} />
                  ) : (
                    chapterParagraphs.map((paragraph, index) => <p key={`${currentChapter.id}-${index}`}>{paragraph.split('\n').map((line, lineIndex) => <span key={lineIndex}>{line}{lineIndex < paragraph.split('\n').length - 1 && <br />}</span>)}</p>)
                  )}
                  {currentChapter.notes_after && <aside className="chapter-note">{currentChapter.notes_after}</aside>}
                </>
              ) : <p>Esta obra ainda não possui capítulos publicados.</p>}
            </article>

            <section className="comments-panel">
              <div className="comments-head"><h2>{t("Comentários")}</h2><span>{fullNumber(comments.length)}</span></div>
              {profile && reader.work.allow_comments ? (
                <form className="comment-form" onSubmit={submitComment}>
                  <textarea name="comment" required maxLength={20000} rows={3} placeholder="Escreva um comentário…" />
                  <button className="primary-button" disabled={busy}>Comentar</button>
                </form>
              ) : (
                <p className="muted-small">{reader.work.allow_comments ? 'Entre na sua conta para comentar.' : 'Comentários desativados pelo autor.'}</p>
              )}
              <div>
                {comments.length ? comments.map((comment) => (
                  <article className="comment-card" key={comment.id}>
                    <div className="comment-meta">
                      <strong>{comment.profile?.display_name || comment.profile?.username || 'Usuário'}</strong>
                      {comment.profile?.username && <span>@{comment.profile.username}</span>}
                      <time>{formatDate(comment.created_at)}</time>
                    </div>
                    <p>{comment.body}</p>
                  </article>
                )) : <p className="comments-empty">Nenhum comentário neste capítulo.</p>}
              </div>
            </section>
          </>
        )}
      </dialog>

      <dialog ref={authDialog} className="publish-dialog auth-dialog" aria-labelledby="nova-auth-title" onCancel={(event) => { if (signupProcessing.current) event.preventDefault(); else {setQueueResume(false);setChallengeRequired(false);setChallengeToken(null);setChallengeEditing(false);queueAbort.current?.abort()} }} onClose={() => {setQueueResume(false);setChallengeRequired(false);setChallengeToken(null);setChallengeEditing(false);queueAbort.current?.abort()}}>
        <div className="auth-shell"><UiLanguageSwitch/>
          <div className="modal-head"><div><p className="eyebrow">{t("Conta")}</p><h2 id="nova-auth-title">{profile ? (profile.display_name || profile.username) : authMode === 'login' ? t("Entrar") : t("Criar conta")}</h2></div><button type="button" className="icon-button" disabled={queueStatus?.phase==='creating'} onClick={() => { if (!signupProcessing.current) authDialog.current?.close() }} aria-label={t("Fechar")}>×</button></div>
          {profile ? (
            <>
              <p className="account-summary">{t("Conectado como")}{' '}<strong>@{profile.username}</strong>{authUser?.email ? ` · ${authUser.email}` : ''}</p>
              <button className="ghost-button full-width" type="button" onClick={logout}>{t("Sair da conta")}</button>
            </>
          ) : (
            <>
              <div className="auth-tabs" role="group" aria-label={t("Modo de acesso")}><button type="button" aria-pressed={authMode === 'login'} disabled={busy} className={authMode === 'login' ? 'active' : ''} onClick={() => { setAuthMode('login'); setAuthError(''); setChallengeRequired(false); setChallengeToken(null); setChallengeEditing(false) }}>{t("Entrar")}</button><button type="button" aria-pressed={authMode === 'register'} disabled={busy} className={authMode === 'register' ? 'active' : ''} onClick={() => { setAuthMode('register'); setAuthError('') }}>{t("Criar conta")}</button></div>
              {authMode === 'login' ? (
                <form className="auth-form" onSubmit={submitLogin}>
                  <label>{t("E-mail")}<input name="email" type="email" required autoComplete="email" /></label>
                  <label>{t("Senha")}<input name="password" type="password" required autoComplete="current-password" /></label>
                  <button className="primary-button" disabled={busy||!!loginRetryUntil} type="submit">{loginRetryUntil?t("Aguarde…"):t("Entrar")}</button>
                  {loginRetryUntil?<p className="account-summary" role="status">{t("O acesso ficará disponível para nova tentativa em instantes. Não é necessário cadastrar outra conta.")}</p>:null}
                  {process.env.NEXT_PUBLIC_NOVA_RECOVERY_ENABLED === 'true' ? <Link prefetch={false} href="/auth/recover" className="ghost-button">{t("Esqueci minha senha")}</Link> : null}
                </form>
              ) : (
                <form className="auth-form" onSubmit={submitRegister} onInvalidCapture={()=>{
                  if(challengeRequired&&!challengeEditing&&!queueStatus){
                    // Hidden, previously valid fields may still be changed by the browser.
                    // Reveal them so native validation can direct the visitor to the problem.
                    setChallengeEditing(true)
                    window.setTimeout(()=>authDialog.current?.querySelector<HTMLElement>('#nova-registration-fields :invalid')?.focus(),0)
                  }
                }}>
                  {QUEUED_SIGNUP&&challengeRequired&&!queueStatus?<>
                    <NovaQueueChallenge key={challengeAttempt} onToken={setChallengeToken} theme={theme}/>
                    <div className="nova-queue-edit-details"><p>{t("Seus dados preenchidos continuam neste formulário.")}</p><button type="button" className="ghost-button" aria-expanded={challengeEditing} aria-controls="nova-registration-fields" onClick={event=>{
                      const form=event.currentTarget.form
                      if(challengeEditing&&form&&!form.checkValidity()){form.reportValidity();return}
                      setChallengeEditing(value=>!value)
                    }}>{challengeEditing?t("Ocultar dados do cadastro"):t("Editar dados do cadastro")}</button></div>
                  </>:null}
                  <div id="nova-registration-fields" className="nova-queue-registration-fields" hidden={Boolean(queueStatus)||(challengeRequired&&!challengeEditing)}>
                  {QUEUED_SIGNUP&&LEGAL_VERSION==='qa-registration-v1'?<p role="status">{t("Ambiente de teste: use somente nome nova_qa_ e e-mail @example.invalid. Não use dados ou senhas reais.")}</p>:null}
                  <label>{t("Nome de usuário")}<input name="username" disabled={busy} required minLength={3} maxLength={40} pattern="[A-Za-z0-9_]+" autoComplete="username" /></label>
                  <label>{t("Nome exibido (opcional)")}<input name="displayName" disabled={busy} maxLength={80} /></label>
                  <label>{t("E-mail")}<input name="email" disabled={busy} type="email" required autoComplete="email" /></label>
                  <label>{t("Senha")}<input name="password" disabled={busy} type="password" minLength={10} maxLength={120} required autoComplete="new-password" /></label>
                   {QUEUED_SIGNUP ? <div className="nova-legal-consent"><input id="nova-accepted-terms" name="acceptedTerms" disabled={busy} type="checkbox" required /><div><label htmlFor="nova-accepted-terms">{LEGAL_VERSION==='qa-registration-v1'?t("Aceito o documento fictício de teste do QA (sem efeito jurídico)."):t("Li a política de privacidade e aceito os termos de uso.")}</label><Link prefetch={false} href="/legal" target="_blank" rel="noopener">{t("Termos de uso e política de privacidade")}</Link></div></div> : null}
                  </div>
                  {resumeStatus&&!queueStatus?<p role="status" aria-live="polite" className="nova-queue-resume">{resumeStatus}</p>:null}
                  {queueStatus ? <NovaQueueWaitCard notice={queueStatus} cardRef={queueCard}/> : null}
                  <button className="primary-button" disabled={busy||(challengeRequired&&!challengeToken)} type="submit">{queueStatus ? t("Aguarde…") : t("Criar conta")}</button>
                  {queueStatus && queueStatus.phase !== 'creating' ? <button ref={queueCancel} type="button" className="ghost-button full-width nova-queue-cancel" onClick={() => { if (!signupProcessing.current) {setQueueResume(false);setChallengeRequired(false);setChallengeToken(null);setChallengeEditing(false);queueAbort.current?.abort()}  }}>{t("Cancelar espera")}</button> : null}
                </form>
              )}
              <p className="form-error" role="alert">{translateKnownMessage(authError)}</p>
            </>
          )}
        </div>
      </dialog>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  )
}
