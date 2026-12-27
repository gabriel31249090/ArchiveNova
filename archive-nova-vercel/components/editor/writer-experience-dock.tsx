'use client'

import {useUiLocale} from '@/components/shared/ui-locale'
import { reportClientIssue } from '@/lib/client-diagnostic'

import {materializeImportedImages} from './writer-import-images'
import type {ImportedImage} from '@/lib/writer-image-import'
import type {HeadingTarget} from '@/lib/writer-navigation'
import { MAX_IMPORT_FILE_BYTES, IMPORT_FILE_LIMIT_MESSAGE } from '@/lib/import-limits'

import { useCallback, useEffect, useMemo, useState, useRef, type DragEvent } from 'react'
import { createClient } from '@/lib/supabase/client'
import type {PrivateViewer} from '@/hooks/use-private-viewer'
import { WriterExperienceView } from '@/components/editor/writer-experience-view'
import type { CloudDraft, CloudDraftChapter } from '@/lib/cloud-drafts'
import {
  assetLabel,
  stageLabel,
  stripWriterHtml,
  writerStreak,
  type WriterAsset,
  type WriterAssetKind,
  type WriterDraftVersion,
  type WriterWorkspaceState,
} from '@/lib/writer-experience'

type Tab = 'overview' | 'chapters' | 'plan' | 'notes' | 'versions' | 'tools' | 'beta'

type SearchHit = { chapter_id: string; title: string; position: number; matches: number; skipped?:boolean }
type Consistency = {
  missing_titles?: Array<{ chapter_id: string; position: number }>
  short_chapters?: Array<{ chapter_id: string; position: number; word_count: number }>
  empty_chapters?: Array<{ chapter_id: string; position: number }>
  ready_without_target?: Array<{ chapter_id: string; position: number }>
  duplicate_titles?: Array<{ title: string; count: number }>
}

const EMPTY_STATE: WriterWorkspaceState = { assets: [], annotations: [], versions: [], activity: [], beta_invites: [], beta_feedback: [] }
const ASSET_KINDS: WriterAssetKind[] = ['CHARACTER', 'LOCATION', 'TIMELINE', 'NOTE', 'SNIPPET']

function pct(value: number, target: number) { return target > 0 ? Math.min(100, Math.round(value / target * 100)) : 0 }
function renderWordDiff(previousHtml: string, currentHtml: string) {
  const previous = stripWriterHtml(previousHtml).split(/\s+/u).filter(Boolean)
  const current = stripWriterHtml(currentHtml).split(/\s+/u).filter(Boolean)
  return current.map((word, index) => previous[index] === word ? <span key={`${index}-${word}`}>{word} </span> : <mark key={`${index}-${word}`}>{word} </mark>)
}

