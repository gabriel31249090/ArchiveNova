'use client'

import { reportClientIssue } from '@/lib/client-diagnostic'

import Link from 'next/link'
import { FormEvent, useMemo, useState } from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import {useUiLocale} from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import { RichTextField } from '@/components/editor/rich-text-field'
import { sanitizeStoryHtml } from '@/lib/writer-draft'
import type { CollaborationHubPayload, WorkContribution } from '@/lib/types'

const contributionEnglish:Record<string,string>={
  "Não foi possível alterar as contribuições.": "Could not change contributions.",
  "Contribuições abertas para a comunidade.": "Contributions opened to the community.",
  "Contribuições fechadas.": "Contributions closed.",
  "Usuário não encontrado.": "User not found.",
  "Não foi possível enviar o convite.": "Could not send invitation.",
  "Convite enviado.": "Invitation sent.",
  "Não foi possível responder ao convite.": "Could not respond to invitation.",
  "Convite aceito.": "Invitation accepted.",
  "Convite recusado.": "Invitation declined.",
  "O autor não está aceitando contribuições no momento.": "The author is not accepting contributions right now.",
  "Dê um título à proposta e escreva o conteúdo.": "Give your proposal a title and write its content.",
  "Escolha o capítulo que deseja editar.": "Choose the chapter you want to edit.",
  "Não foi possível enviar a contribuição.": "Could not submit contribution.",
  "Contribuição enviada para revisão.": "Contribution submitted for review.",
  "Não foi possível enviar a revisão.": "Could not submit review.",
  "Revisão publicada.": "Review posted.",
  "Não foi possível aceitar a contribuição.": "Could not accept contribution.",
  "Contribuição aceita e aplicada à obra.": "Contribution accepted and applied to work."
}

function statusLabel(status: WorkContribution['status'],locale:string) {
  if(locale==='en')return ({OPEN:'Open',CHANGES_REQUESTED:'Changes requested',ACCEPTED:'Accepted',REJECTED:'Rejected',WITHDRAWN:'Withdrawn'} as const)[status]
  return ({ OPEN: 'Aberta', CHANGES_REQUESTED: 'Alterações solicitadas', ACCEPTED: 'Aceita', REJECTED: 'Rejeitada', WITHDRAWN: 'Retirada' } as const)[status]
}

function verdictLabel(value: string,locale:string) {
  if(locale==='en')return value==='APPROVE'?'Approved':value==='REQUEST_CHANGES'?'Requested changes':'Commented'
  if (value === 'APPROVE') return 'Aprovou'
  if (value === 'REQUEST_CHANGES') return 'Solicitou alterações'
  return 'Comentou'
}

export function CollaborationHub({ workId }: { workId: string }) {
  const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const args=useMemo(()=>({target_work:workId}),[workId])
  const {payload,loading,error,load,viewerId,viewerIs,viewerReady,viewerKey}=useAuthorizedListPayload<CollaborationHubPayload>(supabase,'get_collaboration_hub',args,'Não foi possível abrir a área de colaboração.',true)
  const hub=payload?.work?.id===workId&&payload.permissions&&Array.isArray(payload.contributions)&&Array.isArray(payload.collaborators)&&Array.isArray(payload.chapters)?payload:null
  function login(){window.location.href=`/explore?auth=login&return=${encodeURIComponent(`/works/${workId}/contribute`)}`}
  if(configured&&(!viewerReady||(viewerId&&loading)))return <><NovaHeader title={tr("Contribuições","Contributions")} /><main className="collaboration-page"><div className="community-loading"><span /><p>{tr('Carregando colaboração…','Loading collaboration…')}</p></div></main></>
  if(!supabase||!viewerId||!hub)return <><NovaHeader title={tr("Contribuições","Contributions")} /><main className="collaboration-page"><div className="profile-not-found"><span><NovaIcon name="branch" size={28} /></span><h1>{!viewerId?tr('Entre para ver ou enviar contribuições.','Sign in to view or submit contributions.'):error?tr('Não foi possível abrir a área de colaboração.','Could not open collaboration.'):tr('Colaboração indisponível.','Collaboration unavailable.')}</h1>{viewerId?<Link className="primary-button" href={`/works/${workId}`}>{tr('Voltar à obra','Back to work')}</Link>:<button className="primary-button" onClick={login}>{tr('Entrar','Sign in')}</button>}</div></main></>
  return <CollaborationSession key={workId+':'+viewerKey} supabase={supabase} workId={workId} userId={viewerId} hub={hub} load={load} viewerIs={viewerIs}/>
}

