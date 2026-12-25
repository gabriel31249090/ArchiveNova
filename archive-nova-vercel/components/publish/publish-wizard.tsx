'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient,getVerifiedBrowserUser } from '@/lib/supabase/client'
import { TaxonomyPicker } from '@/components/taxonomy/taxonomy-picker'
import { clearLocalWriterDraft, htmlToPlainText, readLocalWriterDraft, sanitizeStoryHtml, type LocalWriterDraft } from '@/lib/writer-draft'
import { clearCloudMirror, readCloudMirror, hasLegacyPendingMirror, type CloudDraft } from '@/lib/cloud-drafts'

const STEPS = ['Informações', 'Fandoms e tags', 'Classificação', 'Revisão'] as const

export function PublishWizard({ draftId }: { draftId?: string } = {}) {
  const router = useRouter()
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])

  const [draft, setDraft] = useState<LocalWriterDraft | null>(null)
  const [cloudDraft, setCloudDraft] = useState<CloudDraft | null>(null)
  const [draftLoading, setDraftLoading] = useState(Boolean(draftId))
  const [user, setUser] = useState<User | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [step, setStep] = useState(0)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [status, setStatus] = useState('ONGOING')
  const [expected, setExpected] = useState('')
  const [language, setLanguage] = useState('pt-BR')
  const [allowComments, setAllowComments] = useState(true)
  const [fandoms, setFandoms] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [rating, setRating] = useState('GENERAL')
  const [busy, setBusy] = useState(false)
  const [legacyPending,setLegacyPending]=useState(false),[legacyAcknowledged,setLegacyAcknowledged]=useState(false)
  const [error, setError] = useState('')
  const inFlight=useRef(false)
  const viewer=useRef<string|null>(null)
  const identityVersion=useRef(0)
  const [refreshVersion,setRefreshVersion]=useState(0)
  const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  useEffect(() => {
    if (draftId) return
    const saved = readLocalWriterDraft()
    setDraft(saved)
    setTitle(saved?.title || '')
  }, [draftId])

  useEffect(() => {
    if(!supabase){setAuthChecked(true);return}
    let active=true
    const version=identityVersion.current
    void supabase.auth.getUser().then(({data})=>{
      if(!active||version!==identityVersion.current)return
      viewer.current=data.user?.id||null;setUser(data.user||null);setAuthChecked(true)
    })
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id||null
      if(!active||next===viewer.current)return
      identityVersion.current++;viewer.current=next;inFlight.current=false
      setUser(session?.user||null);setAuthChecked(true);setBusy(false);setError('');setLegacyPending(false);setLegacyAcknowledged(false)
      if(draftId){setCloudDraft(null);setDraft(null);setTitle('');setSummary('');setFandoms([]);setTags([]);setStep(0)}
    })
    return()=>{active=false;identityVersion.current++;subscription.unsubscribe()}
  },[supabase,draftId])

  useEffect(() => {
    if(!draftId||!supabase||!user)return
    let active=true
    const version=identityVersion.current
    const current=()=>active&&version===identityVersion.current
    void (async()=>{
      setDraftLoading(true)
      const verified=(await getVerifiedBrowserUser(supabase)).data.user
      const {data:{session}}=await supabase.auth.getSession()
      if(!current())return
      if(verified?.id!==user.id||session?.user.id!==user.id){setCloudDraft(null);setDraft(null);setDraftLoading(false);setError('Não foi possível confirmar a sessão.');return}
      const token=session.access_token
      setLegacyPending(hasLegacyPendingMirror(draftId));setLegacyAcknowledged(false)
      const {data,error:loadError}=await supabase.rpc('get_writer_draft',{target_draft:draftId}).setHeader('Authorization','Bearer '+token)
      if(!current())return
      const cloud=data as unknown as CloudDraft|null
      if(loadError||!cloud||cloud.id!==draftId||!Array.isArray(cloud.chapters)||!Number.isSafeInteger(Number(cloud.revision))){
        // Recover a previously successful publish after a lost response.
        const receipt=await supabase.rpc('writer_publication_receipt',{target_draft:draftId}).setHeader('Authorization','Bearer '+token)
        if(!current())return
        if(typeof receipt.data==='string'&&uuidPattern.test(receipt.data)&&!receipt.error){
          if(!readCloudMirror(draftId,user.id)?.pendingSync)clearCloudMirror(draftId,user.id)
          router.replace(`/works/${receipt.data}/manage?published=1`);return
        }
        setCloudDraft(null);setDraft(null);setError('Não foi possível carregar este rascunho da nuvem.');setDraftLoading(false);return
      }
      const first=cloud.chapters[0]
      setCloudDraft(cloud);setTitle(cloud.title||'')
      setDraft(first?{version:1,title:cloud.title||'',chapterTitle:first.title||'',content:first.content_html||'<p></p>',updatedAt:cloud.updated_at||new Date().toISOString()}:null)
      setDraftLoading(false)
    })()
    return()=>{active=false}
  }, [draftId,supabase,user,refreshVersion,router])

  const wordCount = useMemo(() => cloudDraft ? cloudDraft.chapters.reduce((sum, chapter) => sum + Number(chapter.word_count || 0), 0) : htmlToPlainText(draft?.content || '').split(/\s+/u).filter(Boolean).length, [cloudDraft, draft?.content])
  const chapterPreview = useMemo(() => htmlToPlainText(draft?.content || '').slice(0, 720), [draft?.content])

  const validateStep = useCallback((targetStep: number) => {
    if (targetStep === 0 && !title.trim()) return 'Dê um título à obra antes de continuar.'
    if(targetStep===0&&expected&&(!Number.isSafeInteger(Number(expected))||Number(expected)<1||Number(expected)>2147483647))return 'Informe um número válido de capítulos planejados.'
    if (targetStep === 1 && fandoms.length === 0) return 'Escolha pelo menos um fandom.'
    return ''
  }, [fandoms.length, title, expected])

  const next = () => {
    const message = validateStep(step)
    if (message) {
      setError(message)
      return
    }
    setError('')
    setStep((current) => Math.min(STEPS.length - 1, current + 1))
  }

  async function publish() {
    if (!supabase || !draft || !user || inFlight.current) return
    const firstError = validateStep(0) || validateStep(1)
    if(firstError){setError(firstError);return}
    if(!htmlToPlainText(draft.content)){setError('O primeiro capítulo está vazio.');return}
    if(draftId&&(!cloudDraft||readCloudMirror(draftId,user.id)?.pendingSync)){
      setError('Há alterações locais não sincronizadas. Volte ao editor e salve antes de publicar.');return
    }
    if(draftId&&hasLegacyPendingMirror(draftId)&&!legacyAcknowledged){setLegacyPending(true);setError('Existe uma cópia local antiga sem identificação. Confirme que deseja publicar a versão da nuvem e preservar a cópia antiga.');return}
    const version=identityVersion.current,account=user.id
    inFlight.current=true;setBusy(true);setError('')
    try{
      const current=(await getVerifiedBrowserUser(supabase)).data.user
      const {data:{session}}=await supabase.auth.getSession()
      if(current?.id!==account||session?.user.id!==account||version!==identityVersion.current){setError('Sua sessão mudou. Entre novamente antes de publicar.');return}
      const payload={
        work_title:title.trim(),work_summary:summary.trim(),work_rating:rating,work_status:status,
        fandom_names:fandoms,tag_names:tags,expected_chapter_count:expected?Number(expected):null,
        work_language:language,allow_comments_input:allowComments,
      }
      const {data,error:publishError}=draftId
        ?await supabase.rpc('publish_writer_draft_checked',{target_draft:draftId,expected_revision:Number(cloudDraft?.revision),...payload}).setHeader('Authorization','Bearer '+session.access_token)
        :await supabase.rpc('publish_work',{...payload,chapter_title:draft.chapterTitle.trim()||null,chapter_content:sanitizeStoryHtml(draft.content)}).setHeader('Authorization','Bearer '+session.access_token)
      if(version!==identityVersion.current)return
      if(publishError||typeof data!=='string'||!uuidPattern.test(data)){
        if(publishError?.message==='DRAFT_CHANGED'){
          setError('O rascunho mudou em outro dispositivo. Revise a versão atual antes de publicar.')
          setRefreshVersion(value=>value+1);return
        }
        setError('Não foi possível confirmar a publicação. O rascunho foi preservado. Tente novamente.');return
      }
      if(draftId){if(!readCloudMirror(draftId,user.id)?.pendingSync)clearCloudMirror(draftId,user.id)}
      else if(readLocalWriterDraft()?.updatedAt===draft.updatedAt)clearLocalWriterDraft()
      router.push(`/works/${data}/manage?published=1`)
    }catch{if(version===identityVersion.current)setError('Não foi possível confirmar a publicação. O rascunho foi preservado.')}
    finally{if(version===identityVersion.current){inFlight.current=false;setBusy(false)}}
  }

  if (!configured) {
    return <main className="publish-page"><div className="publish-gate"><span>✦</span><h1>Supabase não configurado</h1><p>Configure as variáveis de ambiente antes de publicar.</p></div></main>
  }

  if (!authChecked) {
    return <main className="publish-page"><div className="publish-gate"><span className="publish-loader" /><h1>Preparando publicação…</h1></div></main>
  }

  if (draftLoading && user) {
    return <main className="publish-page"><div className="publish-gate"><span className="publish-loader" /><h1>Carregando rascunho da nuvem…</h1></div></main>
  }

  if (!user) {
    return (
      <main className="publish-page">
        <div className="publish-gate">
          <span>✦</span>
          <p className="eyebrow">Publicação</p>
          <h1>Entre na sua conta para publicar.</h1>
          <p>Seu texto continua salvo neste navegador. Depois do login, volte para esta página.</p>
          <div className="publish-gate-actions">
            <Link className="primary-button large" href={`/explore?auth=login&return=${encodeURIComponent(draftId ? `/publish/${draftId}` : '/publish')}`}>Entrar</Link>
            <Link className="ghost-button large" href={draftId ? `/write/${draftId}` : "/write"}>Voltar ao editor</Link>
          </div>
        </div>
      </main>
    )
  }

  if (!draft) {
    return (
      <main className="publish-page">
        <div className="publish-gate">
          <span>✎</span>
          <p className="eyebrow">Nenhum texto encontrado</p>
          <h1>{error?'Rascunho indisponível':'Escreva antes de publicar.'}</h1>{error?<p role="alert">{error}</p>:null}
          <p>O fluxo de publicação usa o texto salvo pelo Archive Nova Writer neste navegador.</p>
          <Link className="primary-button large" href={draftId ? `/write/${draftId}` : "/write"}>Abrir editor</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="publish-page">
      <header className="publish-topbar">
        <Link className="publish-brand" href="/"><span>✦</span><strong>Archive Nova</strong></Link>
        <div className="publish-top-actions"><Link href={draftId ? `/write/${draftId}` : "/write"}>← Voltar ao editor</Link><Link href="/explore">Explorar</Link></div>
      </header>

      <div className="publish-shell">
        <aside className="publish-steps">
          <p className="eyebrow">Publicar obra</p>
          <h1>Prepare sua história.</h1>
          <p>Seu texto já está pronto. Agora só faltam as informações que ajudam leitores a encontrar a obra.</p>
          <ol>
            {STEPS.map((name, index) => (
              <li key={name} className={`${step === index ? 'active' : ''} ${step > index ? 'done' : ''}`}>
                <button type="button" disabled={busy} aria-current={step===index?'step':undefined} onClick={() => { const message = index > step ? validateStep(step) : ''; if (message) setError(message); else { setError(''); setStep(index) } }}>
                  <span>{step > index ? '✓' : index + 1}</span><div><strong>{name}</strong><small>{index === 0 ? 'Título e detalhes' : index === 1 ? 'Como será encontrada' : index === 2 ? 'Público e status' : 'Confira antes de enviar'}</small></div>
                </button>
              </li>
            ))}
          </ol>
          <div className="publish-draft-card"><span>{cloudDraft ? `${cloudDraft.chapters.length} CAPÍTULO${cloudDraft.chapters.length === 1 ? '' : 'S'}` : 'PRIMEIRO CAPÍTULO'}</span><strong>{draft.chapterTitle || 'Sem título'}</strong><small>{wordCount.toLocaleString('pt-BR')} palavras no total</small></div>
        </aside>

        <section className="publish-panel">
          <div className="publish-progress"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>

          {step === 0 ? (
            <div className="publish-step-content">
              <div className="publish-step-head"><p className="eyebrow">01 · Informações</p><h2>Conte aos leitores o que eles vão encontrar.</h2><p>Esses dados podem ser alterados depois da publicação.</p></div>
              <div className="publish-form-grid">
                <label className="span-2">Título da obra<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} placeholder="Título da obra" /></label>
                <label className="span-2">Resumo<textarea value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={20000} rows={7} placeholder="Apresente sua história sem entregar tudo…" /></label>
                <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="ONGOING">Em andamento</option><option value="COMPLETE">Concluída</option><option value="HIATUS">Em hiato</option></select></label>
                <label>Capítulos planejados<input value={expected} onChange={(event) => setExpected(event.target.value)} type="number" min="1" placeholder="Opcional" /></label>
                <label>Idioma<select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="pt-BR">Português (Brasil)</option><option value="en">English</option><option value="es">Español</option></select></label>
                <label className="publish-switch"><input type="checkbox" checked={allowComments} onChange={(event) => setAllowComments(event.target.checked)} /><span><strong>Permitir comentários</strong><small>Leitores poderão comentar nos capítulos.</small></span></label>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="publish-step-content">
              <div className="publish-step-head"><p className="eyebrow">02 · Fandoms e tags</p><h2>Organize sem transformar tudo em formulário.</h2><p>Use fandoms para o universo principal e tags para temas, personagens, relações e características da obra.</p></div>
              <div className="publish-taxonomy-stack">
                <TaxonomyPicker kind="fandoms" label="Fandoms" values={fandoms} onChange={setFandoms} required placeholder="Ex.: Harry Potter" />
                <TaxonomyPicker kind="tags" label="Tags" values={tags} onChange={setTags} placeholder="Ex.: Slow Burn" />
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="publish-step-content">
              <div className="publish-step-head"><p className="eyebrow">03 · Classificação</p><h2>Escolha para quem a obra é indicada.</h2><p>Você poderá alterar a classificação e o status depois.</p></div>
              <div className="rating-cards">
                {[
                  ['GENERAL', 'G', 'Livre', 'Conteúdo adequado para públicos gerais.'],
                  ['TEEN', 'T', 'Teen', 'Temas moderados voltados a adolescentes.'],
                  ['MATURE', 'M', 'Mature', 'Temas adultos ou conteúdo intenso.'],
                  ['EXPLICIT', 'E', 'Explicit', 'Conteúdo explícito destinado a adultos.'],
                  ['NOT_RATED', '?', 'Não classificada', 'O autor optou por não atribuir uma classificação.'],
                ].map(([value, badge, name, description]) => (
                  <button type="button" className={rating === value ? 'selected' : ''} aria-pressed={rating===value} disabled={busy} key={value} onClick={() => setRating(value)}>
                    <span>{badge}</span><div><strong>{name}</strong><small>{description}</small></div><i>{rating === value ? '✓' : ''}</i>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="publish-step-content">
              <div className="publish-step-head"><p className="eyebrow">04 · Revisão</p><h2>Está tudo pronto para entrar no arquivo?</h2><p>Confira os dados. Depois de publicar, você poderá editar a obra e seus capítulos na área de gerenciamento.</p></div>
              <article className="publish-review-card">
                <div className="publish-review-title"><span className="rating-badge">{rating === 'GENERAL' ? 'G' : rating === 'TEEN' ? 'T' : rating === 'MATURE' ? 'M' : rating === 'EXPLICIT' ? 'E' : '?'}</span><div><h3>{title || 'Sem título'}</h3><p>{summary || 'Sem resumo.'}</p></div></div>
                <div className="publish-review-tags">{fandoms.map((item) => <span className="primary" key={item}>{item}</span>)}{tags.map((item) => <span key={item}>{item}</span>)}</div>
                <dl><div><dt>Status</dt><dd>{status === 'ONGOING' ? 'Em andamento' : status === 'COMPLETE' ? 'Concluída' : 'Em hiato'}</dd></div><div><dt>Capítulos</dt><dd>{cloudDraft?.chapters.length || 1}</dd></div><div><dt>Extensão</dt><dd>{wordCount.toLocaleString('pt-BR')} palavras</dd></div><div><dt>Comentários</dt><dd>{allowComments ? 'Permitidos' : 'Desativados'}</dd></div></dl>
                {legacyPending?<label className="publish-schedule-review"><input type="checkbox" checked={legacyAcknowledged} onChange={e=>setLegacyAcknowledged(e.target.checked)}/> Reconheço que existe uma cópia antiga sem identificação de conta. Quero publicar a versão da nuvem, mantendo a cópia antiga preservada.</label>:null}
                {cloudDraft?.chapters.some(ch=>ch.scheduled_for&&Date.parse(ch.scheduled_for)>Date.now())?<div className="publish-schedule-review"><strong>Capítulos agendados</strong><ul>{cloudDraft.chapters.filter(ch=>ch.scheduled_for&&Date.parse(ch.scheduled_for)>Date.now()).map(ch=><li key={ch.id}>{ch.title||`Capítulo ${ch.position}`} · {new Date(ch.scheduled_for!).toLocaleString('pt-BR')}</li>)}</ul><small>Esses capítulos só ficarão disponíveis nas datas programadas.</small></div>:null}
                <div className="publish-preview"><span>PRÉVIA</span><p>{chapterPreview}{htmlToPlainText(draft.content).length > 720 ? '…' : ''}</p></div>
              </article>
            </div>
          ) : null}

          {error ? <div className="publish-error" role="alert">{error}</div> : null}

          <footer className="publish-panel-actions">
            <button type="button" className="ghost-button" disabled={step === 0 || busy} onClick={() => { setError(''); setStep((current) => Math.max(0, current - 1)) }}>← Voltar</button>
            {step < STEPS.length - 1 ? <button type="button" className="primary-button" onClick={next}>Continuar →</button> : <button type="button" className="primary-button publish-final-button" disabled={busy} onClick={publish}>{busy ? 'Publicando…' : 'Publicar obra ✦'}</button>}
          </footer>
        </section>
      </div>
    </main>
  )
}
