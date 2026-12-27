'use client'
import Link from 'next/link'
import { FormEvent,useCallback,useEffect,useMemo,useState,useRef } from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {useUiLocale} from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'
import { sanitizeStoryHtml } from '@/lib/writer-draft'

type Chapter={id:string;title:string;position:number;word_count:number;content_html:string}
type Collaborator={user_id:string;username:string;display_name:string;role:'COAUTHOR'|'BETA_READER';status:string}
type Comment={id:string;chapter_id:string;author_id:string;username:string;display_name:string;anchor_text:string|null;body:string;status:'OPEN'|'RESOLVED';created_at:string}
type Payload={draft:{id:string;title:string;owner_id:string;updated_at:string};chapters:Chapter[];collaborators:Collaborator[];comments:Comment[]}

export function DraftReviewHub({draftId}:{draftId:string}){
 const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
 const supabase=useMemo(()=>createClient(),[])
 const [payload,setPayload]=useState<Payload|null>(null);const [userId,setUserId]=useState('');const [active,setActive]=useState('');const [message,setMessage]=useState('');const [loading,setLoading]=useState(true)
 const requestEpoch=useRef(0);const currentUser=useRef('');const sessionEpoch=useRef(0);const routeRef=useRef(draftId);routeRef.current=draftId
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState<Record<string,{anchor:string;body:string}>>({})
 const clearReview=useCallback(()=>{setPayload(null);setActive('');setMessage('');setBusy(false);setFeedback({})},[])
 const load=useCallback(async(hideWhileChecking=false)=>{
  const epoch=++requestEpoch.current
  if(hideWhileChecking){clearReview();setLoading(true)}
  try{
   const {data:auth,error:authError}=await getVerifiedBrowserUser(supabase)
   if(epoch!==requestEpoch.current)return
   const id=auth.user?.id||''
   if(id!==currentUser.current){++sessionEpoch.current;clearReview();currentUser.current=id}
   setUserId(id)
   if(authError||!id){clearReview();return}
   const {data,error}=await supabase.rpc('get_draft_review',{target_draft:draftId})
   if(epoch!==requestEpoch.current)return
   if(error||!data?.draft||data.draft.id!==draftId||!Array.isArray(data.chapters)||!Array.isArray(data.comments)||!Array.isArray(data.collaborators)){
    clearReview();return
   }
   const p=data as Payload;setPayload(p);setActive(cur=>p.chapters.some(c=>c.id===cur)?cur:p.chapters[0]?.id||'')
  }catch{if(epoch===requestEpoch.current)clearReview()}
  finally{if(epoch===requestEpoch.current)setLoading(false)}
 },[supabase,draftId,clearReview])
 useEffect(()=>{
  void load(true)
  let timer:ReturnType<typeof setTimeout>|undefined
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==='INITIAL_SESSION')return
   const id=session?.user.id||''
   if(event!=='SIGNED_OUT'&&id===currentUser.current)return
   ++requestEpoch.current;++sessionEpoch.current;clearReview();setUserId(id);currentUser.current=id
   setLoading(!!id)
   clearTimeout(timer)
   if(id)timer=setTimeout(()=>void load(true),0)
  })
  const revalidate=()=>{if(document.visibilityState==='visible')void load(true)}
  window.addEventListener('focus',revalidate);document.addEventListener('visibilitychange',revalidate)
  return()=>{++requestEpoch.current;++sessionEpoch.current;currentUser.current='';clearTimeout(timer);subscription.unsubscribe();window.removeEventListener('focus',revalidate);document.removeEventListener('visibilitychange',revalidate)}
 },[supabase,load,clearReview])
 useEffect(()=>{if(!payload)return;const channel=supabase.channel('draft-review-'+draftId).on('postgres_changes',{event:'*',schema:'public',table:'draft_inline_comments',filter:'draft_id=eq.'+draftId},()=>void load()).subscribe();return()=>{void supabase.removeChannel(channel)}},[supabase,draftId,payload?.draft.id,load])
 // Bind form writes and their callbacks to the same verified identity and
 // draft route. Never reload an older review after an account change.
 async function act(operation:()=>PromiseLike<{error:unknown}>,success?:()=>void,deniedReload=false){
  const actor=userId,epoch=sessionEpoch.current,route=draftId
  const current=()=>!!actor&&currentUser.current===actor&&sessionEpoch.current===epoch&&routeRef.current===route
  if(!current()||busy)return
  setBusy(true)
  try{
   const verified=(await getVerifiedBrowserUser(supabase)).data.user?.id
   if(verified!==actor||!current())return
   const {error}=await operation()
   if(!current())return
   if(error){setMessage('Não foi possível concluir esta ação.');if(deniedReload)await load(true);return}
   success?.();await load()
  }catch{if(current())setMessage('Não foi possível concluir esta ação.')}
  finally{if(current())setBusy(false)}
 }
 async function invite(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(payload?.draft.owner_id!==userId)return
  const f=e.currentTarget,fd=new FormData(f)
  await act(()=>supabase.rpc('invite_draft_collaborator',{target_draft:draftId,target_username:String(fd.get('username')||''),target_role:String(fd.get('role')||'BETA_READER')}),()=>{f.reset();setMessage('Convite enviado.')})
 }
 async function comment(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const target=active;if(!target||!payload?.chapters.some(c=>c.id===target))return
  const draft=feedback[target];if(!draft?.body.trim())return
  await act(()=>supabase.rpc('add_draft_inline_comment',{target_draft:draftId,target_chapter:target,anchor:draft.anchor,comment_body:draft.body}),()=>{setFeedback(prev=>{const next={...prev};delete next[target];return next});setMessage('Comentário enviado.')})
 }
 async function resolve(id:string,status:boolean){
  if(!payload?.comments.some(c=>c.id===id))return
  await act(()=>supabase.rpc('resolve_draft_inline_comment',{target_comment:id,resolved:status}),undefined,true)
 }
 if(loading)return <><NovaHeader title={tr("Revisão","Review")}/><main className="draft-review-page"><div className="studio-loading"><span/><h1>{tr('Abrindo revisão…','Opening review…')}</h1></div></main></>
 if(!payload)return <><NovaHeader title={tr("Revisão","Review")}/><main className="draft-review-page"><section className="library-empty"><h1>{tr('Sem acesso a este rascunho.','No access to this draft.')}</h1><Link className="primary-button" href="/collaboration">{tr('Voltar','Back')}</Link></section></main></>
 const chapter=payload.chapters.find(c=>c.id===active)||payload.chapters[0]
 const owner=payload.draft.owner_id===userId
 const comments=payload.comments.filter(c=>c.chapter_id===chapter?.id)
 const feedbackDraft=feedback[chapter?.id||'']||{anchor:'',body:''}
 const changeFeedback=(field:'anchor'|'body',value:string)=>{if(chapter)setFeedback(prev=>({...prev,[chapter.id]:{...(prev[chapter.id]||{anchor:'',body:''}),[field]:value}}))}
 return <><NovaHeader title={tr("Revisão","Review")}/><main className="draft-review-page"><header><div><p className="eyebrow">{tr('Beta reader & coautoria','Beta reading & co-authorship')}</p><h1>{payload.draft.title||tr('Rascunho sem título','Untitled draft')}</h1><p>{tr('Feedback privado antes da publicação.','Private feedback before publication.')}</p></div><div>{owner?<Link className="primary-button" href={'/write/'+draftId}>{tr('Abrir Writer','Open Writer')}</Link>:null}<Link className="secondary-button" href="/collaboration">{tr('Colaborações','Collaborations')}</Link></div></header>
 {owner?<section className="draft-invite-card"><form onSubmit={invite}><div><h2>{tr('Convidar colaborador','Invite collaborator')}</h2><p>{tr('Use o username do Archive Nova.','Use their Archive Nova username.')}</p></div><label>{tr("Usuário","Username")}<input aria-label={tr("Usuário","Username")} name="username" placeholder="@username" required disabled={busy}/></label><label>{tr("Papel na equipe","Team role")}<select aria-label={tr("Papel na equipe","Team role")} name="role" disabled={busy}><option value="BETA_READER">Beta reader</option><option value="COAUTHOR">{tr('Coautor','Co-author')}</option></select></label><button className="primary-button" disabled={busy}>{tr('Enviar convite','Send invitation')}</button></form><p className="draft-role-guide">{tr("Leitores beta leem e enviam feedback; coautores podem colaborar no texto. O acesso depende do convite aceito.","Beta readers can read and leave feedback; co-authors can collaborate on the text. Access depends on the accepted invitation.")}</p><div className="draft-team">{payload.collaborators.map(c=><span key={c.user_id}><b>{c.display_name}</b><small>@{c.username} · {c.role==='COAUTHOR'?tr('Coautor','Co-author'):tr('Leitor beta','Beta reader')} · {c.status==='PENDING'?tr('Pendente','Pending'):c.status==='ACCEPTED'?tr('Aceito','Accepted'):c.status==='DECLINED'?tr('Recusado','Declined'):c.status}</small></span>)}</div></section>:null}
 <div className="draft-review-layout"><aside aria-label={tr('Capítulos','Chapters')}>{payload.chapters.map(c=><button key={c.id} className={c.id===chapter?.id?'active':''} aria-pressed={c.id===chapter?.id} disabled={busy} onClick={()=>setActive(c.id)}><b>{String(c.position).padStart(2,'0')}</b><span>{c.title||tr('Sem título','Untitled')}</span><small>{c.word_count.toLocaleString(locale)} {tr('palavras','words')}</small></button>)}</aside><section><article className="draft-review-paper"><h2>{chapter?.title|| (chapter?tr('Capítulo','Chapter')+' '+chapter.position:tr('Nenhum capítulo','No chapters'))}</h2><div className="reader-rich-text" dangerouslySetInnerHTML={{__html:sanitizeStoryHtml(chapter?.content_html||'')}}/></article>
 <section className="draft-feedback"><header><h2>{tr('Comentários da revisão','Review comments')}</h2><span>{comments.filter(c=>c.status==='OPEN').length} {tr('abertos','open')}</span></header>{chapter?<form onSubmit={comment}><p className="draft-feedback-context">{tr('Feedback para:','Feedback for:')} <strong>{chapter.title||tr('Capítulo','Chapter')+' '+chapter.position}</strong></p><label>{tr('Trecho opcional','Optional excerpt')}<input aria-label={tr("Trecho opcional","Optional excerpt")} name="anchor" maxLength={500} placeholder={tr('Trecho/âncora opcional','Optional excerpt')} value={feedbackDraft.anchor} onChange={e=>changeFeedback('anchor',e.target.value)} disabled={busy}/></label><label>{tr('Seu feedback','Your feedback')}<textarea aria-label={tr("Seu feedback","Your feedback")} name="body" required rows={4} maxLength={12000} placeholder={tr('Comentário, sugestão ou dúvida…','Comment, suggestion or question…')} value={feedbackDraft.body} onChange={e=>changeFeedback('body',e.target.value)} disabled={busy}/></label><small className="feedback-count">{feedbackDraft.body.length.toLocaleString(locale)} / {(12000).toLocaleString(locale)}</small><button className="primary-button" disabled={busy||!feedbackDraft.body.trim()}>{tr('Comentar','Comment')}</button></form>:<p>{tr('Selecione um capítulo para enviar feedback.','Select a chapter to leave feedback.')}</p>}<div>{comments.map(c=><article key={c.id} className={c.status==='RESOLVED'?'resolved':''}><header><strong>{c.display_name}</strong><small>@{c.username} · {new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'}).format(new Date(c.created_at))}</small></header>{c.anchor_text?<blockquote>{c.anchor_text}</blockquote>:null}<p>{c.body}</p><button disabled={busy} onClick={()=>void resolve(c.id,c.status!=='RESOLVED')}>{c.status==='RESOLVED'?tr('Reabrir','Reopen'):tr('Resolver','Resolve')}</button></article>)}</div></section></section></div>
 {message?<div className="reader-page-toast" role="status">{locale==='en'?({'Convite enviado.':'Invitation sent.','Comentário enviado.':'Comment sent.','Não foi possível concluir esta ação.':'Could not complete this action.'} as Record<string,string>)[message]||message:message}</div>:null}</main></>
}
