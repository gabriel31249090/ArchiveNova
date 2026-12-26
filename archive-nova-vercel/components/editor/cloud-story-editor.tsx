'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { UiLanguageSwitch } from '@/components/shared/ui-locale'
import {NovaIcon} from '@/components/ui/nova-icon'

import { reportClientIssue } from '@/lib/client-diagnostic'
import { publicImportMessage } from '@/lib/public-import-error'
import {materializeImportedImages} from './writer-import-images'
import {WriterExperienceDock} from './writer-experience-dock'
import {insertWriterBlocks,snippetHtml} from './writer-templates'
import {normalizedHeading,type HeadingTarget} from '@/lib/writer-navigation'
import {writerHeadingHighlightKey} from './editor-extensions'

import { sanitizeStoryHtml } from '@/lib/safe-story-html'

import { MAX_IMPORT_FILE_BYTES, IMPORT_FILE_LIMIT_MESSAGE } from '@/lib/import-limits'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import { type CloudDraft, type CloudDraftChapter, readCloudMirror, writeCloudMirror, hasLegacyPendingMirror } from '@/lib/cloud-drafts'
import { createArchiveEditorExtensions } from '@/components/editor/editor-extensions'
import {
  EditorToolbar,
  FindReplacePanel,
  ImportDialog,
  setLink,
  type ImportMode,
  type ImportResult,
  type TiptapEditor,
} from '@/components/editor/editor-shared-ui'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'
type WriterMode = 'write' | 'focus' | 'read'
const SUPPORTED_IMPORTS = '.docx,.pdf,.txt,.md,.markdown,.html,.htm,.rtf,.doc'

function countWords(text: string) {
  const cleaned = text.trim()
  return cleaned ? cleaned.split(/\s+/u).length : 0
}

function formatSavedAt(date: Date | null, locale: 'en'|'pt-BR') {
  if (!date) return locale==='en'?'Not saved yet':'Ainda não salvo'
  return `${locale==='en'?'Saved at':'Salvo às'} ${date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`
}

type SaveSnapshot={draftId:string;chapterId:string;title:string;chapterTitle:string;html:string}
const sameSnapshot=(a:SaveSnapshot|null,b:SaveSnapshot|null)=>!!a&&!!b&&a.draftId===b.draftId&&a.chapterId===b.chapterId&&a.title===b.title&&a.chapterTitle===b.chapterTitle&&a.html===b.html

export function CloudStoryEditor({ draftId }: { draftId: string }) {
  const { t, translateKnownMessage, locale } = useUiLocale()

  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'writer:'+draftId)
  if(!ready)return <main className="writer-cloud-loading"><span>✦</span><h1>{t("Abrindo seu rascunho…")}</h1><p>{t("Confirmando sua conta.")}</p></main>
  if(!viewer||!supabase)return <main className="writer-cloud-loading error"><span>!</span><h1>{t("Entre para abrir seu rascunho.")}</h1><p>{t("As alterações locais da conta anterior permanecem preservadas neste dispositivo.")}</p><Link className="primary-button" href={`/explore?auth=login&return=${encodeURIComponent('/write/'+draftId)}`}>{t("Entrar")}</Link></main>
  return <CloudWriterSession key={draftId+':'+viewer.epoch} draftId={draftId} supabase={supabase} viewer={viewer}/>
}

