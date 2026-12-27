'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { usePrivateViewer, type PrivateViewer } from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'
import { NOVA_COMPANION_ENABLED, NovaCompanionPoster } from '@/components/shared/nova-static-companion'
import { RootCommunityLink } from '@/components/shared/root-community-link'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useNovaConfirm } from '@/components/ui/nova-confirm'

type FAQ = { id: string; category: string; question: string; answer: string; position: number; published?: boolean }

const normalizeFaqSearch = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim()

type FAQDraft = { category: string; question: string; answer: string; position: string; published: boolean }
type Visibility = 'all' | 'published' | 'draft'
type AdminMessage = 'required' | 'position' | 'saveError' | 'saved' | 'created' | 'removeError' | 'removed' | 'visibilityError' | 'visibilityChanged' | 'session'
const adminCopy: Record<AdminMessage, [string,string]> = {
  required: ['Categoria, pergunta e resposta são obrigatórias.', 'Category, question and answer are required.'],
  position: ['Informe uma posição inteira válida.', 'Enter a valid whole-number position.'],
  saveError: ['Não foi possível salvar. Seu rascunho foi mantido.', 'Could not save. Your draft has been kept.'],
  saved: ['Pergunta atualizada.', 'Question updated.'],
  created: ['Pergunta criada.', 'Question created.'],
  removeError: ['Não foi possível excluir a pergunta.', 'Could not delete the question.'],
  removed: ['Pergunta excluída.', 'Question deleted.'],
  visibilityError: ['Não foi possível alterar a visibilidade.', 'Could not change visibility.'],
  visibilityChanged: ['Visibilidade atualizada.', 'Visibility updated.'],
  session: ['Não foi possível verificar o acesso administrativo. Atualize a página.', 'Could not verify administrator access. Refresh the page.'],
}
const emptyDraft = (position: number): FAQDraft => ({category: '', question: '', answer: '', position: String(position), published: false})
const fromFAQ = (item: FAQ): FAQDraft => ({category:item.category,question:item.question,answer:item.answer,position:String(item.position),published:item.published!==false})

