'use client'

import { reportClientIssue } from '@/lib/client-diagnostic'
import { publicWorkError } from '@/lib/public-work-error'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { createClient } from '@/lib/supabase/client'
import { RichTextField } from '@/components/editor/rich-text-field'
import { TaxonomyPicker } from '@/components/taxonomy/taxonomy-picker'
import { sanitizeStoryHtml } from '@/lib/writer-draft'
import type { Chapter, WorkCardData } from '@/lib/types'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'
import { useNovaConfirm } from '@/components/ui/nova-confirm'

const manageEnglish: Record<string,string> = {
  "Não foi possível confirmar sua sessão.": "Could not confirm your session.",
  "Obra não encontrada ou sem permissão para gerenciá-la.": "Work not found or unavailable for management.",
  "Somente o autor pode gerenciar esta obra.": "Only the author can manage this work.",
  "Não foi possível carregar os capítulos desta obra.": "Could not load the chapters.",
  "O título da obra é obrigatório.": "A work title is required.",
  "A obra precisa ter pelo menos um fandom.": "At least one fandom is required.",
  "Escreva o conteúdo do novo capítulo.": "Write the new chapter content.",
  "Digite o título exato da obra para confirmar.": "Type the exact work title to confirm.",
  "Alterações da obra salvas.": "Work changes saved.",
  "Capítulo excluído.": "Chapter deleted.",
  "Ordem dos capítulos atualizada.": "Chapter order updated.",
  "Novo capítulo adicionado.": "New chapter added.",
  "Excluir esta obra?": "Delete this work?",
  "A obra será removida do ArchiveNova e deixará de aparecer para leitores.": "The work will be removed from Archive Nova and will no longer appear to readers.",
  "Comentários desse capítulo também serão excluídos. Essa ação não pode ser desfeita pela interface.": "Chapter comments will also be deleted. This cannot be undone here.",
  "Sua sessão precisa ser confirmada. Entre novamente antes de tentar.": "Confirm your session and sign in again before trying.",
  "Esta obra ou capítulo não está disponível para edição na sua conta.": "This work or chapter is not available to edit in your account.",
  "Informe um título de 1 a 300 caracteres.": "Use a title of 1–300 characters.",
  "A sinopse excede o limite de 20.000 caracteres.": "The summary exceeds 20,000 characters.",
  "Escolha uma classificação válida.": "Choose a valid rating.",
  "Escolha um status válido para a obra.": "Choose a valid work status.",
  "Escolha uma opção de visibilidade válida.": "Choose a valid visibility.",
  "O total previsto de capítulos deve ser maior que zero.": "Planned chapters must be greater than zero.",
  "Adicione pelo menos um fandom à obra.": "Add at least one fandom.",
  "Escolha um status válido para o capítulo.": "Choose a valid chapter status.",
  "Escreva o conteúdo do capítulo antes de salvar.": "Write the chapter content before saving.",
  "O título do capítulo deve ter até 300 caracteres.": "The chapter title must contain at most 300 characters.",
  "A lista de capítulos mudou. Atualize a página e tente reordenar.": "The chapter list changed. Refresh and try reordering again.",
  "Muitas alterações em pouco tempo. Aguarde e tente novamente.": "Too many changes. Wait and try again.",
  "Não foi possível salvar a obra. Revise os dados e tente novamente.": "Could not save the work. Review the details and retry.",
  "Não foi possível salvar o capítulo. Seu editor continua aberto.": "Could not save the chapter. Your editor remains open.",
  "Não foi possível excluir o capítulo. Tente novamente.": "Could not delete the chapter. Try again.",
  "Não foi possível reordenar os capítulos. A lista será atualizada.": "Could not reorder chapters. The list will refresh.",
  "Não foi possível adicionar o capítulo. Revise os dados e tente novamente.": "Could not add the chapter. Review the details and retry.",
  "Não foi possível excluir a obra. Tente novamente.": "Could not delete the work. Try again.",
  "Não foi possível concluir a alteração. Tente novamente.": "Could not complete the change. Try again."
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
    allow_contributions: Boolean(row.allow_contributions),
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
    scheduled_for: row.scheduled_for == null ? null : String(row.scheduled_for),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function chapterLabel(chapter: Chapter, locale = 'pt-BR') {
  return chapter.title?.trim() ||  `${locale === 'en' ? 'Chapter' : 'Capítulo'} ${chapter.chapter_number}`
}

export function WorkManager({ workId }: { workId: string }) {
  const {locale} = useUiLocale()
  const tr = (pt: string, en: string) => locale === 'en' ? en : pt
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const {ready,viewer}=usePrivateViewer(supabase,'manage-work:'+workId)
  if(!configured)return <main className="manage-page"><div className="manage-gate"><h1>{tr('Supabase não configurado.', 'Supabase is not configured.')}</h1></div></main>
  if(!ready)return <WorkLoading/>
  if(!supabase||!viewer)return <main className="manage-page"><div className="manage-gate"><p className="eyebrow">{tr('Gerenciamento', 'Management')}</p><h1>{tr('Entre para editar sua obra.', 'Sign in to edit your work.')}</h1><Link className="primary-button large" href={`/explore?auth=login&return=/works/${encodeURIComponent(workId)}/manage`}>{tr('Entrar', 'Sign in')}</Link></div></main>
  return <WorkSession key={workId+':'+viewer.epoch} workId={workId} supabase={supabase} viewer={viewer}/>
}
function WorkLoading(){const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt;return <main className="manage-page"><div className="manage-gate"><span className="publish-loader"/><h1>{tr('Carregando sua obra…', 'Loading your work…')}</h1></div></main>}
function WorkSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const {id:viewerId,authorize,isCurrent}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const router=useRouter()
  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const request=useRef<AbortController|null>(null),mutation=useRef(false),toast=useRef<number|undefined>(undefined)
  useEffect(()=>()=>{request.current?.abort();window.clearTimeout(toast.current)},[])

  const [work, setWork] = useState<WorkCardData | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [tab, setTab] = useState<'overview' | 'chapters' | 'danger'>('overview')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [rating, setRating] = useState('GENERAL')
  const [status, setStatus] = useState('ONGOING')
  const [visibility, setVisibility] = useState('PUBLIC')
  const [language, setLanguage] = useState('pt-BR')
  const [expected, setExpected] = useState('')
  const [allowComments, setAllowComments] = useState(true)
  const [fandoms, setFandoms] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [deleteConfirmation, setDeleteConfirmation] = useState('')

  const [newChapterOpen, setNewChapterOpen] = useState(false)
  const [newChapterTitle, setNewChapterTitle] = useState('')
  const [newChapterContent, setNewChapterContent] = useState('<p></p>')
  const [newChapterStatus, setNewChapterStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED')

  const load=useCallback(async()=>{
    if(!isCurrent())return
    request.current?.abort();const controller=new AbortController();request.current=controller
    const valid=()=>isCurrent()&&!controller.signal.aborted
    setLoading(true);setError('')
    const fail=(message:string)=>{if(valid()){setWork(null);setChapters([]);setError(message);setLoading(false)}}
    const token=await authorize()
    if(!valid())return
    if(!token){fail('Não foi possível confirmar sua sessão.');return}
    const workResponse=await supabase.from('public_work_cards').select('*').eq('id',workId).setHeader('Authorization','Bearer '+token).abortSignal(controller.signal).maybeSingle()
    if(!valid())return
    if(workResponse.error||!workResponse.data){fail('Obra não encontrada ou sem permissão para gerenciá-la.');return}
    const normalized=normalizeWork(workResponse.data as Record<string,unknown>)
    if(normalized.id!==workId||normalized.creator_id!==viewerId){fail('Somente o autor pode gerenciar esta obra.');return}
    // Do not even request chapter bodies until the work owner is verified.
    const chaptersResponse=await supabase.from('chapters').select('*').eq('work_id',workId).order('chapter_number',{ascending:true}).setHeader('Authorization','Bearer '+token).abortSignal(controller.signal)
    if(!valid())return
    if(chaptersResponse.error){fail('Não foi possível carregar os capítulos desta obra.');return}
    const normalizedChapters=((chaptersResponse.data||[]) as Record<string,unknown>[]).map(normalizeChapter).filter(ch=>ch.work_id===workId)
    setWork(normalized)
    setChapters(normalizedChapters)
    setTitle(normalized.title)
    setSummary(normalized.summary)
    setRating(normalized.rating)
    setStatus(normalized.status)
    setVisibility(normalized.visibility)
    setLanguage(normalized.language)
    setExpected(normalized.expected_chapters ? String(normalized.expected_chapters) : '')
    setAllowComments(normalized.allow_comments)
    setFandoms(normalized.fandoms)
    setTags(normalized.tags)
    setLoading(false)
    return true
  },[supabase,workId,viewerId,authorize,isCurrent])

  useEffect(()=>{void load();return()=>request.current?.abort()},[load])

  const notify = (value: string) => {
    if(!isCurrent())return
    setMessage(value)
    window.clearTimeout(toast.current)
    toast.current=window.setTimeout(() => setMessage((current) => current === value ? '' : current), 3200)
  }

  async function write(name:string,args:Record<string,unknown>){
    if(mutation.current||!isCurrent())return {data:null,error:{message:'SESSION_CHANGED'}}
    mutation.current=true;setBusy(true)
    try{return await rpc(name,args)}
    finally{mutation.current=false;if(isCurrent())setBusy(false)}
  }

  async function saveOverview() {
    if (!isCurrent()||mutation.current||!work) return
    if (!title.trim()) return setError('O título da obra é obrigatório.')
    if (!fandoms.length) return setError('A obra precisa ter pelo menos um fandom.')

    setBusy(true)
    setError('')
    const { error: updateError } = await write('update_work', {
      target_work: work.id,
      work_title: title.trim(),
      work_summary: summary.trim(),
      work_rating: rating,
      work_status: status,
      work_visibility: visibility,
      fandom_names: fandoms,
      tag_names: tags,
      expected_chapter_count: expected ? Number(expected) : null,
      work_language: language,
      allow_comments_input: allowComments,
    })
    if(!isCurrent())return
    setBusy(false)

    if (updateError) {
      reportClientIssue('work-update')
      setError(publicWorkError(updateError,'work_update'))
      return
    }
    await load()
    notify('Alterações da obra salvas.')
  }

  async function saveChapter(chapter: Chapter) {
    if (!isCurrent()||mutation.current) return
    setBusy(true)
    setError('')
    const { error: updateError } = await write('update_chapter', {
      target_chapter: chapter.id,
      chapter_title: chapter.title || null,
      chapter_content: sanitizeStoryHtml(chapter.content),
      chapter_status: chapter.status,
      notes_before_input: chapter.notes_before || null,
      notes_after_input: chapter.notes_after || null,
    })
    if(!isCurrent())return
    setBusy(false)
    if (updateError) {
      reportClientIssue('chapter-update')
      setError(publicWorkError(updateError,'chapter_update'))
      return
    }
    await load()
    notify(`${chapterLabel(chapter, locale)} ${tr('salvo.','saved.')}`)
  }

  async function removeChapter(chapter: Chapter) {
    if (!isCurrent()||mutation.current) return
    if (!(await confirmAction({
      title: `${tr('Excluir','Delete')} “${chapterLabel(chapter, locale)}”?`,
      description: tr('Comentários desse capítulo também serão excluídos. Essa ação não pode ser desfeita pela interface.', 'Chapter comments will also be deleted. This cannot be undone here.'),
      confirmLabel: tr('Excluir capítulo', 'Delete chapter'),
      tone: 'danger',
    }))||!isCurrent()||mutation.current)return
    setBusy(true)
    setError('')
    const { error: deleteError } = await write('delete_chapter', { target_chapter: chapter.id })
    if(!isCurrent())return
    setBusy(false)
    if (deleteError) {
      reportClientIssue('chapter-delete')
      setError(publicWorkError(deleteError,'chapter_delete'))
      return
    }
    await load()
    notify('Capítulo excluído.')
  }

  async function moveChapter(index: number, direction: -1 | 1) {
    if (!isCurrent()||mutation.current||!work) return
    const target = index + direction
    if (target < 0 || target >= chapters.length) return
    const next = [...chapters]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setChapters(next.map((chapter, idx) => ({ ...chapter, chapter_number: idx + 1 })))

    const { error: reorderError } = await write('reorder_chapters', {
      target_work: work.id,
      ordered_chapter_ids: next.map((chapter) => chapter.id),
    })
    if(!isCurrent())return
    if (reorderError) {
      reportClientIssue('chapter-reorder')
      const failure=publicWorkError(reorderError,'chapter_reorder')
      // Reload the authoritative order before presenting the failure. The old
      // order was restored silently because load() immediately cleared error.
      if(await load()&&isCurrent())setError(failure)
      return
    }
    notify('Ordem dos capítulos atualizada.')
  }

  async function addChapter() {
    if (!isCurrent()||mutation.current||!work) return
    const plain = newChapterContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!plain) return setError('Escreva o conteúdo do novo capítulo.')

    setBusy(true)
    setError('')
    const { error: chapterError } = await write('add_chapter', {
      target_work: work.id,
      chapter_title: newChapterTitle.trim() || null,
      chapter_content: sanitizeStoryHtml(newChapterContent),
      publish_now: newChapterStatus === 'PUBLISHED',
    })
    if(!isCurrent())return
    setBusy(false)
    if (chapterError) {
      reportClientIssue('chapter-add')
      setError(publicWorkError(chapterError,'chapter_add'))
      return
    }
    setNewChapterTitle('')
    setNewChapterContent('<p></p>')
    setNewChapterStatus('PUBLISHED')
    setNewChapterOpen(false)
    await load()
    notify('Novo capítulo adicionado.')
  }

  async function removeWork() {
    if (!isCurrent()||mutation.current||!work) return
    if (deleteConfirmation !== work.title) return setError('Digite o título exato da obra para confirmar.')
    if (!(await confirmAction({
      title: tr('Excluir esta obra?', 'Delete this work?'),
      description: tr('A obra será removida do ArchiveNova e deixará de aparecer para leitores.', 'The work will be removed from Archive Nova and will no longer appear to readers.'),
      confirmLabel: tr('Excluir obra', 'Delete work'),
      tone: 'danger',
    }))||!isCurrent()||mutation.current)return
    setBusy(true)
    const { error: deleteError } = await write('delete_work', { target_work: work.id })
    if(!isCurrent())return
    setBusy(false)
    if (deleteError) {
      reportClientIssue('work-delete')
      setError(publicWorkError(deleteError,'work_delete'))
      return
    }
    if(isCurrent())router.push('/explore')
  }

  const updateChapterLocal = (id: string, patch: Partial<Chapter>) => {
    setChapters((current) => current.map((chapter) => chapter.id === id ? { ...chapter, ...patch } : chapter))
  }

  if(loading)return <WorkLoading/>
  if (!work) return <main className="manage-page"><div className="manage-gate"><p className="eyebrow">{tr('Gerenciamento', 'Management')}</p><h1>{(locale === 'en' ? manageEnglish[error] || error : error) || tr('Obra não encontrada.', 'Work not found.')}</h1><Link className="ghost-button large" href="/explore">{tr('Voltar', 'Back')}</Link></div></main>

  return (
    <main className="manage-page">
      <header className="manage-topbar">
        <Link className="publish-brand" href="/"><span>✦</span><strong>Archive Nova</strong></Link>
        <div className="manage-breadcrumb"><Link href="/dashboard">Creator Studio</Link><b>/</b><strong>{work.title}</strong></div>
        <div className="manage-top-actions" aria-label={tr('Ferramentas da obra','Work tools')}><Link href={`/works/${work.id}`}>{tr('Ver obra', 'View work')}</Link>{process.env.NEXT_PUBLIC_NOVA_WORK_COVERS==='true'?<Link href={'/cover-studio?work='+encodeURIComponent(work.id)}>{tr('Capa da obra', 'Book cover')}</Link>:null}<Link href={`/works/${work.id}/versions`}>{tr('Versões', 'Versions')}</Link><Link href={`/works/${work.id}/schedule`}>{tr('Agendar', 'Schedule')}</Link><Link href={`/works/${work.id}/export`}>{tr('Exportar', 'Export')}</Link><Link className="nova-inline-icon" href={`/works/${work.id}/contribute`}><NovaIcon name="branch" size={16} />{tr('Colaboração', 'Collaboration')}</Link><Link className="primary-button nova-button-with-icon" href="/write"><NovaIcon name="write" size={16} />{tr('Escrever', 'Write')}</Link><UiLanguageSwitch /></div>
      </header>

      <div className="manage-shell">
        <aside className="manage-sidebar">
          <div className="manage-work-heading"><span className="rating-badge">{work.rating === 'GENERAL' ? 'G' : work.rating === 'TEEN' ? 'T' : work.rating === 'MATURE' ? 'M' : work.rating === 'EXPLICIT' ? 'E' : '?'}</span><div><strong>{work.title}</strong><small>{work.chapter_count} {tr('cap.', 'ch.')} · {work.word_count.toLocaleString(locale)} {tr('palavras', 'words')}</small></div></div>
          <nav aria-label={tr('Seções da obra','Work sections')}>
            <button className={tab === 'overview' ? 'active' : ''} aria-pressed={tab === 'overview'} onClick={() => { setTab('overview'); setError('') }}><span>⌘</span><div><strong>{tr('Visão geral', 'Overview')}</strong><small>{tr('Metadados e publicação', 'Metadata and publishing')}</small></div></button>
            <button className={tab === 'chapters' ? 'active' : ''} aria-pressed={tab === 'chapters'} onClick={() => { setTab('chapters'); setError('') }}><span><NovaIcon name="book" size={18} /></span><div><strong>{tr('Capítulos', 'Chapters')}</strong><small>{tr('Editar, ordenar e excluir', 'Edit, order and delete')}</small></div></button>
            <button className={tab === 'danger' ? 'active danger' : 'danger'} aria-pressed={tab === 'danger'} onClick={() => { setTab('danger'); setError('') }}><span><NovaIcon name="warning" size={18} /></span><div><strong>{tr('Zona de perigo', 'Danger zone')}</strong><small>{tr('Excluir obra', 'Delete work')}</small></div></button>
          </nav>
          <div className="manage-stats"><div><strong>{work.hits_count.toLocaleString(locale)}</strong><span>{tr('leituras', 'reads')}</span></div><div><strong>{work.kudos_count.toLocaleString(locale)}</strong><span>kudos</span></div><div><strong>{work.bookmarks_count.toLocaleString(locale)}</strong><span>{tr('salvos', 'bookmarks')}</span></div><div><strong>{work.comments_count.toLocaleString(locale)}</strong><span>{tr('comentários', 'comments')}</span></div></div>
        </aside>

        <section className="manage-content">
          {tab === 'overview' ? (
            <div className="manage-section">
              <div className="manage-section-head"><div><p className="eyebrow">{tr('Obra', 'Work')}</p><h1>{tr('Editar informações', 'Edit information')}</h1><p>{tr('Tudo aqui pode ser atualizado mesmo depois da publicação.', 'Update work details even after publishing.')}</p></div><button className="primary-button" disabled={busy} onClick={saveOverview}>{busy ? tr('Salvando…', 'Saving…') : tr('Salvar alterações', 'Save changes')}</button></div>
              <div className="manage-card manage-form-grid">
                <label className="span-2">{tr('Título', 'Title')}<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} /></label>
                <label className="span-2">{tr('Resumo', 'Summary')}<textarea value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={20000} rows={7} /></label>
                <label>{tr('Classificação', 'Rating')}<select value={rating} onChange={(event) => setRating(event.target.value)}><option value="GENERAL">{tr('Livre', 'General')}</option><option value="TEEN">Teen</option><option value="MATURE">Mature</option><option value="EXPLICIT">Explicit</option><option value="NOT_RATED">{tr('Não classificada', 'Not rated')}</option></select></label>
                <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="ONGOING">{tr('Em andamento', 'Ongoing')}</option><option value="COMPLETE">{tr('Concluída', 'Complete')}</option><option value="HIATUS">{tr('Em hiato', 'On hiatus')}</option><option value="DRAFT">{tr('Rascunho privado', 'Private draft')}</option></select></label>
                <label>{tr('Visibilidade', 'Visibility')}<select value={visibility} onChange={(event) => setVisibility(event.target.value)}><option value="PUBLIC">{tr('Pública', 'Public')}</option><option value="REGISTERED">{tr('Somente usuários', 'Registered users')}</option><option value="UNLISTED">{tr('Não listada', 'Unlisted')}</option><option value="PRIVATE">{tr('Privada', 'Private')}</option></select></label>
                <label>{tr('Capítulos planejados', 'Planned chapters')}<input value={expected} onChange={(event) => setExpected(event.target.value)} type="number" min="1" placeholder={tr('Opcional', 'Optional')} /></label>
                <label>{tr('Idioma', 'Language')}<select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="pt-BR">Português (Brasil)</option><option value="en">English</option><option value="es">Español</option></select></label>
                <label className="manage-check"><input type="checkbox" checked={allowComments} onChange={(event) => setAllowComments(event.target.checked)} /><span><strong>{tr('Comentários', 'Comments')}</strong><small>{tr('Permitir comentários nos capítulos.', 'Allow chapter comments.')}</small></span></label>
              </div>
              <div className="manage-card manage-collab-shortcut"><div><p className="eyebrow">{tr('Colaboração', 'Collaboration')}</p><h2>{tr('Contribuições da comunidade', 'Community contributions')}</h2><p>{work.allow_contributions ? tr('Esta obra está aberta para propostas de capítulos e edições.', 'This work accepts chapter and editing proposals.') : tr('As contribuições estão fechadas no momento.', 'Contributions are currently closed.')}</p></div><Link className="secondary-button" href={`/works/${work.id}/contribute`}>{tr('Gerenciar contribuições →', 'Manage contributions →')}</Link></div>
              <div className="manage-card manage-taxonomy"><TaxonomyPicker kind="fandoms" label="Fandoms" values={fandoms} onChange={setFandoms} required placeholder={tr('Adicionar fandom', 'Add fandom')} /><TaxonomyPicker kind="tags" label="Tags" values={tags} onChange={setTags} placeholder={tr('Adicionar tag', 'Add tag')} /></div>
            </div>
          ) : null}

          {tab === 'chapters' ? (
            <div className="manage-section">
              <div className="manage-section-head"><div><p className="eyebrow">{tr('Estrutura', 'Structure')}</p><h1>{tr('Capítulos', 'Chapters')}</h1><p>{tr('Edite o texto publicado, altere o status, reordene ou remova capítulos.', 'Edit chapter text, change status, reorder or remove chapters.')}</p></div><button className="primary-button" onClick={() => setNewChapterOpen((value) => !value)}>{tr('＋ Novo capítulo', '+ New chapter')}</button></div>

              {newChapterOpen ? <div className="manage-card new-chapter-card"><div className="chapter-editor-head"><div><span>{tr('NOVO', 'NEW')}</span><input aria-label={tr('Título do novo capítulo','New chapter title')} value={newChapterTitle} onChange={(event) => setNewChapterTitle(event.target.value)} placeholder={tr('Título do capítulo (opcional)', 'Chapter title (optional)')} maxLength={300} /></div><select aria-label={tr('Status do novo capítulo','New chapter status')} value={newChapterStatus} onChange={(event) => setNewChapterStatus(event.target.value as 'PUBLISHED' | 'DRAFT')}><option value="PUBLISHED">{tr('Publicar agora', 'Publish now')}</option><option value="DRAFT">{tr('Salvar como rascunho', 'Save as draft')}</option></select></div><RichTextField value={newChapterContent} onChange={setNewChapterContent} placeholder={tr('Escreva o novo capítulo…', 'Write the new chapter…')} minHeight={360} /><div className="chapter-card-actions"><button className="ghost-button" onClick={() => setNewChapterOpen(false)}>{tr('Cancelar', 'Cancel')}</button><button className="primary-button" disabled={busy} onClick={addChapter}>{tr('Adicionar capítulo', 'Add chapter')}</button></div></div> : null}

              <div className="chapter-manager-list">
                {chapters.length ? chapters.map((chapter, index) => (
                  <details className="chapter-manager-card" key={chapter.id} open={index === 0}>
                    <summary>
                      <div className="chapter-order"><strong>{String(chapter.chapter_number).padStart(2, '0')}</strong><div><b>{chapterLabel(chapter, locale)}</b><small>{chapter.word_count.toLocaleString(locale)} {tr('palavras', 'words')} · {chapter.status === 'PUBLISHED' ? tr('Publicado', 'Published') : chapter.status === 'SCHEDULED' ? tr('Agendado', 'Scheduled') : tr('Rascunho', 'Draft')}</small></div></div>
                      <div className="chapter-order-actions" onClick={(event) => event.preventDefault()}><button type="button" disabled={index === 0 || busy} aria-label={tr('Mover capítulo para cima','Move chapter up')} title={tr('Mover capítulo para cima','Move chapter up')} onClick={() => void moveChapter(index, -1)}>↑</button><button type="button" disabled={index === chapters.length - 1 || busy} aria-label={tr('Mover capítulo para baixo','Move chapter down')} title={tr('Mover capítulo para baixo','Move chapter down')} onClick={() => void moveChapter(index, 1)}>↓</button></div>
                    </summary>
                    <div className="chapter-manager-body">
                      <div className="manage-form-grid compact">
                        <label className="span-2">{tr('Título', 'Title')}<input value={chapter.title || ''} onChange={(event) => updateChapterLocal(chapter.id, { title: event.target.value })} maxLength={300} placeholder={`${tr('Capítulo','Chapter')} ${chapter.chapter_number}`} /></label>
                        <label>Status<select value={chapter.status} onChange={(event) => updateChapterLocal(chapter.id, { status: event.target.value as Chapter['status'] })}><option value="PUBLISHED">{tr('Publicado', 'Published')}</option><option value="SCHEDULED" disabled>{tr('Agendado', 'Scheduled')}</option><option value="DRAFT">{tr('Rascunho', 'Draft')}</option></select></label>
                        <label>{tr('Nota antes do capítulo', 'Note before chapter')}<textarea value={chapter.notes_before || ''} onChange={(event) => updateChapterLocal(chapter.id, { notes_before: event.target.value })} rows={3} /></label>
                        <label>{tr('Nota depois do capítulo', 'Note after chapter')}<textarea value={chapter.notes_after || ''} onChange={(event) => updateChapterLocal(chapter.id, { notes_after: event.target.value })} rows={3} /></label>
                      </div>
                      <RichTextField value={chapter.content} onChange={(content) => updateChapterLocal(chapter.id, { content })} placeholder={tr('Conteúdo do capítulo…', 'Chapter content…')} minHeight={440} />
                      <div className="chapter-card-actions"><button className="danger-button" disabled={busy} onClick={() => void removeChapter(chapter)}>{tr('Excluir capítulo', 'Delete chapter')}</button><button className="primary-button" disabled={busy} onClick={() => void saveChapter(chapter)}>{tr('Salvar capítulo', 'Save chapter')}</button></div>
                    </div>
                  </details>
                )) : <div className="manage-empty"><span><NovaIcon name="book" size={28} /></span><h2>{tr('Nenhum capítulo', 'No chapters')}</h2><p>{tr('Adicione o primeiro capítulo para continuar a obra.', 'Add your first chapter to continue the work.')}</p></div>}
              </div>
            </div>
          ) : null}

          {tab === 'danger' ? (
            <div className="manage-section danger-section">
              <div className="manage-section-head"><div><p className="eyebrow">{tr('Zona de perigo', 'Danger zone')}</p><h1>{tr('Excluir obra', 'Delete work')}</h1><p>{tr('Esta ação retira a obra do ArchiveNova e não pode ser desfeita pela interface.', 'This removes the work from Archive Nova and cannot be undone here.')}</p></div></div>
              <div className="danger-zone-card"><span><NovaIcon name="warning" size={28} /></span><div><h2>{tr('Excluir', 'Delete')} “{work.title}”</h2><p>{tr('A obra deixa de aparecer para leitores imediatamente. Digite o título exato abaixo para liberar o botão.', 'The work stops appearing to readers immediately. Type its exact title to enable deletion.')}</p><label>{tr('Digite', 'Type')} <strong>{work.title}</strong><input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} /></label><button className="danger-button large" disabled={busy || deleteConfirmation !== work.title} onClick={removeWork}>{busy ? tr('Excluindo…', 'Deleting…') : tr('Excluir obra', 'Delete work')}</button></div></div>
            </div>
          ) : null}

          {error ? <div className="manage-alert error" role="alert">{locale === 'en' ? manageEnglish[error] || error : error}</div> : null}
          {message ? <div className="manage-alert success" role="status">{locale === 'en' ? manageEnglish[message] || message : message}</div> : null}
          {confirmDialog}
        </section>
      </div>
    </main>
  )
}