function CloudWriterSession({draftId,supabase,viewer}:{draftId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const { t, translateKnownMessage, locale } = useUiLocale()

  const {id:ownerId,isCurrent,authorize}=viewer
  const fileInput=useRef<HTMLInputElement>(null)
  const headingJump=useRef(0)
  const request=useRef<AbortController|null>(null),importRequest=useRef<AbortController|null>(null),queuedTimer=useRef<number|undefined>(undefined)
  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const savingRef = useRef(false)
  const queuedSaveRef = useRef(false)
  const saveFunctionRef = useRef<() => Promise<boolean>>(async () => false)
  const liveChannelRef = useRef<RealtimeChannel | null>(null)

  const [title, setTitle] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [contentHtml, setContentHtml] = useState('<p></p>')
  const [wordCount, setWordCount] = useState(0)
  const [characterCount, setCharacterCount] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [hydratedDraft, setHydratedDraft] = useState(false)
  const hydratedRef=useRef(false)
  const [loadingDraft, setLoadingDraft] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [notice, setNotice] = useState('')
  const [writerMode, setWriterMode] = useState<WriterMode>('write')
  const [findOpen, setFindOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importLoading, setImportLoading] = useState(false)
  const importingApply=useRef(false)
  const [importError, setImportError] = useState('')
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [importMode, setImportMode] = useState<ImportMode>('replace')
  const [dragActive, setDragActive] = useState(false)
  const [chapters, setChapters] = useState<CloudDraftChapter[]>([])
  const [activeChapterId, setActiveChapterId] = useState('')
  const activeChapterRef=useRef(activeChapterId);activeChapterRef.current=activeChapterId
  const currentSnapshot=useRef<SaveSnapshot>({draftId,chapterId:activeChapterId,title,chapterTitle,html:contentHtml})
  currentSnapshot.current={draftId,chapterId:activeChapterId,title,chapterTitle,html:contentHtml}
  const lastSynced=useRef<SaveSnapshot|null>(null)
  useEffect(()=>()=>{request.current?.abort();importRequest.current?.abort();window.clearTimeout(queuedTimer.current);const current=currentSnapshot.current
    if(hydratedRef.current&&current.chapterId&&!sameSnapshot(lastSynced.current,current))writeCloudMirror({version:2,ownerId,draftId,chapterId:current.chapterId,title:current.title,chapterTitle:current.chapterTitle,content:current.html,updatedAt:new Date().toISOString(),pendingSync:true})
  },[ownerId,draftId])
  const [draftRevision, setDraftRevision] = useState(1)
  const [chapterRevision, setChapterRevision] = useState(1)
  const revisionRef=useRef({draftRevision,chapterRevision});revisionRef.current={draftRevision,chapterRevision}
  const [pendingSync, setPendingSync] = useState(false)
  const [legacyMirrorPending,setLegacyMirrorPending]=useState(false)
  const [online, setOnline] = useState(true)
  const [liveEditors, setLiveEditors] = useState(1)
  const [remoteUpdate, setRemoteUpdate] = useState(false)
  const [conflict, setConflict] = useState<null | {
    draftRevision: number
    chapterRevision: number
    remote: { title: string; chapter_title: string; content_html: string; word_count: number }
  }>(null)

  const extensions = useMemo(() => createArchiveEditorExtensions(), [])

  const editor = useEditor({
    extensions,
    content: '<p></p>',
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: 'story-editor-content story-editor-pro', spellcheck: 'true', 'aria-label': t('Texto do capítulo'), role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: currentEditor }: { editor: TiptapEditor }) => {
      const text = currentEditor.getText({ blockSeparator: '\n' })
      setContentHtml(currentEditor.getHTML())
      setWordCount(countWords(text))
      setCharacterCount(text.length)
    },
  })

  useEffect(() => {
    if (editor) editor.setOptions({ editorProps: { ...editor.options.editorProps, attributes: { class: 'story-editor-content story-editor-pro', spellcheck: 'true', 'aria-label': locale==='en'?'Chapter text':'Texto do capítulo', role: 'textbox', 'aria-multiline': 'true' } } })
  }, [editor, locale])

  const applyChapter = useCallback((chapter: CloudDraftChapter, nextTitle?: string) => {
    if (!editor) return
    lastSynced.current={draftId,chapterId:chapter.id,title:nextTitle??currentSnapshot.current.title,chapterTitle:chapter.title||'',html:chapter.content_html||'<p></p>'}
    if (typeof nextTitle === 'string') setTitle(nextTitle)
    setActiveChapterId(chapter.id)
    setChapterTitle(chapter.title || '')
    setContentHtml(chapter.content_html || '<p></p>')
    setChapterRevision(Number(chapter.revision || 1))
    editor.commands.setContent(sanitizeStoryHtml(chapter.content_html || '<p></p>'), { emitUpdate: false })
    const text = editor.getText({ blockSeparator: '\n' })
    setWordCount(countWords(text))
    setCharacterCount(text.length)
  }, [draftId,editor])

  const loadCloudDraft = useCallback(async (preferredChapterId?: string) => {
    if(!editor||!isCurrent())return false
    request.current?.abort();const controller=new AbortController();request.current=controller
    const valid=()=>!controller.signal.aborted&&isCurrent()&&!editor.isDestroyed
    const token=await authorize()
    if(!valid())return false
    if(!token){setLoadError('Não foi possível confirmar sua sessão.');setLoadingDraft(false);return false}
    const {data,error}=await supabase.rpc('get_writer_draft',{target_draft:draftId}).setHeader('Authorization','Bearer '+token).abortSignal(controller.signal)
    if(!valid())return false
    if (error || !data) {
      reportClientIssue('writer-load')
      setLoadError('Não foi possível abrir este rascunho. Verifique se ele existe e pertence à sua conta.')
      setLoadingDraft(false)
      return false
    }
    const cloud = data as unknown as CloudDraft
    const list = Array.isArray(cloud.chapters) ? cloud.chapters : []
    if (cloud.id!==draftId||!list.length) {
      setLoadError('Este rascunho não possui capítulos.')
      setLoadingDraft(false)
      return false
    }
    setChapters(list)
    setDraftRevision(Number(cloud.revision || 1))
    const chapter = list.find((item) => item.id === preferredChapterId) || list.find((item) => item.id === activeChapterId) || list[0]
    const mirror = readCloudMirror(draftId,ownerId)
    const useMirror = mirror?.pendingSync && mirror.chapterId === chapter.id && new Date(mirror.updatedAt).getTime() > new Date(chapter.updated_at || 0).getTime()
    if (useMirror && mirror) {
      lastSynced.current={draftId,chapterId:chapter.id,title:cloud.title||'',chapterTitle:chapter.title||'',html:chapter.content_html||'<p></p>'}
      setTitle(mirror.title)
      setActiveChapterId(chapter.id)
      setChapterTitle(mirror.chapterTitle)
      setContentHtml(mirror.content)
      setChapterRevision(Number(chapter.revision || 1))
      editor.commands.setContent(sanitizeStoryHtml(mirror.content || '<p></p>'), { emitUpdate: false })
      const text = editor.getText({ blockSeparator: '\n' })
      setWordCount(countWords(text))
      setCharacterCount(text.length)
      setPendingSync(true)
      setNotice('Recuperamos alterações locais que ainda não tinham chegado à nuvem.')
    } else {
      applyChapter(chapter, cloud.title || '')
      setPendingSync(false)
    }
    setLastSaved(new Date(cloud.updated_at || chapter.updated_at || Date.now()))
    hydratedRef.current=true
    setHydratedDraft(true)
    setLegacyMirrorPending(hasLegacyPendingMirror(draftId))
    setSaveState('saved')
    setLoadingDraft(false)
    setLoadError('')
    return true
  }, [activeChapterId, applyChapter, draftId, editor, supabase,ownerId,isCurrent,authorize])

  useEffect(() => {
    if (!editor || hydratedDraft) return
    if (!supabase) { setLoadError('Supabase não configurado.'); setLoadingDraft(false); return }
    void loadCloudDraft()
  }, [editor, hydratedDraft, loadCloudDraft, supabase])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])

  useEffect(() => {
    if (!supabase || !hydratedDraft) return
    let active = true
    let ownUserId = ''
    const channel = supabase.channel('writer-live-' + draftId, { config: { presence: { key: 'anonymous' } } })
    liveChannelRef.current = channel

    void (async () => {
      if(!await authorize()||!active||!isCurrent())return
      ownUserId=ownerId
      await channel
        .on('presence', { event: 'sync' }, () => {
          if(!active||!isCurrent())return
          const state = channel.presenceState()
          const count = Object.values(state).reduce((sum, presences) => sum + presences.length, 0)
          setLiveEditors(Math.max(1, count))
        })
        .on('broadcast', { event: 'draft-saved' }, ({ payload }) => {
          if(!active||!isCurrent())return
          const event = (payload || {}) as { user_id?: string; chapter_id?: string }
          if (event.user_id === ownUserId) return
          setRemoteUpdate(true)
          setNotice('Um colaborador salvou uma nova versão deste rascunho.')
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED'&&active&&isCurrent()) {
            await channel.track({ user_id: ownerId, joined_at: new Date().toISOString() })
          }
        })
    })()

    return () => {
      active = false
      if (liveChannelRef.current === channel) liveChannelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [draftId, hydratedDraft, supabase,ownerId,authorize,isCurrent])

  const persistMirror = useCallback((pending: boolean) => {
    if (!hydratedDraft || !activeChapterId) return
    writeCloudMirror({ version: 2, ownerId,draftId, chapterId: activeChapterId, title, chapterTitle, content: contentHtml, updatedAt: new Date().toISOString(), pendingSync: pending })
  }, [activeChapterId, chapterTitle, contentHtml, draftId, hydratedDraft, title,ownerId])

  const saveDraftImmediately = useCallback(async () => {
    if (!hydratedDraft || !activeChapterId || !editor||!isCurrent()) return false
    const submitted:SaveSnapshot={draftId,chapterId:activeChapterId,title,chapterTitle,html:contentHtml}
    if(!sameSnapshot(submitted,currentSnapshot.current))return false
    if(conflict||savingRef.current){if(savingRef.current)queuedSaveRef.current=true;return false}
    if(sameSnapshot(lastSynced.current,submitted)){setPendingSync(false);setSaveState('saved');return true}
    persistMirror(true)
    setPendingSync(true)
    if (!supabase || !navigator.onLine) { setSaveState(supabase ? 'idle' : 'error'); return false }
    savingRef.current = true
    setSaveState('saving')
    try {
      const token=await authorize();if(!token||!isCurrent())return false
      const { data, error } = await supabase.rpc('save_writer_draft', {
        target_draft: draftId,
        target_chapter: activeChapterId,
        next_title: title,
        next_chapter_title: chapterTitle,
        next_content_html: contentHtml,
        next_content_json: editor.getJSON(),
        next_word_count: wordCount,
        expected_draft_revision: draftRevision,
        expected_chapter_revision: chapterRevision,
      }).setHeader('Authorization','Bearer '+token)
      if(!isCurrent())return false
      if (error) throw error
      const result = (data || {}) as Record<string, unknown>
      if (result.conflict) {
        const remote = (result.remote || {}) as Record<string, unknown>
        setConflict({
          draftRevision: Number(result.draft_revision || draftRevision),
          chapterRevision: Number(result.chapter_revision || chapterRevision),
          remote: { title: String(remote.title || ''), chapter_title: String(remote.chapter_title || ''), content_html: String(remote.content_html || '<p></p>'), word_count: Number(remote.word_count || 0) },
        })
        setSaveState('error')
        return false
      }
      const nextDraftRevision = Number(result.draft_revision || draftRevision + 1)
      const nextChapterRevision = Number(result.chapter_revision || chapterRevision + 1)
      const savedAt = new Date(String(result.updated_at || new Date().toISOString()))
      setDraftRevision(nextDraftRevision)
      setChapterRevision(nextChapterRevision)
      setLastSaved(savedAt)
      lastSynced.current=submitted
      const unchanged=sameSnapshot(submitted,currentSnapshot.current)
      setPendingSync(!unchanged)
      setSaveState(unchanged?'saved':'idle')
      if(unchanged)persistMirror(false)
      else queuedSaveRef.current=true
      setChapters((current) => current.map((chapter) => chapter.id === activeChapterId ? { ...chapter, title: chapterTitle, content_html: contentHtml, word_count: wordCount, revision: nextChapterRevision, updated_at: savedAt.toISOString() } : chapter))
      setRemoteUpdate(false)
      void liveChannelRef.current?.send({
        type: 'broadcast',
        event: 'draft-saved',
        payload: { chapter_id: activeChapterId, saved_at: savedAt.toISOString() },
      })
      return unchanged
    } catch (error) {
      if(!isCurrent())return false
      reportClientIssue('writer-sync')
      setSaveState(navigator.onLine ? 'error' : 'idle')
      setPendingSync(true)
      return false
    } finally {
      savingRef.current = false
      if (queuedSaveRef.current&&isCurrent()) {
        queuedSaveRef.current = false
        queuedTimer.current=window.setTimeout(() => { if(isCurrent())void saveFunctionRef.current() }, 80)
      }
    }
  }, [activeChapterId, chapterRevision, chapterTitle, conflict, contentHtml, draftId, draftRevision, editor, hydratedDraft, persistMirror, supabase, title, wordCount,isCurrent,authorize])

  useEffect(() => { saveFunctionRef.current = saveDraftImmediately }, [saveDraftImmediately])

  // Only actual content changes trigger autosave. Revision updates themselves
  // must never cause an endless write loop. The latest callback is in a ref.
  useEffect(() => {
    if (!hydratedDraft) return
    if(!savingRef.current&&sameSnapshot(lastSynced.current,currentSnapshot.current)){persistMirror(false);setPendingSync(false);if(!conflict)setSaveState('saved');return}
    persistMirror(true)
    setPendingSync(true)
    if (!online || conflict) return
    const timer = window.setTimeout(() => { void saveFunctionRef.current() }, 700)
    return () => window.clearTimeout(timer)
  }, [chapterTitle, contentHtml, hydratedDraft, online, persistMirror, title, conflict])

  useEffect(() => {
    const saveBeforeLeave = () => persistMirror(savingRef.current||!sameSnapshot(lastSynced.current,currentSnapshot.current))
    window.addEventListener('beforeunload', saveBeforeLeave)
    return () => window.removeEventListener('beforeunload', saveBeforeLeave)
  }, [pendingSync, persistMirror])

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => document.removeEventListener('fullscreenchange', updateFullscreen)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3400)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => { editor?.setEditable(writerMode !== 'read') }, [editor, writerMode])

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); void saveDraftImmediately(); setNotice('Sincronizando rascunho…') }
      if (mod && event.key.toLowerCase() === 'f') { event.preventDefault(); setFindOpen(true) }
      if (mod && event.key.toLowerCase() === 'k' && editor) { event.preventDefault(); setLink(editor) }
      if (event.key === 'Escape' && writerMode !== 'write') setWriterMode('write')
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [editor, saveDraftImmediately, writerMode])

  async function toggleFullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen() } catch (error) { reportClientIssue('writer-fullscreen') }
  }

  async function createNewDraft() {
    if (!supabase) return
    if (!online) { setNotice('Conecte-se à internet para criar outro rascunho.'); return }
    if(!await saveDraftImmediately()){setNotice('Sincronize o rascunho atual antes de criar outro.');return}
    const token=await authorize();if(!token)return
    const { data, error } = await supabase.rpc('create_writer_draft', {}).setHeader('Authorization','Bearer '+token)
    if(!isCurrent())return
    if (error || !data) { setNotice('Não foi possível criar um novo rascunho.'); return }
    const id = String((data as Record<string, unknown>).id || '')
    if (id) window.location.href = `/write/${id}`
  }

  async function switchChapter(id: string) {
    if(!isCurrent())return false
    if (id === activeChapterId) return true
    if (!online) { setNotice('Para proteger alterações offline, sincronize antes de trocar de capítulo.'); return false }
    if(!await saveDraftImmediately()||!isCurrent()){setNotice('Aguarde o salvamento antes de trocar de capítulo.');return false}
    const chapter = chapters.find((item) => item.id === id)
    if (chapter){applyChapter(chapter);return true}
    return false
  }
  async function jumpToHeading(id:string,target:HeadingTarget){
    if(!editor||!await switchChapter(id)||!isCurrent()||editor.isDestroyed)return false
    let seen=0,position:number|null=null
    editor.state.doc.descendants((node,pos)=>{
      if(position!==null)return false
      if(node.type.name==='heading'&&node.attrs.level===target.level&&normalizedHeading(node.textContent)===target.text&&++seen===target.occurrence)position=pos
    })
    if(position===null){setNotice('O título mudou desde a atualização do sumário. Abra o capítulo e confira.');return false}
    const at:number=position;editor.commands.setTextSelection(at+1)
    editor.view.dispatch(editor.state.tr.setMeta(writerHeadingHighlightKey,at))
    const jump=++headingJump.current
    requestAnimationFrame(()=>{if(!isCurrent()||editor.isDestroyed)return;const element=editor.view.nodeDOM(at);if(element instanceof HTMLElement)element.scrollIntoView({block:'center',behavior:'auto'})})
    window.setTimeout(()=>{if(headingJump.current===jump&&!editor.isDestroyed)editor.view.dispatch(editor.state.tr.setMeta(writerHeadingHighlightKey,null))},2200)
    setNotice('Seção: '+target.text);return true
  }
  function insertSavedSnippet(body:string){
    if(!body.trim())return false
    const inserted=insertWriterBlocks(editor,snippetHtml(body));if(inserted)setNotice('Trecho inserido no capítulo.');return inserted
  }
  function acceptWorkspaceStructure(cloud:CloudDraft){
    if(!isCurrent())return
    const active=cloud.chapters.find(ch=>ch.id===currentSnapshot.current.chapterId)
    const saved=lastSynced.current
    // Reordering/metadata must not replace the active manuscript or pretend
    // a concurrently modified chapter has been synchronized.
    if(savingRef.current||!sameSnapshot(saved,currentSnapshot.current)||!active||!saved||
       active.revision!==revisionRef.current.chapterRevision||active.content_html!==saved.html||
       (cloud.title||'')!==saved.title||(active.title||'')!==saved.chapterTitle||cloud.revision<revisionRef.current.draftRevision){
      setRemoteUpdate(true);setNotice('O workspace mudou. Sincronize e recarregue antes de continuar.');return
    }
    setChapters(cloud.chapters);setDraftRevision(cloud.revision);setRemoteUpdate(false)
  }

  async function addChapter() {
    if (!supabase) return
    if (!online) { setNotice('Conecte-se à internet para adicionar um capítulo.'); return }
    if(!await saveDraftImmediately()){setNotice('Sincronize o capítulo atual antes de adicionar outro.');return}
    const token=await authorize();if(!token)return
    const { data, error } = await supabase.rpc('add_writer_draft_chapter', { target_draft: draftId, next_title: '' }).setHeader('Authorization','Bearer '+token)
    if(!isCurrent())return
    if (error || !data) { setNotice('Não foi possível adicionar o capítulo.'); return }
    const id = String((data as Record<string, unknown>).id || '')
    await loadCloudDraft(id)
    setNotice('Novo capítulo adicionado.')
  }

  async function deleteChapter() {
    if (!online) { setNotice('Conecte-se à internet para excluir um capítulo.'); return }
    if (!supabase || chapters.length <= 1) { setNotice('O rascunho precisa ter pelo menos um capítulo.'); return }
    if (!(await confirmAction({
      title: 'Excluir capítulo do rascunho?',
      description: 'Esta ação não pode ser desfeita. O rascunho continuará com os outros capítulos.',
      confirmLabel: 'Excluir capítulo',
      tone: 'danger',
    }))) return
    if(!await saveDraftImmediately()){setNotice('Sincronize o capítulo atual primeiro.');return}
    const nextId = chapters.find((item) => item.id !== activeChapterId)?.id
    const token=await authorize();if(!token)return
    const { error } = await supabase.rpc('delete_writer_draft_chapter', { target_chapter: activeChapterId }).setHeader('Authorization','Bearer '+token)
    if(!isCurrent())return
    if (error) { setNotice('Não foi possível excluir o capítulo.'); return }
    if (nextId) await loadCloudDraft(nextId)
    setNotice('Capítulo excluído.')
  }

  async function keepLocalConflict() {
    if (!conflict || !supabase || !editor || savingRef.current||!isCurrent()) return
    const submitted:SaveSnapshot={draftId,chapterId:activeChapterId,title,chapterTitle,html:contentHtml}
    savingRef.current=true;setSaveState('saving')
    try{
      const token=await authorize();if(!token)return
      const { data, error } = await supabase.rpc('save_writer_draft', {
        target_draft: draftId, target_chapter: activeChapterId, next_title: title, next_chapter_title: chapterTitle,
        next_content_html: contentHtml, next_content_json: editor.getJSON(), next_word_count: wordCount,
        expected_draft_revision: conflict.draftRevision, expected_chapter_revision: conflict.chapterRevision,
      }).setHeader('Authorization','Bearer '+token)
      if(!isCurrent())return
      if (error || !(data as Record<string, unknown>)?.ok) { setSaveState('error');setNotice('A versão mudou novamente. Recarregue antes de continuar.'); return }
      const result = data as Record<string, unknown>,nextRevision=Number(result.chapter_revision||conflict.chapterRevision+1)
      const savedAt=new Date(String(result.updated_at||new Date().toISOString()))
      setDraftRevision(Number(result.draft_revision || conflict.draftRevision + 1));setChapterRevision(nextRevision)
      setChapters(current=>current.map(ch=>ch.id===activeChapterId?{...ch,title:chapterTitle,content_html:contentHtml,word_count:wordCount,revision:nextRevision,updated_at:savedAt.toISOString()}:ch))
      lastSynced.current=submitted
      const unchanged=sameSnapshot(submitted,currentSnapshot.current)
      setConflict(null);setPendingSync(!unchanged);setSaveState(unchanged?'saved':'idle');if(unchanged)persistMirror(false)
      setLastSaved(savedAt);setNotice(unchanged?'Sua versão foi mantida e sincronizada.':'Versão mantida. Há novas alterações pendentes.')
    }catch{setSaveState('error');setNotice('Não foi possível sincronizar sua versão.')}
    finally{savingRef.current=false}
  }

  function useRemoteConflict() {
    if (!conflict || !editor) return
    lastSynced.current={draftId,chapterId:activeChapterId,title:conflict.remote.title,chapterTitle:conflict.remote.chapter_title,html:conflict.remote.content_html}
    setTitle(conflict.remote.title)
    setChapterTitle(conflict.remote.chapter_title)
    setContentHtml(conflict.remote.content_html)
    editor.commands.setContent(sanitizeStoryHtml(conflict.remote.content_html || '<p></p>'), { emitUpdate: false })
    const text = editor.getText({ blockSeparator: '\n' })
    setWordCount(countWords(text)); setCharacterCount(text.length)
    setDraftRevision(conflict.draftRevision); setChapterRevision(conflict.chapterRevision)
    setChapters(current=>current.map(ch=>ch.id===activeChapterId?{...ch,title:conflict.remote.chapter_title,content_html:conflict.remote.content_html,word_count:conflict.remote.word_count,revision:conflict.chapterRevision}:ch))
    setConflict(null); setPendingSync(false); setSaveState('saved')
    setNotice('Versão da nuvem carregada.')
  }

  const processImport = useCallback(async (file: File) => {
    if(!isCurrent())return
    setImportOpen(true); setImportLoading(true); setImportError(''); setImportResult(null); setImportMode('replace')
    try {
      if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(IMPORT_FILE_LIMIT_MESSAGE)
      if(!await authorize())throw new Error('Sua conta mudou.')
      importRequest.current?.abort();const controller=new AbortController();importRequest.current=controller
      const body = new FormData(); body.set('file', file)
      const response = await fetch('/api/import-document', { method: 'POST', body,signal:controller.signal })
      if(!isCurrent())return
      const data = await response.json() as ImportResult & { error?: string }
      if (!response.ok) { setImportError(publicImportMessage(data.error)); return }
      if(isCurrent())setImportResult(data)
    } catch (error) { if(isCurrent())setImportError(publicImportMessage(error)) }
    finally { if(isCurrent())setImportLoading(false) }
  }, [isCurrent,authorize])

  async function importFile(event: ChangeEvent<HTMLInputElement>) { const file = event.target.files?.[0]; event.target.value = ''; if (file) await processImport(file) }
  async function applyImport() {
    if (!editor || !importResult || importingApply.current||!isCurrent()) return
    importingApply.current=true;setImportLoading(true);setImportError('')
    const original=editor.state.doc;const chapterAtStart=activeChapterId
    try{
      const result=await materializeImportedImages(importResult.html,importResult.images,{id:ownerId,isCurrent})
      if(!isCurrent()||editor.isDestroyed||!editor.state.doc.eq(original)||activeChapterRef.current!==chapterAtStart)throw new Error('O editor mudou durante a importação. Nenhum texto foi substituído.')
      if (importMode === 'append') editor.chain().focus('end').insertContent('<hr>').insertContent(result.html).run()
      else editor.commands.setContent(sanitizeStoryHtml(result.html))
      if (!title.trim() && importResult.title) setTitle(importResult.title)
      setImportOpen(false);setImportResult(null)
      setNotice(importResult.name+' importado. '+(result.uploaded?result.uploaded+' imagem(ns) adicionada(s). ':'')+(result.skipped?result.skipped+' imagem(ns) não puderam ser salvas.':''))
    }catch(error){if(isCurrent())setImportError(publicImportMessage(error,true))}
    finally{importingApply.current=false;setImportLoading(false)}
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.files.length) return
    const file = event.dataTransfer.files[0]; const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['docx','pdf','txt','md','markdown','html','htm','rtf','doc'].includes(extension || '')) return
    event.preventDefault(); setDragActive(false); void processImport(file)
  }

  async function saveNow() { const saved=await saveDraftImmediately(); setNotice(saved?'Rascunho sincronizado.':!navigator.onLine?'Salvo neste dispositivo. Sincronizaremos quando a conexão voltar.':'Alterações ainda pendentes de sincronização.') }

  const currentIndex = Math.max(0, chapters.findIndex((item) => item.id === activeChapterId))
  const saveLabel = conflict ? 'Conflito de versão' : !online ? 'Sem conexão' : pendingSync ? 'Alterações pendentes' : saveState === 'saving' ? 'Salvando…' : saveState === 'error' ? 'Erro ao sincronizar' : formatSavedAt(lastSaved, locale)
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220))

  if (loadingDraft) return <main className="writer-cloud-loading"><span>✦</span><h1>{t("Abrindo seu rascunho…")}</h1><p>{t("Buscando a versão mais recente na nuvem.")}</p></main>
  if (loadError) return <main className="writer-cloud-loading error"><span>!</span><h1>{t("Não foi possível abrir")}</h1><p>{loadError}</p><Link className="primary-button" href="/dashboard">{t("Voltar ao Studio")}</Link></main>

  return (
    <>
    <main className={`writer-page writer-v5 writer-cloud mode-${writerMode} ${fullscreen ? 'is-fullscreen' : ''} ${dragActive ? 'drag-active' : ''}`} onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragActive(true) } }} onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDragActive(false) }} onDrop={handleDrop}>
      <header className="writer-topbar writer-topbar-v5">
        <div className="writer-topbar-left"><Link className="writer-brand" href="/" aria-label={t("Archive Nova — voltar à página inicial")}><span aria-hidden="true">✦</span><strong>Archive Nova</strong></Link><span className="writer-top-divider" /><div className="writer-document-meta"><input className="writer-document-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("Obra sem título")} aria-label={t("Título da obra")} maxLength={180} /><div className={`writer-save-state ${saveState} ${!online ? 'offline' : ''} ${conflict ? 'conflict' : ''}`}><span className="writer-save-dot" />{translateKnownMessage(saveLabel)}<small>{online ? t('Supabase + cópia local') : t('cópia local protegida')}</small></div></div></div>
        <div className="writer-mode-switch" aria-label={t("Modo do editor")}><button className={writerMode === 'write' ? 'active' : ''} aria-pressed={writerMode === 'write'} type="button" onClick={() => setWriterMode('write')}><span>✎</span>{' '}{t("Escrever")}</button><button className={writerMode === 'focus' ? 'active' : ''} aria-pressed={writerMode === 'focus'} type="button" onClick={() => setWriterMode('focus')}><span>◎</span>{' '}{t("Foco")}</button><button className={writerMode === 'read' ? 'active' : ''} aria-pressed={writerMode === 'read'} type="button" onClick={() => setWriterMode('read')}><span>◉</span>{' '}{t("Leitura")}</button></div>
        <div className="writer-topbar-actions"><UiLanguageSwitch/><Link className="writer-nav-link" href="/dashboard">Studio</Link><button className="writer-action-button subtle writer-desktop-action" type="button" onClick={createNewDraft}>{t("Novo")}</button><button className="writer-action-button subtle writer-import-trigger" type="button" title={t("Importar documento")} aria-label={t("Importar documento")} aria-haspopup="dialog" onClick={event => {event.currentTarget.focus({preventScroll:true});fileInput.current?.click()}}><NovaIcon name="importDocument" size={18}/><span>{t("Importar")}</span></button><input ref={fileInput} type="file" className="writer-hidden-input" accept={SUPPORTED_IMPORTS} onChange={importFile} /><button className="writer-action-button subtle writer-desktop-action" type="button" onClick={toggleFullscreen}>{fullscreen ? t('Sair da tela cheia') : t('Tela cheia')}</button><button className="writer-action-button writer-desktop-action" type="button" onClick={() => void saveNow()}>{t("Salvar")}</button><button className="writer-action-button primary" type="button" onClick={async () => { if (!online) { setNotice('Conecte-se à internet para publicar.'); return } if(!await saveDraftImmediately()){setNotice('Sincronize seu rascunho antes de publicar.');return} if (!title.trim()) { setNotice('Dê um título à obra antes de publicar.'); return } if (!chapters.some((item) => item.word_count > 0) && !editor?.getText().trim()) { setNotice('Escreva pelo menos um capítulo antes de publicar.'); return } window.location.href = `/publish/${draftId}` }}>{t("Publicar")}</button></div>
      </header>

      {conflict ? <div className="writer-conflict-banner"><div><strong>{t("Este rascunho foi alterado em outro dispositivo.")}</strong><span>{t("Escolha qual versão deve continuar antes de salvar novamente.")}</span></div><button type="button" onClick={useRemoteConflict}>{t("Usar nuvem")}</button><button className="primary" type="button" onClick={() => void keepLocalConflict()}>Manter esta versão</button></div> : null}
      {remoteUpdate && !conflict ? <div className="writer-collab-banner"><div><strong>{t("Nova versão de um colaborador.")}</strong><span>{t("Há uma atualização na nuvem. Recarregue antes de continuar se não tiver alterações locais pendentes.")}</span></div><button type="button" onClick={() => { if (pendingSync) { setNotice('Salve ou resolva suas alterações locais antes de recarregar.'); return } setRemoteUpdate(false); void loadCloudDraft(activeChapterId) }}>{t("Recarregar versão")}</button></div> : null}
      {legacyMirrorPending?<div className="writer-offline-banner" role="status">Há uma cópia local antiga sem identificação de conta. Ela foi preservada neste dispositivo e não é mesclada automaticamente com seu rascunho.</div>:null}
      {!online ? <div className="writer-offline-banner">Você está sem conexão. Continue escrevendo: as alterações estão salvas neste dispositivo e serão sincronizadas automaticamente.</div> : null}

      {writerMode !== 'read' ? <div className="writer-toolbar-wrap writer-toolbar-wrap-v5"><EditorToolbar editor={editor} onOpenFind={() => setFindOpen(true)} /></div> : null}
      {findOpen && editor ? <FindReplacePanel editor={editor} onClose={() => setFindOpen(false)} /> : null}

      <div className="writer-workspace writer-workspace-v5">
        <aside className="writer-side-rail writer-side-rail-v5" aria-label={t("Informações do documento")}>
          <div className="writer-rail-card"><span className="writer-rail-label">{t("RASCUNHO NA NUVEM")}</span><strong>{title.trim() || 'Sem título'}</strong><p>{chapters.length} {chapters.length === 1 ? 'capítulo' : 'capítulos'} · sincronizado com sua conta.</p><small className="writer-live-presence"><i /> {liveEditors} {liveEditors === 1 ? 'editor online' : 'editores online'}</small></div>
          <div className="writer-cloud-chapters"><div className="writer-cloud-chapters-head"><span>{t("CAPÍTULOS")}</span><button type="button" onClick={() => void addChapter()}>＋</button></div>{chapters.map((chapter) => <button key={chapter.id} type="button" className={chapter.id === activeChapterId ? 'active' : ''} onClick={() => void switchChapter(chapter.id)}><b>{String(chapter.position).padStart(2,'0')}</b><span>{chapter.title || `Capítulo ${chapter.position}`}</span><small>{chapter.word_count.toLocaleString('pt-BR')} p.</small></button>)}<button className="writer-delete-chapter" type="button" disabled={chapters.length <= 1} onClick={() => void deleteChapter()}>Excluir capítulo atual</button></div>
          <div className="writer-rail-stats"><div><strong>{wordCount.toLocaleString('pt-BR')}</strong><span>{t("palavras")}</span></div><div><strong>{characterCount.toLocaleString('pt-BR')}</strong><span>{t("caracteres")}</span></div><div><strong>~{readingMinutes} min</strong><span>{t("de leitura")}</span></div></div>
          <div className="writer-rail-note"><span>{t("Sincronização")}</span><p>{t("O Writer mantém uma cópia local de segurança. Se a internet cair, você pode continuar normalmente.")}</p></div>
        </aside>
        <section className="writer-canvas writer-canvas-v5" aria-label={t("Editor da história")}><article className="writer-paper writer-paper-v5"><div className="writer-paper-head"><span>{t("CAPÍTULO")}{' '}{String(currentIndex + 1).padStart(2,'0')}</span><input value={chapterTitle} onChange={(event) => setChapterTitle(event.target.value)} placeholder={t("Título do capítulo (opcional)")} aria-label={t("Título do capítulo")} maxLength={180} /></div><EditorContent editor={editor} /><footer className="writer-paper-footer"><span>{wordCount.toLocaleString('pt-BR')} palavras · ~{readingMinutes} min</span><span>Archive Nova Writer Pro · Cloud</span></footer></article></section>
      </div>

      <nav className="writer-mobile-dock" aria-label={t("Ações do editor")}><button type="button" onClick={() => setWriterMode(writerMode === 'focus' ? 'write' : 'focus')}><span>◎</span><small>{t("Foco")}</small></button><button type="button" onClick={() => void addChapter()}><span>＋</span><small>{t("Capítulo")}</small></button><button type="button" onClick={() => void saveNow()}><span>✓</span><small>{t("Salvar")}</small></button><button type="button" onClick={() => setFindOpen(true)}><span>⌕</span><small>{t("Buscar")}</small></button></nav>
      {dragActive ? <div className="writer-drop-overlay"><div><span>⇧</span><strong>{t("Solte para importar")}</strong><p>{t("DOCX, PDF, TXT, Markdown, HTML ou RTF")}</p></div></div> : null}
      {importOpen ? <ImportDialog result={importResult} mode={importMode} loading={importLoading} error={importError} onModeChange={setImportMode} onApply={applyImport} onClose={() => { if (!importLoading){setImportOpen(false);setImportResult(null)} }} /> : null}
      {notice ? <div className="writer-toast writer-toast-v5" role="status">{notice}</div> : null}
      {confirmDialog}
      </main>
      <WriterExperienceDock draftId={draftId} viewer={viewer} beforeStructureChange={()=>saveFunctionRef.current()} onStructureChanged={acceptWorkspaceStructure} onOpenChapter={switchChapter} onOpenHeading={jumpToHeading} onInsertSnippet={insertSavedSnippet} suppressLauncher={findOpen}/>
    </>
  )
}