export function FAQPage() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const {ready,viewer}=usePrivateViewer(supabase,'faq')
  return <FAQSession key={viewer?.epoch??'public'} supabase={supabase} viewer={viewer} ready={ready} />
}
function FAQSession({supabase,viewer,ready}:{supabase:ReturnType<typeof createClient>|null;viewer:PrivateViewer|null;ready:boolean}) {
  const { t, locale } = useUiLocale()
  const en = locale === 'en'
  const tr = (pt:string,eng:string)=>en?eng:pt
  const searchInput = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLElement>(null), listHeading=useRef<HTMLHeadingElement>(null)
  const jumpTo = (node:HTMLElement|null)=>{node?.focus({preventScroll:true});node?.scrollIntoView({block:'start',behavior:'auto'})}
  const clearSearch = () => { setQuery(''); searchInput.current?.focus() }
  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const [items, setItems] = useState<FAQ[]>([])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [isStaff, setIsStaff] = useState(false)
  const [adminMessage, setAdminMessage] = useState<AdminMessage|null>(null)
  const [editing, setEditing] = useState<string>('new')
  const [drafts,setDrafts]=useState<Record<string,FAQDraft>>({})
  const [filter,setFilter]=useState<Visibility>('all')
  const [busy,setBusy]=useState(false)
  const pending=useRef(false), requestVersion=useRef(0)
  const currentViewer=viewer?.isCurrent, authorize=viewer?.authorize, viewerId=viewer?.id
  const load = useCallback(async () => {
    if (!ready) return
    const version=++requestVersion.current
    const current=()=>version===requestVersion.current&&(!currentViewer||currentViewer())
    setLoading(true)
    setLoadError(false)
    if (!supabase) { setLoadError(true); setLoading(false); return }
    let confirmedStaff=false
    try {
      let token:string|null=null
      if (viewerId && authorize) {
        token=await authorize()
        if (!current()) return
        if(!token) throw Error('SESSION_UNAVAILABLE')
        const { data: profile,error:profileError } = await supabase.from('profiles').select('role').eq('id', viewerId).setHeader('Authorization','Bearer '+token).maybeSingle()
        if (!current()) return
        if(profileError)throw profileError
        confirmedStaff = profile?.role === 'ADMIN'
      }
      setIsStaff(confirmedStaff)
      if(!confirmedStaff){setDrafts({});setEditing('new');setFilter('all');setAdminMessage(null)}
      let request = supabase.from('faq_items').select('id,category,question,answer,position,published').order('position')
      if(token)request=request.setHeader('Authorization','Bearer '+token)
      const { data, error } = confirmedStaff ? await request : await request.eq('published', true)
      if (!current()) return
      if (error) throw error
      setItems((data || []) as FAQ[])
    } catch {
      if (!current()) return
      reportClientIssue('faq-load')
      setIsStaff(confirmedStaff)
      setItems([])
      setLoadError(true)
    } finally { if(current())setLoading(false) }
  },[ready,supabase,viewerId,authorize,currentViewer])
  useEffect(() => { void load();return()=>{++requestVersion.current} }, [load])
  useEffect(()=>{
    if(!viewerId)return
    const focus=()=>{if(!pending.current)void load()}
    window.addEventListener('focus',focus)
    return()=>window.removeEventListener('focus',focus)
  },[load,viewerId])

  const words = normalizeFaqSearch(query).split(/\s+/).filter(Boolean)
  const visibleItems=items.filter(item=>item.published!==false||isStaff)
  const filtered = visibleItems.filter(item=>!isStaff||filter==='all'||(filter==='draft'?item.published===false:item.published!==false)).filter((item) => {
    const text = normalizeFaqSearch(`${item.category} ${item.question} ${item.answer}`)
    return words.every(word => text.includes(word))
  })
  const categories = [...new Set(filtered.map(item=>item.category))]
  // Preserve established public topic fragments; disambiguate only collisions.
  const anchors=new Map<string,string>(),usedAnchors=new Set<string>()
  for(const category of new Set(visibleItems.map(item=>item.category))){
    const base='faq-'+category.replace(/\s+/g,'-').toLowerCase()
    let anchor=base,suffix=2
    while(usedAnchors.has(anchor))anchor=base+'-'+suffix++
    usedAnchors.add(anchor);anchors.set(category,anchor)
  }
  const categoryAnchor=(category:string)=>anchors.get(category)??'faq'

  const nextPosition=items.reduce((max,item)=>Math.max(max,item.position),0)+10
  const editedItem=items.find(item=>item.id===editing)
  const draft=drafts[editing]??(editedItem?fromFAQ(editedItem):emptyDraft(nextPosition))
  const changeDraft=(patch:Partial<FAQDraft>)=>setDrafts(current=>({...current,[editing]:{...draft,...patch}}))
  const editItem=(item:FAQ)=>{
    if(pending.current)return
    setEditing(item.id)
    setDrafts(current=>current[item.id]?current:{...current,[item.id]:fromFAQ(item)})
    setAdminMessage(null)
    jumpTo(editor.current)
  }
  const newItem=()=>{
    if(pending.current)return
    setEditing('new');setAdminMessage(null);jumpTo(editor.current)
  }
  const forgetDraft=(key:string)=>setDrafts(current=>{const next={...current};delete next[key];return next})

  async function adminToken() {
    if(!supabase||!isStaff||!authorize||!currentViewer?.())return null
    const token=await authorize()
    return currentViewer() ? token : null
  }
  async function saveFAQ(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isStaff || pending.current) return
    const payload = { category:draft.category.trim(), question:draft.question.trim(), answer:draft.answer.trim(), position:Number(draft.position), published:draft.published }
    if (!payload.category||!payload.question || !payload.answer) { setAdminMessage('required'); return }
    if(!draft.position.trim()||!Number.isInteger(payload.position)||payload.position < -2147483648||payload.position > 2147483647){setAdminMessage('position');return}
    const key=editing
    pending.current=true;setBusy(true);setAdminMessage(null)
    try{
      const token=await adminToken()
      if(!token){if(currentViewer?.())setAdminMessage('session');return}
      const result = key!=='new'
        ? await supabase.from('faq_items').update(payload).eq('id', key).setHeader('Authorization','Bearer '+token)
        : await supabase.from('faq_items').insert(payload).setHeader('Authorization','Bearer '+token)
      if(!currentViewer?.())return
      if (result.error) { reportClientIssue('faq-save'); setAdminMessage('saveError') }
      else { forgetDraft(key);setEditing('new');setAdminMessage(key!=='new'?'saved':'created');await load() }
    }catch{if(currentViewer?.())setAdminMessage('saveError')}
    finally{pending.current=false;if(currentViewer?.())setBusy(false)}
  }

  async function removeFAQ(item: FAQ) {
    if (!supabase || !isStaff || pending.current) return
    const trigger=document.activeElement instanceof HTMLElement?document.activeElement:null
    let cancelled=false
    pending.current=true;setBusy(true);setAdminMessage(null)
    try{
      if (!(await confirmAction({
        title: tr('Excluir esta pergunta?','Delete this question?'),
        description: item.question,
        confirmLabel: tr('Excluir pergunta','Delete question'),
        cancelLabel:tr('Cancelar','Cancel'),
        tone: 'danger',
      }))){cancelled=true;return}
      const token=await adminToken()
      if(!token){if(currentViewer?.())setAdminMessage('session');return}
      const { error } = await supabase.from('faq_items').delete().eq('id', item.id).setHeader('Authorization','Bearer '+token)
      if(!currentViewer?.())return
      if (error) setAdminMessage('removeError')
      else { forgetDraft(item.id);if(editing===item.id)setEditing('new');setOpen(null);setAdminMessage('removed');await load() }
    }catch{if(currentViewer?.())setAdminMessage('removeError')}
    finally{pending.current=false;if(currentViewer?.()){setBusy(false);if(cancelled)setTimeout(()=>{if(currentViewer())trigger?.focus()},0)}}
  }

  async function togglePublished(item: FAQ) {
    if (!supabase || !isStaff || pending.current) return
    pending.current=true;setBusy(true);setAdminMessage(null)
    try{
      const token=await adminToken()
      if(!token){if(currentViewer?.())setAdminMessage('session');return}
      const published=item.published===false
      const { error } = await supabase.from('faq_items').update({ published }).eq('id', item.id).setHeader('Authorization','Bearer '+token)
      if(!currentViewer?.())return
      if (error) setAdminMessage('visibilityError')
      else { setDrafts(current=>current[item.id]?{...current,[item.id]:{...current[item.id],published}}:current);setAdminMessage('visibilityChanged');await load() }
    }catch{if(currentViewer?.())setAdminMessage('visibilityError')}
    finally{pending.current=false;if(currentViewer?.())setBusy(false)}
  }

  return (
    <>
      <NovaHeader title="FAQ" />
      <main className="faq-page nova-help-redesign">
        <section className="faq-hero nova-faq-hero">
          <div><p className="eyebrow">{t("Central de ajuda")}</p><h1>{t("Perguntas frequentes")}</h1><p>{t("Respostas rápidas sobre conta, escrita, publicação, comunidade, apoio e publicidade.")}</p></div>
          <div className="nova-faq-search-box">
            <label htmlFor="nova-faq-search">{en ? 'Find an answer' : 'Encontre uma resposta'}</label>
            <div className="faq-search"><span aria-hidden="true"><NovaIcon name="search" size={19} /></span>
              <input id="nova-faq-search" ref={searchInput} type="search" aria-label={t("Buscar perguntas frequentes")} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Buscar uma dúvida…")} />
              {query ? <button className="nova-faq-clear" type="button" aria-label={en ? 'Clear search' : 'Limpar busca'} onClick={clearSearch}><NovaIcon name="close" size={17}/></button> : null}
            </div>
            <small>{isStaff ? tr('Pesquise perguntas publicadas e rascunhos. O conteúdo mantém o idioma original.','Search published questions and drafts. Content stays in its original language.') : tr('Pesquise nas perguntas e respostas publicadas. O conteúdo mantém o idioma original.','Search the published questions and answers. Content stays in its original language.')}</small>
          </div>
        </section>
        {isStaff ? <section ref={editor} tabIndex={-1} className="faq-admin-panel nova-faq-admin" aria-label={tr('Gerenciar FAQ','Manage FAQ')}>
          <header><div><p className="eyebrow">{tr('Administração','Administration')}</p><h2>{editing!=='new'?tr('Editar pergunta','Edit question'):tr('Nova pergunta','New question')}</h2><p>{tr('As perguntas e respostas são mantidas no idioma em que foram escritas.','Questions and answers stay in the language you write them in.')}</p></div><div className="nova-faq-admin-tools">
            {editing!=='new'?<button type="button" disabled={busy} className="secondary-button" onClick={newItem}>{tr('Nova pergunta','New question')}</button>:null}
            <button type="button" className="secondary-button" disabled={loading||loadError} onClick={()=>jumpTo(listHeading.current)}>{tr('Ir às perguntas','Go to questions')}</button>
          </div></header>
          <form onSubmit={saveFAQ} aria-busy={busy}>
            <div className="two-columns"><label>{tr('Categoria','Category')}<input name="category" value={draft.category} onChange={e=>changeDraft({category:e.target.value})} maxLength={80} required disabled={busy} placeholder={tr('Ex.: Conta','E.g. Account')} /></label><label>{tr('Posição','Position')}<input name="position" type="number" step="1" value={draft.position} onChange={e=>changeDraft({position:e.target.value})} disabled={busy} required /></label></div>
            <label>{tr('Pergunta','Question')}<input name="question" aria-label={tr('Pergunta','Question')} aria-describedby="faq-question-count" value={draft.question} onChange={e=>changeDraft({question:e.target.value})} maxLength={300} required disabled={busy} /><small id="faq-question-count">{draft.question.length} / 300</small></label>
            <label>{tr('Resposta','Answer')}<textarea name="answer" aria-label={tr('Resposta','Answer')} value={draft.answer} onChange={e=>changeDraft({answer:e.target.value})} rows={5} required disabled={busy}/></label>
            <label className="support-enable nova-faq-publish"><input name="published" type="checkbox" aria-label={tr('Publicada','Published')} aria-describedby="faq-published-help" checked={draft.published} onChange={e=>changeDraft({published:e.target.checked})} disabled={busy}/><span><strong>{tr('Publicada','Published')}</strong><small id="faq-published-help">{tr('Desmarcada: não aparece para leitores.','Unchecked: not visible to readers.')}</small></span></label>
            <footer><div className="nova-faq-admin-feedback" role="status" aria-live="polite">{busy?tr('Processando…','Working…'):adminMessage?adminCopy[adminMessage][en?1:0]:tr('Novas perguntas começam como rascunhos.','New questions start as drafts.')}</div><div className="nova-faq-admin-tools">{drafts[editing]?<button type="button" disabled={busy} className="secondary-button" onClick={()=>{forgetDraft(editing);setAdminMessage(null)}}>{tr('Descartar alterações','Discard changes')}</button>:null}<button className="primary-button" disabled={busy||loading||loadError}>{editing!=='new'?tr('Salvar alterações','Save changes'):tr('Adicionar ao FAQ','Add to FAQ')}</button></div></footer>
          </form>
        </section>:null}
        {loading ? <div className="community-loading" role="status"><span aria-hidden="true"/><p>{t("Carregando ajuda…")}</p></div> : null}
        {!loading && !loadError ? <div className="faq-layout">
          <aside className="nova-faq-index" aria-label={en?'FAQ topics':'Tópicos do FAQ'}>
            <p className="eyebrow">{en ? 'Topics in this guide' : 'Tópicos deste guia'}</p>
            {categories.map(category => <a key={category} href={`#${encodeURIComponent(categoryAnchor(category))}`}><span>{category}</span><small>{filtered.filter(item=>item.category===category).length}</small></a>)}
            <div className="nova-faq-index-more">
              <Link href="/support">{t("Apoiar o projeto")}</Link>
              <Link href="/advertise">{t("Publicidade")}</Link>
            </div>
          </aside>
          <section className="faq-list" aria-label={en?'Questions and answers':'Perguntas e respostas'}>
            <header className="nova-faq-list-heading"><h2 ref={listHeading} tabIndex={-1}>{en?'Questions and answers':'Perguntas e respostas'}</h2><span role="status" aria-live="polite" aria-atomic="true">{filtered.length} {en?(filtered.length===1?'question':'questions'):(filtered.length===1?'pergunta':'perguntas')}</span></header>
            {isStaff?<div className="nova-faq-admin-filter" role="group" aria-label={tr('Filtrar visibilidade','Filter visibility')}>
              {(['all','published','draft'] as const).map(value=><button key={value} type="button" aria-pressed={filter===value} onClick={()=>setFilter(value)}>{value==='all'?tr('Todas','All'):value==='published'?tr('Publicadas','Published'):tr('Rascunhos','Drafts')} <span>{visibleItems.filter(item=>value==='all'||(value==='draft'?item.published===false:item.published!==false)).length}</span></button>)}
              <button type="button" className="secondary-button" disabled={busy} onClick={()=>void load()}>{tr('Atualizar FAQ','Refresh FAQ')}</button>
            </div>:null}
            {isStaff&&adminMessage&&['removeError','removed','visibilityError','visibilityChanged'].includes(adminMessage)?<p className="nova-faq-list-feedback">{adminCopy[adminMessage][en?1:0]}</p>:null}
            {categories.map(category => <div className="faq-category" id={categoryAnchor(category)} key={category}>
              <h3 className="nova-faq-topic-title">{category}</h3>
              {filtered.filter(item => item.category === category).map(item => <article className={open === item.id ? 'open' : ''} key={item.id}>
                <button type="button" onClick={() => setOpen(current => current === item.id ? null : item.id)} aria-expanded={open === item.id} aria-controls={`faq-answer-${item.id}`}><span>{item.question}{isStaff ? <small className="faq-draft-badge">{item.published===false?tr("Rascunho","Draft"):tr("Publicada","Published")}</small> : null}</span><b aria-hidden="true">{open === item.id ? '−' : '＋'}</b></button>
                <div className="faq-answer" id={`faq-answer-${item.id}`} hidden={open !== item.id}>
                  {open === item.id ? <><p>{item.answer}</p>{isStaff ? <div className="faq-admin-actions"><button type="button" disabled={busy} onClick={() => editItem(item)}>{t("Editar")}</button><button type="button" disabled={busy} onClick={() => void togglePublished(item)}>{item.published === false ? t("Publicar") : t("Ocultar")}</button><button type="button" disabled={busy} className="danger" onClick={() => void removeFAQ(item)}>{t("Excluir")}</button></div> : null}</> : null}
                </div>
              </article>)}
            </div>)}
            {!filtered.length ? <div className="studio-empty large nova-faq-empty" role="status"><span aria-hidden="true">?</span><h2>{!visibleItems.length?tr("Ainda não há perguntas","No questions yet"):t("Nada encontrado")}</h2><p>{!visibleItems.length?isStaff?tr("Adicione uma pergunta acima.","Add a question above."):tr("Volte mais tarde para conferir as novidades.","Check back later for updates."):isStaff&&filter!=='all'?tr("Nenhuma pergunta corresponde a este filtro ou busca.","No questions match this filter or search."):t("Tente pesquisar com outras palavras.")}</p></div> : null}
          </section>
        </div> : null}
        {!loading && loadError ? <section className="studio-empty large faq-load-error"><span aria-hidden="true">!</span><h2>{t("Não foi possível carregar as perguntas")}</h2><p role="alert">{t("Confira a conexão e tente novamente.")}</p><button type="button" className="secondary-button" onClick={() => void load()}>{t("Tentar novamente")}</button></section> : null}

        <FAQContact />
        {confirmDialog}
      </main>
    </>
  )
}

