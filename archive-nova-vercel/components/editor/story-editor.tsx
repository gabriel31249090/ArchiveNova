'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { UiLanguageSwitch } from '@/components/shared/ui-locale'
import {NovaIcon} from '@/components/ui/nova-icon'

import { reportClientIssue } from '@/lib/client-diagnostic'
import { publicImportMessage } from '@/lib/public-import-error'
import {materializeImportedImages} from './writer-import-images'

import { MAX_IMPORT_FILE_BYTES, IMPORT_FILE_LIMIT_MESSAGE } from '@/lib/import-limits'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { DRAFT_STORAGE_KEY, sanitizeStoryHtml, type LocalWriterDraft } from '@/lib/writer-draft'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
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

export function StoryEditor() {
  const { t, translateKnownMessage, locale } = useUiLocale()

  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const fileInput = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [contentHtml, setContentHtml] = useState('<p></p>')
  const [wordCount, setWordCount] = useState(0)
  const [characterCount, setCharacterCount] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [hydratedDraft, setHydratedDraft] = useState(false)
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

  const extensions = useMemo(() => createArchiveEditorExtensions(), [])

  const editor = useEditor({
    extensions,
    content: '<p></p>',
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'story-editor-content story-editor-pro',
        spellcheck: 'true',
        'aria-label': t('Texto do capítulo'), role: 'textbox', 'aria-multiline': 'true',
      },
    },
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

  const saveDraftImmediately = useCallback(() => {
    if (!hydratedDraft) return
    try {
      const draft: LocalWriterDraft = {
        version: 1,
        title,
        chapterTitle,
        content: contentHtml,
        updatedAt: new Date().toISOString(),
      }
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
      const savedAt = new Date(draft.updatedAt)
      setLastSaved(savedAt)
      setSaveState('saved')
    } catch (error) {
      reportClientIssue('local-draft-save')
      setSaveState('error')
    }
  }, [chapterTitle, contentHtml, hydratedDraft, title])

  useEffect(() => {
    if (!editor || hydratedDraft) return
    try {
      const rawDraft = localStorage.getItem(DRAFT_STORAGE_KEY)
      if (rawDraft) {
        const draft = JSON.parse(rawDraft) as Partial<LocalWriterDraft>
        const savedContent = typeof draft.content === 'string' ? draft.content : '<p></p>'
        setTitle(typeof draft.title === 'string' ? draft.title : '')
        setChapterTitle(typeof draft.chapterTitle === 'string' ? draft.chapterTitle : '')
        setContentHtml(savedContent)
        editor.commands.setContent(sanitizeStoryHtml(savedContent), { emitUpdate: false })
        const text = editor.getText({ blockSeparator: '\n' })
        setWordCount(countWords(text))
        setCharacterCount(text.length)
        if (typeof draft.updatedAt === 'string') {
          const parsedDate = new Date(draft.updatedAt)
          if (!Number.isNaN(parsedDate.getTime())) setLastSaved(parsedDate)
        }
      }
    } catch (error) {
      reportClientIssue('local-draft-restore')
    } finally {
      setHydratedDraft(true)
      setSaveState('saved')
    }
  }, [editor, hydratedDraft])

  useEffect(() => {
    if (!hydratedDraft) return
    setSaveState('saving')
    const timer = window.setTimeout(saveDraftImmediately, 700)
    return () => window.clearTimeout(timer)
  }, [chapterTitle, contentHtml, hydratedDraft, saveDraftImmediately, title])

  useEffect(() => {
    const saveBeforeLeave = () => saveDraftImmediately()
    window.addEventListener('beforeunload', saveBeforeLeave)
    return () => window.removeEventListener('beforeunload', saveBeforeLeave)
  }, [saveDraftImmediately])

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => document.removeEventListener('fullscreenchange', updateFullscreen)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    editor?.setEditable(writerMode !== 'read')
  }, [editor, writerMode])

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveDraftImmediately()
        setNotice('Rascunho salvo neste navegador.')
      }
      if (mod && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFindOpen(true)
      }
      if (mod && event.key.toLowerCase() === 'k' && editor) {
        event.preventDefault()
        setLink(editor)
      }
      if (event.key === 'Escape' && writerMode !== 'write') setWriterMode('write')
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [editor, saveDraftImmediately, writerMode])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch (error) {
      reportClientIssue('local-editor-fullscreen')
    }
  }

  async function createNewDraft() {
    const hasContent = Boolean(title.trim() || chapterTitle.trim() || editor?.getText().trim())
    if (hasContent && !(await confirmAction({
      title: 'Criar um novo rascunho?',
      description: 'O rascunho local atual será apagado deste navegador.',
      confirmLabel: 'Criar novo rascunho',
      tone: 'danger',
    }))) return
    localStorage.removeItem(DRAFT_STORAGE_KEY)
    setTitle('')
    setChapterTitle('')
    setContentHtml('<p></p>')
    setWordCount(0)
    setCharacterCount(0)
    setLastSaved(null)
    editor?.commands.setContent('<p></p>', { emitUpdate: false })
    setSaveState('saved')
    setNotice('Novo rascunho criado.')
  }

  const processImport = useCallback(async (file: File) => {
    setImportOpen(true)
    setImportLoading(true)
    setImportError('')
    setImportResult(null)
    setImportMode('replace')
    try {
      if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(IMPORT_FILE_LIMIT_MESSAGE)
      const body = new FormData()
      body.set('file', file)
      const response = await fetch('/api/import-document', { method: 'POST', body })
      const data = await response.json() as ImportResult & { error?: string }
      if (!response.ok) { setImportError(publicImportMessage(data.error)); return }
      setImportResult(data)
    } catch (error) {
      setImportError(publicImportMessage(error))
    } finally {
      setImportLoading(false)
    }
  }, [])

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) await processImport(file)
  }

  async function applyImport() {
    if (!editor || !importResult || importingApply.current) return
    importingApply.current=true;setImportLoading(true);setImportError('')
    const original=editor.state.doc;
    try{
      const result=await materializeImportedImages(importResult.html,importResult.images)
      if(editor.isDestroyed||!editor.state.doc.eq(original))throw new Error('O editor mudou durante a importação. Nenhum texto foi substituído.')
      if (importMode === 'append') editor.chain().focus('end').insertContent('<hr>').insertContent(result.html).run()
      else editor.commands.setContent(sanitizeStoryHtml(result.html))
      if (!title.trim() && importResult.title) setTitle(importResult.title)
      setImportOpen(false);setImportResult(null)
      setNotice(importResult.name+' importado. '+(result.uploaded?result.uploaded+' imagem(ns) adicionada(s). ':'')+(result.skipped?result.skipped+' imagem(ns) não puderam ser salvas.':''))
    }catch(error){setImportError(publicImportMessage(error,true))}
    finally{importingApply.current=false;setImportLoading(false)}
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.files.length) return
    const file = event.dataTransfer.files[0]
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['docx', 'pdf', 'txt', 'md', 'markdown', 'html', 'htm', 'rtf', 'doc'].includes(extension || '')) return
    event.preventDefault()
    setDragActive(false)
    void processImport(file)
  }

  function saveNow() {
    saveDraftImmediately()
    setNotice('Rascunho salvo neste navegador.')
  }

  const saveLabel = saveState === 'saving' ? 'Salvando…' : saveState === 'error' ? 'Erro ao salvar' : formatSavedAt(lastSaved, locale)
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220))

  return (
    <main
      className={`writer-page writer-v5 mode-${writerMode} ${fullscreen ? 'is-fullscreen' : ''} ${dragActive ? 'drag-active' : ''}`}
      onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragActive(true) } }}
      onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragActive(false) }}
      onDrop={handleDrop}
    >
      <header className="writer-topbar writer-topbar-v5">
        <div className="writer-topbar-left">
          <Link className="writer-brand" href="/" aria-label={t("Archive Nova — voltar à página inicial")}><span aria-hidden="true">✦</span><strong>Archive Nova</strong></Link>
          <span className="writer-top-divider" />
          <div className="writer-document-meta">
            <input className="writer-document-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("Obra sem título")} aria-label={t("Título da obra")} maxLength={180} />
            <div className={`writer-save-state ${saveState}`}><span className="writer-save-dot" />{translateKnownMessage(saveLabel)}<small>{t("neste navegador")}</small></div>
          </div>
        </div>

        <div className="writer-mode-switch" aria-label={t("Modo do editor")}>
          <button className={writerMode === 'write' ? 'active' : ''} aria-pressed={writerMode === 'write'} type="button" onClick={() => setWriterMode('write')}><span>✎</span>{' '}{t("Escrever")}</button>
          <button className={writerMode === 'focus' ? 'active' : ''} aria-pressed={writerMode === 'focus'} type="button" onClick={() => setWriterMode('focus')}><span>◎</span>{' '}{t("Foco")}</button>
          <button className={writerMode === 'read' ? 'active' : ''} aria-pressed={writerMode === 'read'} type="button" onClick={() => setWriterMode('read')}><span>◉</span>{' '}{t("Leitura")}</button>
        </div>

        <div className="writer-topbar-actions"><UiLanguageSwitch/>
          <Link className="writer-nav-link" href="/explore">{t("Explorar")}</Link>
          <button className="writer-action-button subtle writer-desktop-action" type="button" onClick={() => void createNewDraft()}>{t("Novo")}</button>
          <button className="writer-action-button subtle writer-import-trigger" type="button" title={t("Importar documento")} aria-label={t("Importar documento")} aria-haspopup="dialog" onClick={event => {event.currentTarget.focus({preventScroll:true});fileInput.current?.click()}}><NovaIcon name="importDocument" size={18}/><span>{t("Importar")}</span></button>
          <input ref={fileInput} type="file" className="writer-hidden-input" accept={SUPPORTED_IMPORTS} onChange={importFile} />
          <button className="writer-action-button subtle writer-desktop-action" type="button" onClick={toggleFullscreen}>{fullscreen ? t('Sair da tela cheia') : t('Tela cheia')}</button>
          <button className="writer-action-button writer-desktop-action" type="button" onClick={saveNow}>{t("Salvar")}</button>
          <button
            className="writer-action-button primary"
            type="button"
            onClick={() => {
              saveDraftImmediately()
              if (!title.trim()) { setNotice('Dê um título à obra antes de seguir para a publicação.'); return }
              if (!editor?.getText().trim()) { setNotice('Escreva o primeiro capítulo antes de publicar.'); return }
              window.location.href = '/publish'
            }}
          >{t("Publicar")}</button>
        </div>
      </header>

      {writerMode !== 'read' ? (
        <div className="writer-toolbar-wrap writer-toolbar-wrap-v5"><EditorToolbar editor={editor} onOpenFind={() => setFindOpen(true)} /></div>
      ) : null}

      {findOpen && editor ? <FindReplacePanel editor={editor} onClose={() => setFindOpen(false)} /> : null}

      <div className="writer-workspace writer-workspace-v5">
        <aside className="writer-side-rail writer-side-rail-v5" aria-label={t("Informações do documento")}>
          <div className="writer-rail-card"><span className="writer-rail-label">{t("RASCUNHO")}</span><strong>{title.trim() || 'Sem título'}</strong><p>{t("Escreva primeiro. Fandoms, tags, classificação e resumo entram na publicação.")}</p></div>
          <div className="writer-rail-stats"><div><strong>{wordCount.toLocaleString('pt-BR')}</strong><span>{t("palavras")}</span></div><div><strong>{characterCount.toLocaleString('pt-BR')}</strong><span>{t("caracteres")}</span></div><div><strong>~{readingMinutes} min</strong><span>{t("de leitura")}</span></div></div>
          <div className="writer-rail-shortcuts"><span>{t("ATALHOS")}</span><p><kbd>Ctrl</kbd> + <kbd>S</kbd>{' '}{t("salvar")}</p><p><kbd>Ctrl</kbd> + <kbd>F</kbd>{' '}{t("localizar")}</p><p><kbd>Ctrl</kbd> + <kbd>K</kbd> link</p></div>
          <div className="writer-rail-note"><span>{t("Importação")}</span><p>{t("DOCX, PDF, TXT, Markdown, HTML e RTF. Você também pode arrastar um arquivo direto para esta tela.")}</p></div>
        </aside>

        <section className="writer-canvas writer-canvas-v5" aria-label={t("Editor da história")}>
          <article className="writer-paper writer-paper-v5">
            <div className="writer-paper-head"><span>{t("CAPÍTULO 01")}</span><input value={chapterTitle} onChange={(event) => setChapterTitle(event.target.value)} placeholder={t("Título do capítulo (opcional)")} aria-label={t("Título do capítulo")} maxLength={180} /></div>
            <EditorContent editor={editor} />
            <footer className="writer-paper-footer"><span>{wordCount.toLocaleString('pt-BR')} palavras · ~{readingMinutes} min</span><span>Archive Nova Writer Pro</span></footer>
          </article>
        </section>
      </div>

      <nav className="writer-mobile-dock" aria-label={t("Ações do editor")}>
        <button type="button" onClick={() => setWriterMode(writerMode === 'focus' ? 'write' : 'focus')}><span>◎</span><small>{t("Foco")}</small></button>
        <button type="button" aria-label={t("Importar documento")} aria-haspopup="dialog" onClick={event => {event.currentTarget.focus({preventScroll:true});fileInput.current?.click()}}><NovaIcon name="importDocument" size={17}/><small>{t("Importar")}</small></button>
        <button type="button" onClick={saveNow}><span>✓</span><small>{t("Salvar")}</small></button>
        <button type="button" onClick={() => setFindOpen(true)}><span>⌕</span><small>{t("Buscar")}</small></button>
      </nav>

      {dragActive ? <div className="writer-drop-overlay"><div><span>⇧</span><strong>{t("Solte para importar")}</strong><p>{t("DOCX, PDF, TXT, Markdown, HTML ou RTF")}</p></div></div> : null}
      {importOpen ? <ImportDialog result={importResult} mode={importMode} loading={importLoading} error={importError} onModeChange={setImportMode} onApply={applyImport} onClose={() => { if (!importLoading){setImportOpen(false);setImportResult(null)} }} /> : null}
      {notice ? <div className="writer-toast writer-toast-v5" role="status">{notice}</div> : null}
      {confirmDialog}
      </main>
  )
}