function dateTimeLocal(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function WriterExperienceDock({draftId,viewer,beforeStructureChange,onStructureChanged,onOpenChapter,onOpenHeading,onInsertSnippet,suppressLauncher}:{draftId:string;viewer:PrivateViewer;beforeStructureChange:()=>Promise<boolean>;onStructureChanged:(draft:CloudDraft)=>void;onOpenChapter:(id:string)=>Promise<boolean>;onOpenHeading:(id:string,target:HeadingTarget)=>Promise<boolean>;onInsertSnippet:(body:string)=>boolean;suppressLauncher?:boolean}) {
  const {locale}=useUiLocale()
  const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const supabase = useMemo(() => createClient(), [])
  const {authorize,isCurrent,id:viewerId}=viewer
  const request=useRef<AbortController|null>(null)
  useEffect(()=>()=>request.current?.abort(),[])
  const rpc=useCallback(async(name:string,args:Record<string,unknown>)=>{
    const token=await authorize()
    if(!token)return {data:null,error:{message:'SESSION_CHANGED'}}
    const result=await supabase.rpc(name,args).setHeader('Authorization','Bearer '+token)
    return isCurrent()?result:{data:null,error:{message:'SESSION_CHANGED'}}
  },[supabase,authorize,isCurrent])
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('overview')
  const [draft, setDraft] = useState<CloudDraft | null>(null)
  const [state, setState] = useState<WriterWorkspaceState>(EMPTY_STATE)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const structuralBusy=useRef(false)
  const [chapterView,setChapterView]=useState<'cards'|'list'|'outline'>('cards')
  const [selectedChapterId, setSelectedChapterId] = useState('')
  const [previewChapter, setPreviewChapter] = useState<CloudDraftChapter | null>(null)
  const [compareVersion, setCompareVersion] = useState<WriterDraftVersion | null>(null)

  const [assetKind, setAssetKind] = useState<WriterAssetKind>('CHARACTER')
  const [assetTitle, setAssetTitle] = useState('')
  const [assetBody, setAssetBody] = useState('')
  const [editingAsset, setEditingAsset] = useState<string | null>(null)

  const [noteBody, setNoteBody] = useState('')
  const [noteAnchor, setNoteAnchor] = useState('')
  const [find, setFindValue] = useState('')
  const queryRef=useRef('')
  const searchLock=useRef(false)
  const [searchBusy,setSearchBusy]=useState(false)
  const [searched,setSearched]=useState(false)
  function setFind(value:string){queryRef.current=value;setFindValue(value);setSearchHits([]);setSearched(false)}
  const [replaceWith, setReplaceValue] = useState('')
  const replaceRef=useRef('')
  function setReplaceWith(value:string){replaceRef.current=value;setReplaceValue(value)}
  const [searchHits, setSearchHits] = useState<SearchHit[]>([])
  const [consistency, setConsistency] = useState<Consistency | null>(null)
  const [betaLabel, setBetaLabel] = useState('Leitor beta')
  const [importing, setImporting] = useState(false)

  const load = useCallback(async () => {
    if(!isCurrent())return null
    setLoading(true)
    const [draftResult, workspaceResult] = await Promise.all([
      rpc('get_writer_draft', { target_draft: draftId }),
      rpc('writer_workspace_state', { target_draft: draftId }),
    ])
    if(!isCurrent())return null
    if (draftResult.error || !draftResult.data) {
      reportClientIssue('writer-dock-load')
      setNotice('Não foi possível carregar o Writer Workspace.')
      setLoading(false)
      return null
    }
    const nextDraft = draftResult.data as unknown as CloudDraft
    setDraft(nextDraft)
    setSelectedChapterId(current=>nextDraft.chapters.some(ch=>ch.id===current)?current:nextDraft.chapters[0]?.id||'')
    if (!workspaceResult.error && workspaceResult.data) setState(workspaceResult.data as unknown as WriterWorkspaceState)
    setLoading(false)
    return nextDraft
  }, [draftId,rpc,isCurrent])

  useEffect(() => { if(open)void load() }, [open,load])
  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(id)
  }, [notice])

  const selectedChapter = draft?.chapters.find((chapter) => chapter.id === selectedChapterId) || draft?.chapters[0]
  const totalWords = draft?.chapters.reduce((sum, chapter) => sum + Number(chapter.word_count || 0), 0) || 0
  const today = new Date().toISOString().slice(0, 10)
  const todayWords = state.activity.filter((row) => row.activity_date === today).reduce((sum, row) => sum + Number(row.words_added || 0), 0)
  const weekWords = state.activity.slice(-7).reduce((sum, row) => sum + Number(row.words_added || 0), 0)
  const streak = writerStreak(state.activity)

  async function saveGoals() {
    if (!draft) return
    setBusy(true)
    const { error } = await rpc('writer_update_goals', {
      target_draft: draftId,
      daily_goal: Number(draft.daily_word_goal || 0),
      weekly_goal: Number(draft.weekly_word_goal || 0),
      project_goal: draft.project_word_goal ? Number(draft.project_word_goal) : null,
    })
    setBusy(false)
    setNotice(error ? 'Não foi possível salvar as metas.' : 'Metas atualizadas.')
  }

  async function saveChapterMeta(chapter: CloudDraftChapter) {
    if(structuralBusy.current)return;structuralBusy.current=true;setBusy(true)
    try{
      if(!await beforeStructureChange()){setNotice('Aguarde a sincronização do texto antes de salvar o planejamento.');return}
      const { error } = await rpc('writer_update_chapter_meta', {
        target_chapter: chapter.id,next_stage: chapter.stage || 'DRAFT',next_synopsis: chapter.synopsis || '',
        next_pov: chapter.pov || '',next_target_words: chapter.target_words || null,next_scheduled_for: chapter.scheduled_for || null,
      })
      if(error){setNotice('Não foi possível salvar os dados do capítulo.');return}
      const updated=await load();if(updated)onStructureChanged(updated);setNotice('Capítulo organizado.')
    }finally{setBusy(false);structuralBusy.current=false}
  }

  function patchChapter(id: string, patch: Partial<CloudDraftChapter>) {
    setDraft((current) => current ? { ...current, chapters: current.chapters.map((chapter) => chapter.id === id ? { ...chapter, ...patch } : chapter) } : current)
  }

  async function reorder(draggedId: string, targetId: string) {
    if (!draft || draggedId === targetId||structuralBusy.current) return
    const original=draft.chapters.map(ch=>ch.id)
    const next=[...original],from=next.indexOf(draggedId),to=next.indexOf(targetId)
    if(from<0||to<0)return
    const [moved]=next.splice(from,1);next.splice(to,0,moved)
    structuralBusy.current=true;setBusy(true)
    try{
      if(!await beforeStructureChange()){setNotice('Aguarde a sincronização do texto antes de reorganizar.');return}
      const fresh=await load()
      if(!fresh||fresh.chapters.length!==original.length||fresh.chapters.some((ch,i)=>ch.id!==original[i])){
        if(fresh)onStructureChanged(fresh)
        setNotice('A ordem mudou em outro dispositivo. Confira o quadro e tente novamente.');return
      }
      const {error}=await rpc('reorder_writer_draft_chapters',{target_draft:draftId,ordered_chapter_ids:next})
      if(error){setNotice('Não foi possível reordenar os capítulos.');return}
      const updated=await load();if(updated)onStructureChanged(updated);setNotice('Ordem dos capítulos atualizada.')
    }finally{setBusy(false);structuralBusy.current=false}
  }
  async function openChapter(id:string){
    if(await onOpenChapter(id)){setSelectedChapterId(id);setOpen(false)}
    else setNotice('Sincronize o capítulo atual antes de abrir outro.')
  }

  async function openHeading(id:string,target:HeadingTarget){
    if(await onOpenHeading(id,target)){setSelectedChapterId(id);setOpen(false)}
    else setNotice('Não foi possível abrir esse título. Confira o capítulo e tente novamente.')
  }
  function insertSnippet(body:string){
    if(onInsertSnippet(body))setOpen(false)
    else setNotice('Abra o modo Escrever e escolha um trecho não vazio.')
  }

  async function saveAsset() {
    if (!assetTitle.trim()) { setNotice('Dê um título ao item.'); return }
    setBusy(true)
    const { error } = await rpc('writer_upsert_asset', {
      target_draft: draftId,
      asset_id: editingAsset,
      asset_kind: assetKind,
      asset_title: assetTitle.trim(),
      asset_body: assetBody,
      asset_metadata: {},
    })
    setBusy(false)
    if (error) { setNotice('Não foi possível salvar no planejamento.'); return }
    setAssetTitle(''); setAssetBody(''); setEditingAsset(null)
    setNotice('Planejamento salvo.')
    void load()
  }

  function editAsset(asset: WriterAsset) {
    setAssetKind(asset.kind); setAssetTitle(asset.title); setAssetBody(asset.body); setEditingAsset(asset.id)
  }

  async function deleteAsset(id: string) {
    const { error } = await rpc('writer_delete_asset', { asset_id: id })
    setNotice(error ? 'Não foi possível excluir.' : 'Item removido.')
    if (!error) void load()
  }

  async function addNote() {
    if (!noteBody.trim()) return
    const { error } = await rpc('writer_add_annotation', {
      target_draft: draftId,
      target_chapter: selectedChapter?.id || null,
      note_body: noteBody.trim(),
      note_anchor: noteAnchor.trim() || null,
    })
    if (error) { setNotice('Não foi possível salvar a nota.'); return }
    setNoteBody(''); setNoteAnchor(''); setNotice('Nota privada criada.'); void load()
  }

  async function toggleNote(id: string, resolved: boolean) {
    await rpc('writer_set_annotation_resolved', { note_id: id, next_resolved: resolved })
    void load()
  }

  async function snapshot() {
    if (!selectedChapter) return
    const { error } = await rpc('writer_create_snapshot', { target_chapter: selectedChapter.id })
    setNotice(error ? 'Não foi possível criar a versão.' : 'Versão manual criada.')
    if (!error) void load()
  }

  async function restoreVersion(id: string) {
    if (!window.confirm(tr('Restaurar esta versão? A versão atual será preservada no histórico.','Restore this version? The current version will be preserved in history.'))) return
    const { error } = await rpc('writer_restore_snapshot', { version_id: id })
    setNotice(error ? 'Não foi possível restaurar.' : 'Versão restaurada. Recarregando o editor…')
    if (!error) window.setTimeout(() => window.location.reload(), 700)
  }

  async function searchEverywhere() {
    if (!find||searchLock.current) return
    const query=find;searchLock.current=true;setSearchBusy(true);setSearched(false);setSearchHits([])
    try{
      if(!await beforeStructureChange()){setNotice('Sincronize o texto antes de buscar na obra.');return}
      if(queryRef.current!==query||!isCurrent())return
      const {data,error}=await rpc('writer_search_draft',{target_draft:draftId,search_text:query})
      if(queryRef.current!==query||!isCurrent())return
      if(error){setNotice(error.message.includes('WRITER_DRAFT_TOO_LARGE')?'Obra muito grande para busca global. Use a busca de cada capítulo.':'Busca global falhou.');return}
      setSearchHits(Array.isArray(data)?data as unknown as SearchHit[]:[]);setSearched(true)
    }finally{searchLock.current=false;setSearchBusy(false)}
  }

  async function replaceEverywhere(apply: boolean) {
    if (!find||searchLock.current) return
    const query=find,replacement=replaceWith;searchLock.current=true;setSearchBusy(true)
    try{
      if(!await beforeStructureChange()){setNotice('Sincronize o texto antes de substituir na obra.');return}
      if(!isCurrent())return
      if(queryRef.current!==query||replaceRef.current!==replacement){setNotice('Os termos mudaram. Tente novamente.');return}
      if(apply&&!window.confirm(tr(`Substituir “${query}” em todos os capítulos encontrados? Uma versão será criada antes da mudança.`,`Replace “${query}” in every matching chapter? A version will be saved before the change.`)))return
      const {data,error}=await rpc('writer_replace_draft',{target_draft:draftId,find_text:query,replacement_text:replacement,apply_changes:apply})
      if(error){setNotice(error.message.includes('WRITER_DRAFT_TOO_LARGE')?'Obra muito grande. Use a substituição por capítulo.':'Não foi possível executar a substituição.');return}
      const result=(data||{}) as Record<string,unknown>
      if(apply){setSearchHits([]);setSearched(false);const updated=await load();if(updated)onStructureChanged(updated)}
      const matches=Number(result.replacements||0),chapters=Number(result.chapters||0),skipped=Number(result.skipped||0)
      setNotice(tr(`${matches} ocorrência(s) em ${chapters} capítulo(s). ${skipped?skipped+' capítulo(s) não analisado(s); use a busca local.':''}${apply?' Substituição aplicada.':' Prévia.'}`,`${matches.toLocaleString(locale)} ${matches===1?'match':'matches'} in ${chapters.toLocaleString(locale)} ${chapters===1?'chapter':'chapters'}. ${skipped?skipped.toLocaleString(locale)+' chapter(s) not analyzed; use chapter search. ':''}${apply?'Replacement applied.':'Preview.'}`))
    }finally{searchLock.current=false;setSearchBusy(false)}
  }

  async function importAsChapters(file: File) {
    setImporting(true)
    try {
      if(!await beforeStructureChange())throw new Error('Sincronize o texto antes de importar capítulos.')
      if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(IMPORT_FILE_LIMIT_MESSAGE)
      if(!await authorize())throw new Error('Sua conta mudou.')
      request.current?.abort();const controller=new AbortController();request.current=controller
      const body = new FormData(); body.set('file', file)
      const response = await fetch('/api/import-document', { method: 'POST', body,signal:controller.signal })
      if(!isCurrent())return
      const imported = await response.json() as { html?: string; title?: string; error?: string;images?:ImportedImage[] }
      if (!response.ok || !imported.html) throw new Error(imported.error || 'Falha na importação')
      const result=await materializeImportedImages(imported.html,imported.images,{id:viewerId,isCurrent})
      const parser = new DOMParser()
      const doc = parser.parseFromString(result.html, 'text/html')
      const sections: Array<{ title: string; html: string }> = []
      let current = { title: imported.title || file.name.replace(/\.[^.]+$/, ''), html: '' }
      for (const node of Array.from(doc.body.childNodes)) {
        if (node instanceof HTMLElement && ['H1','H2'].includes(node.tagName)) {
          if (current.html.trim()) sections.push(current)
          current = { title: (node.textContent || '').trim() || `Capítulo ${sections.length + 1}`, html: '' }
        } else {
          current.html += node instanceof HTMLElement ? node.outerHTML : node.textContent || ''
        }
      }
      if (current.html.trim()) sections.push(current)
      if (!sections.length) sections.push({ title: imported.title || 'Capítulo importado', html: result.html })
      const { data, error } = await rpc('writer_import_chapters', { target_draft: draftId, imported_chapters: sections })
      if (error) throw error
      setNotice(`${Number(data || sections.length)} capítulo(s) importado(s). ${result.uploaded} imagem(ns) adicionada(s). ${result.skipped?result.skipped+' imagem(ns) não puderam ser salvas.':''}`)
      const updated=await load();if(updated)onStructureChanged(updated)
    } catch (error) {
      reportClientIssue('writer-dock-import'); setNotice('Não foi possível importar o documento como capítulos.')
    } finally { setImporting(false) }
  }

  async function runConsistency() {
    const { data, error } = await rpc('writer_consistency_report', { target_draft: draftId })
    if (error) { setNotice('Não foi possível analisar a consistência.'); return }
    setConsistency((data || {}) as Consistency)
  }

  async function createBetaInvite() {
    const { data, error } = await rpc('writer_create_beta_invite', { target_draft: draftId, invite_label: betaLabel, valid_days: 30 })
    if (error || !data) { setNotice('Não foi possível criar o convite.'); return }
    const token = String((data as Record<string, unknown>).token || '')
    const link = `${window.location.origin}/beta/${token}`
    try { await navigator.clipboard.writeText(link); setNotice('Link beta criado e copiado.') } catch { setNotice(`Link beta: ${link}`) }
    void load()
  }

  async function revokeBeta(id: string) {
    const { error } = await rpc('writer_revoke_beta_invite', { invite_id: id })
    setNotice(error ? 'Não foi possível revogar.' : 'Convite revogado.')
    if (!error) void load()
  }

  const consistencyCount = consistency ? Object.values(consistency).reduce((sum, value) => sum + (Array.isArray(value) ? value.length : 0), 0) : 0

  return <WriterExperienceView ctx={{ supabase, open, setOpen,suppressLauncher, tab, setTab, draft, setDraft, state, setState, loading, setLoading, notice, setNotice, busy, setBusy, chapterView,setChapterView,openChapter,openHeading,insertSnippet, selectedChapterId, setSelectedChapterId, previewChapter, setPreviewChapter, compareVersion, setCompareVersion, assetKind, setAssetKind, assetTitle, setAssetTitle, assetBody, setAssetBody, editingAsset, setEditingAsset, noteBody, setNoteBody, noteAnchor, setNoteAnchor, find, setFind, searchBusy, searched, replaceWith, setReplaceWith, searchHits, setSearchHits, consistency, setConsistency, betaLabel, setBetaLabel, importing, setImporting, load, selectedChapter, totalWords, today, todayWords, weekWords, streak, saveGoals, saveChapterMeta, patchChapter, reorder, saveAsset, editAsset, deleteAsset, addNote, toggleNote, snapshot, restoreVersion, searchEverywhere, replaceEverywhere, importAsChapters, runConsistency, createBetaInvite, revokeBeta, consistencyCount, ASSET_KINDS, assetLabel, stageLabel, pct, dateTimeLocal, stripWriterHtml, renderWordDiff }} />
}