function FAQContact() {
  const { t } = useUiLocale()

  return (
    <section className={NOVA_COMPANION_ENABLED ? 'faq-contact nova-faq-companion' : 'faq-contact'} aria-labelledby="faq-contact-title">
      {NOVA_COMPANION_ENABLED
        ? <div className="nova-faq-portrait"><NovaCompanionPoster pose="paper-note" /></div>
        : <span aria-hidden="true">✦</span>}
      <div>
        {NOVA_COMPANION_ENABLED ? <p className="eyebrow nova-faq-eyebrow">{t("Nova · Guia do arquivo")}</p> : null}
        <h2 id="faq-contact-title">{t("Ainda ficou com dúvida?")}</h2>
        <p>{NOVA_COMPANION_ENABLED ? t("Dúvidas de conta, erros ou privacidade? Use o NovaCare. Evite dados pessoais em canais públicos.") : t("Use o NovaCare para questões de conta, problemas técnicos ou privacidade. Converse com leitores e escritores nos posts ou no Root; não compartilhe informações pessoais em canais públicos.")}</p>
      </div>
      <div className="faq-contact-actions">
        <Link className="primary-button" href="/sac">{t("Abrir NovaCare")}</Link>
        <Link className="secondary-button" href="/posts">{t("Perguntar à comunidade")}</Link>
        <RootCommunityLink compact className="secondary-button" />
        {NOVA_COMPANION_ENABLED ? <Link prefetch={false} className="secondary-button" href="/mascot">{t("Conhecer Nova")}</Link> : null}
      </div>
    </section>
  )
}