// The editable proposal and confirmation dialog belong to one viewer and
// work route only. Account/route changes unmount this session; stale callbacks
// also check the current verified identity before and after every write.
function CollaborationSession({supabase,workId,userId,hub,load,viewerIs}:{supabase:ReturnType<typeof createClient>;workId:string;userId:string;hub:CollaborationHubPayload;load:(retainCurrent?:boolean)=>Promise<void>;viewerIs:(id:string|null)=>boolean}){
  const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const {ask:confirmAction,dialog:confirmDialog}=useNovaConfirm()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [kind, setKind] = useState<'NEW_CHAPTER' | 'CHAPTER_EDIT'>('NEW_CHAPTER')
  const [chapterId, setChapterId] = useState('')
  const [title, setTitle] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [content, setContent] = useState('<p></p>')
  const [note, setNote] = useState('')
  const [openContribution, setOpenContribution] = useState<string | null>(null)
  const [filter,setFilter]=useState<'all'|'active'|'closed'>('all')
  const [reviewDrafts,setReviewDrafts]=useState<Record<string,{body:string;verdict:string}>>({})
  const changeReview=(id:string,field:'body'|'verdict',value:string)=>setReviewDrafts(prev=>({...prev,[id]:{...(prev[id]||{body:'',verdict:'COMMENT'}),[field]:value}}))

  async function authorize(){
    if(!viewerIs(userId))return false
    try{
      const user=(await getVerifiedBrowserUser(supabase)).data.user
      return user?.id===userId&&viewerIs(userId)
    }catch{return false}
  }
  async function begin(){
    if(busy||!viewerIs(userId))return false
    setBusy(true);setMessage('')
    if(await authorize())return true
    if(viewerIs(userId))setBusy(false)
    return false
  }

  async function toggleOpen() {
    if (!hub.permissions.is_owner) return
    if(!(await begin()))return
    const next = !hub.work.allow_contributions
    const { error } = await supabase.rpc('set_work_contributions_open', { target_work: workId, is_open: next })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) setMessage('Não foi possível alterar as contribuições.')
    else { setMessage(next ? 'Contribuições abertas para a comunidade.' : 'Contribuições fechadas.'); await load(true) }
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!hub.permissions.is_owner) return
    const form = event.currentTarget
    const data = new FormData(form)
    if(!(await begin()))return
    const { error } = await supabase.rpc('invite_work_collaborator', { target_work: workId, collaborator_username: String(data.get('username') || '').replace(/^@/, ''), collaborator_role: String(data.get('role') || 'REVIEWER') })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) { reportClientIssue('collaboration-invite'); setMessage(error.message?.includes('PROFILE_NOT_FOUND') ? 'Usuário não encontrado.' : 'Não foi possível enviar o convite.'); return }
    form.reset(); setMessage('Convite enviado.'); await load(true)
  }

  async function respondInvitation(accept: boolean) {
    if (!viewerIs(userId)) return
    if(!(await begin()))return
    const { error } = await supabase.rpc('respond_work_invitation', { target_work: workId, accept_invite: accept })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) setMessage('Não foi possível responder ao convite.')
    else { setMessage(accept ? 'Convite aceito.' : 'Convite recusado.'); await load(true) }
  }

  async function submitContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(!viewerIs(userId))return
    if (!hub?.permissions.can_submit) { setMessage('O autor não está aceitando contribuições no momento.'); return }
    if (!title.trim() || !content.replace(/<[^>]+>/g, '').trim()) { setMessage('Dê um título à proposta e escreva o conteúdo.'); return }
    if (kind === 'CHAPTER_EDIT' && !chapterId) { setMessage('Escolha o capítulo que deseja editar.'); return }
    if(!(await begin()))return
    const { error } = await supabase.rpc('submit_work_contribution', {
      target_work: workId,
      contribution_kind: kind,
      contribution_title: title.trim(),
      proposed_content_input: content,
      proposed_chapter_title_input: chapterTitle.trim() || null,
      target_chapter: kind === 'CHAPTER_EDIT' ? chapterId : null,
      contribution_note: note.trim() || null,
    })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) { reportClientIssue('collaboration-submit'); setMessage('Não foi possível enviar a contribuição.'); return }
    setTitle(''); setChapterTitle(''); setChapterId(''); setContent('<p></p>'); setNote(''); setMessage('Contribuição enviada para revisão.'); await load(true)
  }

  async function review(event: FormEvent<HTMLFormElement>, contributionId: string) {
    event.preventDefault()
    if (!hub.permissions.can_review) return
    const draft=reviewDrafts[contributionId]
    const body = (draft?.body||'').trim()
    const verdict = draft?.verdict||'COMMENT'
    if (!body) return
    if(!(await begin()))return
    const { error } = await supabase.rpc('review_work_contribution', { target_contribution: contributionId, review_verdict: verdict, review_body: body })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) setMessage('Não foi possível enviar a revisão.')
    else { setReviewDrafts(prev=>{const next={...prev};delete next[contributionId];return next}); setMessage('Revisão publicada.'); await load(true) }
  }

  async function merge(contributionId: string) {
    if (!hub.permissions.can_merge||!viewerIs(userId)) return
    if (!(await confirmAction({
      title: tr('Aceitar e mesclar contribuição?','Accept and merge contribution?'),
      description: tr('O conteúdo aprovado será aplicado à obra. Revise a proposta antes de continuar.','Approved content will be applied to the work. Review the proposal before continuing.'),
      confirmLabel: tr('Aceitar e mesclar','Accept and merge'),
      cancelLabel: tr('Cancelar','Cancel'),
    }))) return
    if(!(await begin()))return
    const { error } = await supabase.rpc('merge_work_contribution', { target_contribution: contributionId })
    if(!viewerIs(userId))return
    setBusy(false)
    if (error) { reportClientIssue('collaboration-accept'); setMessage('Não foi possível aceitar a contribuição.'); return }
    setMessage('Contribuição aceita e aplicada à obra.'); await load(true)
  }

  const pendingInvite = hub.collaborators.find((item) => item.user_id === userId && item.status === 'PENDING')
  const activeCount=hub.contributions.filter(item=>['OPEN','CHANGES_REQUESTED'].includes(item.status)).length
  const visibleContributions = hub.contributions.filter(item=>filter==='all'||(filter==='active')===['OPEN','CHANGES_REQUESTED'].includes(item.status))
  const selectedChapter=hub.chapters.find(ch=>ch.id===chapterId)

  return (
    <>
      <NovaHeader title={tr("Contribuições","Contributions")} />
      <main className="collaboration-page">
        <section className="collab-hero"><div><p className="eyebrow">{tr('Colaboração aberta','Open collaboration')}</p><h1>{hub.work.title}</h1><p>{tr('Envie propostas como um pull request: o conteúdo fica separado da obra até o autor revisar e aceitar.','Send proposals as a pull request. Content stays separate until the author reviews and accepts it.')}</p><div className="collab-badges"><span className={hub.work.allow_contributions ? 'open' : ''}>{hub.work.allow_contributions ? tr('● Aceitando contribuições','● Accepting contributions') : tr('○ Contribuições fechadas','○ Contributions closed')}</span><span>{activeCount} {tr('abertas','open')}</span></div></div><div className="collab-hero-actions"><Link className="secondary-button" href={`/works/${workId}`}>{tr('← Voltar à obra','← Back to work')}</Link>{hub.permissions.is_owner ? <button className="primary-button" disabled={busy} onClick={() => void toggleOpen()}>{hub.work.allow_contributions ? tr('Fechar contribuições','Close contributions') : tr('Abrir contribuições','Open contributions')}</button> : null}</div></section>

        {pendingInvite ? <section className="collab-invite-banner"><span>✦</span><div><strong>{tr('Você recebeu um convite para colaborar','You received a collaboration invitation')}</strong><p>{tr('Papel:','Role:')} {pendingInvite.role === 'EDITOR' ? tr('Editor','Editor') : tr('Revisor','Reviewer')}.</p></div><button onClick={() => void respondInvitation(false)} disabled={busy}>{tr('Recusar','Decline')}</button><button className="primary-button" onClick={() => void respondInvitation(true)} disabled={busy}>{tr('Aceitar','Accept')}</button></section> : null}
        {message ? <div className="community-message" role="status">{locale==='en'?contributionEnglish[message]||message:message}</div> : null}

        <nav className="collab-jump" aria-label={tr('Seções de colaboração','Collaboration sections')}><a href="#work-proposals">{tr('Propostas','Proposals')}</a>{hub.permissions.can_submit?<a href="#new-proposal">{tr('Nova proposta','New proposal')}</a>:null}{hub.permissions.is_owner?<a href="#work-team">{tr('Equipe','Team')}</a>:null}</nav>
        <div className="collab-layout">
          <section className="collab-main" id="work-proposals">
            <header className="collab-section-head"><div><p className="eyebrow">{tr('Contribuições','Contributions')}</p><h2>{tr('Propostas da obra','Work proposals')}</h2></div><span>{visibleContributions.length}</span></header>
            <div className="collab-proposal-filters" role="group" aria-label={tr('Filtrar propostas','Filter proposals')}>{(['all','active','closed'] as const).map(item=><button type="button" key={item} aria-pressed={filter===item} onClick={()=>setFilter(item)}>{item==='all'?tr('Todas','All'):item==='active'?tr('Em revisão','In review'):tr('Encerradas','Closed')} <span>{item==='all'?hub.contributions.length:item==='active'?activeCount:hub.contributions.length-activeCount}</span></button>)}</div>
            {visibleContributions.length ? <div className="contribution-list">{visibleContributions.map((contribution) => <article className={`contribution-card status-${contribution.status.toLowerCase()}`} key={contribution.id}><button className="contribution-summary" type="button" aria-expanded={openContribution===contribution.id} onClick={() => setOpenContribution((current) => current === contribution.id ? null : contribution.id)}><span className="contribution-icon">⑂</span><div><strong>{contribution.title}</strong><p>#{contribution.id.slice(0,8)} {tr('por','by')} <b>@{contribution.username}</b> · {contribution.type === 'NEW_CHAPTER' ? tr('novo capítulo','new chapter') : tr('edição de capítulo','chapter edit')}</p></div><span className="contribution-status">{statusLabel(contribution.status,locale)}</span><b>{openContribution === contribution.id ? '−' : '＋'}</b></button>{openContribution === contribution.id ? <div className="contribution-detail"><div className="contribution-meta"><span><small>{tr('Capítulo proposto','Proposed chapter')}</small><strong>{contribution.proposed_chapter_title || tr('Sem título','Untitled')}</strong></span><span><small>{tr('Atualizado','Updated')}</small><strong>{new Intl.DateTimeFormat(locale,{day:'2-digit',month:'short',year:'numeric'}).format(new Date(contribution.updated_at))}</strong></span></div>{contribution.note ? <blockquote>{contribution.note}</blockquote> : null}<div className="contribution-preview" dangerouslySetInnerHTML={{ __html: sanitizeStoryHtml(contribution.proposed_content) }} /><section className="review-thread"><h3>{tr('Revisões','Reviews')}</h3>{contribution.reviews.map((review) => <article key={review.id}><div><strong>{review.display_name}</strong><span>{verdictLabel(review.verdict,locale)}</span></div><p>{review.body}</p></article>)}{hub.permissions.can_review && ['OPEN','CHANGES_REQUESTED'].includes(contribution.status) ? <form onSubmit={(event) => void review(event, contribution.id)}><textarea name="body" value={reviewDrafts[contribution.id]?.body||''} onChange={e=>changeReview(contribution.id,'body',e.target.value)} disabled={busy} aria-label={tr('Texto da revisão','Review text')} rows={3} maxLength={12000} placeholder={tr('Escreva uma revisão…','Write a review…')} required /><div><select name="verdict" aria-label={tr('Resultado da revisão','Review verdict')} value={reviewDrafts[contribution.id]?.verdict||'COMMENT'} onChange={e=>changeReview(contribution.id,'verdict',e.target.value)} disabled={busy}><option value="COMMENT">{tr('Comentar','Comment')}</option><option value="APPROVE">{tr('Aprovar','Approve')}</option><option value="REQUEST_CHANGES">{tr('Solicitar alterações','Request changes')}</option></select><button className="secondary-button" disabled={busy}>{tr('Enviar revisão','Submit review')}</button>{hub.permissions.can_merge ? <button type="button" className="primary-button" disabled={busy} onClick={() => void merge(contribution.id)}><NovaIcon name="check" size={16} /> {tr('Aceitar e mesclar','Accept and merge')}</button> : null}</div></form> : null}</section></div> : null}</article>)}</div> : <div className="studio-empty"><span><NovaIcon name="branch" size={28} /></span><p>{hub.contributions.length?tr("Nenhuma proposta neste filtro.","No proposals match this filter."):tr("Nenhuma contribuição enviada ainda.","No contributions yet.")}</p></div>}
          </section>

          <aside className="collab-sidebar">
            {hub.permissions.can_submit ? <form className="contribution-form" id="new-proposal" onSubmit={submitContribution}><p className="eyebrow">{tr('Nova contribuição','New contribution')}</p><h2>{tr('Propor alteração','Propose a change')}</h2><label>{tr('Tipo','Type')}<select value={kind} onChange={(event) => setKind(event.target.value as 'NEW_CHAPTER' | 'CHAPTER_EDIT')}><option value="NEW_CHAPTER">{tr('Novo capítulo','New chapter')}</option><option value="CHAPTER_EDIT">{tr('Editar capítulo existente','Edit an existing chapter')}</option></select></label>{kind === 'CHAPTER_EDIT' ? <label>{tr('Capítulo','Chapter')}<select value={chapterId} onChange={(event) => setChapterId(event.target.value)} required><option value="">{tr('Selecione…','Select…')}</option>{hub.chapters.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.number}. {chapter.title || tr('Sem título','Untitled')}</option>)}</select></label> : null}<p className="proposal-context">{kind==='CHAPTER_EDIT'?(selectedChapter?tr('Edição proposta para:','Proposed edit for:')+' '+selectedChapter.number+'. '+(selectedChapter.title||tr('Sem título','Untitled')):tr('Selecione o capítulo que deseja revisar.','Choose the chapter you want to revise.')):tr('O novo capítulo será enviado apenas como proposta, sem publicar.','The new chapter will be submitted as a proposal, not published.')}</p><label>{tr('Título da contribuição','Proposal title')}<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={220} placeholder={tr('Ex.: Corrige continuidade do capítulo 3','E.g. Fix continuity in chapter 3')} required /></label><label>{tr('Título do capítulo','Chapter title')}<input value={chapterTitle} onChange={(event) => setChapterTitle(event.target.value)} maxLength={300} placeholder={tr('Opcional','Optional')} /></label><div role="group" aria-label={tr('Conteúdo proposto','Proposed content')} className="proposal-editor-field"><span>{tr('Conteúdo proposto','Proposed content')}</span><RichTextField value={content} onChange={setContent} minHeight={260} placeholder={tr('Escreva a proposta…','Write your proposal…')} /></div><label>{tr('Nota para o autor','Note to the author')}<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={3000} placeholder={tr('Explique o que você mudou e por quê.','Explain what you changed and why.')} /></label><small className="proposal-note-count">{note.length.toLocaleString(locale)} / {(3000).toLocaleString(locale)}</small><button className="primary-button" disabled={busy}>{tr('Enviar contribuição','Submit contribution')}</button></form> : <div className="collab-closed"><span><NovaIcon name="branch" size={28} /></span><h3>{tr('Contribuições fechadas','Contributions closed')}</h3><p>{tr('O autor pode reabrir essa opção no futuro.','The author may reopen contributions later.')}</p></div>}

            {hub.permissions.is_owner ? <form className="collaborator-invite-form" id="work-team" onSubmit={invite}><p className="eyebrow">{tr('Equipe da obra','Work team')}</p><h2>{tr('Convidar colaborador','Invite collaborator')}</h2><label>{tr('Usuário','Username')}<input name="username" placeholder="@username" required /></label><label>{tr('Papel','Role')}<select name="role" defaultValue="REVIEWER"><option value="REVIEWER">{tr('Revisor','Reviewer')}</option><option value="EDITOR">{tr('Editor','Editor')}</option></select></label><button className="secondary-button" disabled={busy}>{tr('Enviar convite','Send invitation')}</button><div className="collaborator-list">{hub.collaborators.map((person) => <div key={person.user_id}><span>{person.display_name.slice(0,1).toUpperCase()}</span><div><strong>{person.display_name}</strong><small>@{person.username} · {person.role==='EDITOR'?tr('Editor','Editor'):tr('Revisor','Reviewer')} · {person.status==='PENDING'?tr('Pendente','Pending'):person.status==='ACCEPTED'?tr('Aceito','Accepted'):tr('Recusado','Declined')}</small></div></div>)}</div></form> : null}
          </aside>
        </div>
        {confirmDialog}
      </main>
    </>
  )
}
