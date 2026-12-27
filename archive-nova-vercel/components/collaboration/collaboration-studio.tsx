'use client'
import Link from 'next/link'
import {useMemo,useState} from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import {useUiLocale} from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'

type Owned={id:string;title:string;updated_at:string;collaborators:number}
type Shared={id:string;title:string;updated_at:string;role:'COAUTHOR'|'BETA_READER';status:'PENDING'|'ACCEPTED'|'DECLINED';owner_username:string;owner_display_name:string}

const EMPTY_ARGS={}
type StudioPayload={owned?:Owned[];shared?:Shared[]}
export function CollaborationStudio(){
 const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 const supabase=useMemo(()=>configured?createClient():null,[configured])
 const {payload,loading,error,load,viewerId,viewerIs,viewerReady,viewerKey}=useAuthorizedListPayload<StudioPayload>(supabase,'my_draft_collaborations',EMPTY_ARGS,'Não foi possível carregar suas colaborações.',true)
 if(configured&&(!viewerReady||viewerId&&loading))return <><NovaHeader title={tr("Colaboração","Collaboration")}/><main className="draft-collab-page"><div className="studio-loading"><span/><h1>{tr('Carregando colaborações…','Loading collaborations…')}</h1></div></main></>
 if(!supabase||!viewerId)return <><NovaHeader title={tr("Colaboração","Collaboration")}/><main className="draft-collab-page"><div className="studio-gate"><h1>{tr('Entre para ver suas colaborações.','Sign in to view your collaborations.')}</h1><Link className="primary-button" href="/explore?auth=login&return=%2Fcollaboration">{tr('Entrar','Sign in')}</Link></div></main></>
 if(error||!payload)return <><NovaHeader title={tr("Colaboração","Collaboration")}/><main className="draft-collab-page"><div className="studio-gate"><h1>{tr('Colaborações indisponíveis','Collaborations unavailable')}</h1><p>{tr("Não foi possível carregar suas colaborações.","Could not load your collaborations.")}</p><button className="primary-button" onClick={()=>void load()}>{tr('Tentar novamente','Try again')}</button></div></main></>
 return <StudioSession key={viewerKey} supabase={supabase} viewerId={viewerId} viewerIs={viewerIs} load={load} payload={payload}/>
}
function StudioSession({supabase,viewerId,viewerIs,load,payload}:{supabase:ReturnType<typeof createClient>;viewerId:string;viewerIs:(id:string|null)=>boolean;load:(retainCurrent?:boolean)=>Promise<void>;payload:StudioPayload}){
 const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
 const owned=Array.isArray(payload.owned)?payload.owned:[],shared=Array.isArray(payload.shared)?payload.shared:[]
 const [message,setMessage]=useState<'accepted'|'declined'|'error'|''>(''),[busy,setBusy]=useState(false)
 const pending=shared.filter(row=>row.status==='PENDING'),accepted=shared.filter(row=>row.status==='ACCEPTED'),declined=shared.filter(row=>row.status==='DECLINED')
 async function respond(id:string,accept:boolean){
  if(busy||!viewerIs(viewerId)||!shared.some(row=>row.id===id&&row.status==='PENDING'))return
  setBusy(true);setMessage('')
  try{
   const checked=(await getVerifiedBrowserUser(supabase)).data.user?.id
   if(checked!==viewerId||!viewerIs(viewerId))return
   const {error}=await supabase.rpc('respond_draft_invite',{target_draft:id,accept_invite:accept})
   if(!viewerIs(viewerId))return
   if(error)setMessage('error')
   else{setMessage(accept?'accepted':'declined');await load(true)}
  }catch{if(viewerIs(viewerId))setMessage('error')}
  finally{if(viewerIs(viewerId))setBusy(false)}
 }
 const renderShared=(d:Shared)=><article key={d.id}><div><strong>{d.title||tr('Sem título','Untitled')}</strong>{d.status!=='DECLINED'?<p>{tr('por','by')} @{d.owner_username} · {d.role==='COAUTHOR'?tr('Coautor','Co-author'):tr('Leitor beta','Beta reader')}</p>:null}<small className={'collab-status '+d.status.toLowerCase()}>{d.status==='PENDING'?tr('Pendente','Pending'):d.status==='ACCEPTED'?tr('Aceito','Accepted'):tr('Sem acesso ao rascunho','No access to draft')}</small>{d.status==='PENDING'?<p>{d.role==='COAUTHOR'?tr('Pode colaborar no texto e na revisão.','Can collaborate on the text and review.'):tr('Pode ler e enviar feedback privado.','Can read and leave private feedback.')}</p>:null}</div><div>{d.status==='PENDING'?<><button className="primary-button" disabled={busy} onClick={()=>void respond(d.id,true)}>{tr('Aceitar','Accept')}</button><button className="secondary-button" disabled={busy} onClick={()=>void respond(d.id,false)}>{tr('Recusar','Decline')}</button></>:d.status==='ACCEPTED'?<>{d.role==='COAUTHOR'?<Link className="secondary-button" href={'/write/'+d.id}>{tr('Abrir Writer','Open Writer')}</Link>:null}<Link className="primary-button" href={'/write/'+d.id+'/collaborate'}>{tr('Revisar','Review')}</Link></>:null}</div></article>
 return <><NovaHeader title={tr("Colaboração","Collaboration")}/><main className="draft-collab-page"><header><div><p className="eyebrow">Writer Cloud</p><h1>{tr('Colaboração','Collaboration')}</h1><p>{tr('Escreva com coautores ou compartilhe rascunhos para revisão antes de publicar.','Write with co-authors or share drafts for feedback before publishing.')}</p></div><Link className="primary-button" href="/write">{tr('Novo rascunho','New draft')}</Link></header>
 <div className="collab-studio-summary" aria-label={tr('Resumo de colaboração','Collaboration summary')}><div><span>{tr('Seus rascunhos','Your drafts')}</span><strong>{owned.length}</strong></div><div><span>{tr('Convites pendentes','Pending invites')}</span><strong>{pending.length}</strong></div><div><span>{tr('Compartilhados ativos','Active shared drafts')}</span><strong>{accepted.length}</strong></div></div>
 {message?<p className="collab-studio-message" role={message==='error'?'alert':'status'}>{message==='accepted'?tr('Convite aceito.','Invitation accepted.'):message==='declined'?tr('Convite recusado.','Invitation declined.'):tr('Não foi possível responder ao convite.','Could not respond to the invitation.')}</p>:null}
 <section className="collab-studio-section"><header><h2>{tr('Convites pendentes','Pending invitations')}</h2><span>{pending.length}</span></header><div>{pending.length?pending.map(renderShared):<p className="collab-studio-empty">{tr('Não há convites esperando sua resposta.','No invitations are waiting for your response.')}</p>}</div></section>
 <section className="collab-studio-section"><header><h2>{tr('Seus rascunhos','Your drafts')}</h2><span>{owned.length}</span></header><div>{!owned.length?<p className="collab-studio-empty">{tr('Crie um rascunho para organizar sua equipe e receber feedback.','Create a draft to organize your team and receive feedback.')}</p>:null}{owned.map(d=><article key={d.id}><div><strong>{d.title||tr('Sem título','Untitled')}</strong><small>{d.collaborators} {tr('colaborador(es)','collaborator(s)')}</small></div><div><Link className="secondary-button" href={'/write/'+d.id}>{tr('Editar','Edit')}</Link><Link className="primary-button" href={'/write/'+d.id+'/collaborate'}>{tr('Equipe e feedback','Team and feedback')}</Link></div></article>)}</div></section>
 <section className="collab-studio-section"><header><h2>{tr('Compartilhados com você','Shared with you')}</h2><span>{accepted.length}</span></header><div>{accepted.length?accepted.map(renderShared):<p className="collab-studio-empty">{tr('Os rascunhos compartilhados aceitos aparecem aqui.','Accepted shared drafts appear here.')}</p>}</div></section>
 {declined.length?<details className="collab-studio-section collab-declined"><summary>{tr('Convites recusados','Declined invitations')} ({declined.length})</summary><div>{declined.map(renderShared)}</div></details>:null}
 </main></>
}
