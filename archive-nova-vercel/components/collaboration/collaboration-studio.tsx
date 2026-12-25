'use client'
import Link from 'next/link'
import {useMemo,useState} from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import { NovaHeader } from '@/components/shared/nova-header'

type Owned={id:string;title:string;updated_at:string;collaborators:number}
type Shared={id:string;title:string;updated_at:string;role:'COAUTHOR'|'BETA_READER';status:'PENDING'|'ACCEPTED'|'DECLINED';owner_username:string;owner_display_name:string}

const EMPTY_ARGS={}
type StudioPayload={owned?:Owned[];shared?:Shared[]}
export function CollaborationStudio(){
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 const supabase=useMemo(()=>configured?createClient():null,[configured])
 const {payload,loading,error,load,viewerId,viewerIs,viewerReady,viewerKey}=useAuthorizedListPayload<StudioPayload>(supabase,'my_draft_collaborations',EMPTY_ARGS,'Não foi possível carregar suas colaborações.',true)
 if(configured&&(!viewerReady||viewerId&&loading))return <><NovaHeader title="Colaboração"/><main className="draft-collab-page"><div className="studio-loading"><span/><h1>Carregando colaborações…</h1></div></main></>
 if(!supabase||!viewerId)return <><NovaHeader title="Colaboração"/><main className="draft-collab-page"><div className="studio-gate"><h1>Entre para ver suas colaborações.</h1><Link className="primary-button" href="/explore?auth=login&return=%2Fcollaboration">Entrar</Link></div></main></>
 if(error||!payload)return <><NovaHeader title="Colaboração"/><main className="draft-collab-page"><div className="studio-gate"><h1>Colaborações indisponíveis</h1><p>{error}</p><button className="primary-button" onClick={()=>void load()}>Tentar novamente</button></div></main></>
 return <StudioSession key={viewerKey} supabase={supabase} viewerId={viewerId} viewerIs={viewerIs} load={load} payload={payload}/>
}
function StudioSession({supabase,viewerId,viewerIs,load,payload}:{supabase:ReturnType<typeof createClient>;viewerId:string;viewerIs:(id:string|null)=>boolean;load:(retainCurrent?:boolean)=>Promise<void>;payload:StudioPayload}){
 const owned=Array.isArray(payload.owned)?payload.owned:[],shared=Array.isArray(payload.shared)?payload.shared:[]
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 async function respond(id:string,accept:boolean){
  if(busy||!viewerIs(viewerId)||!shared.some(row=>row.id===id&&row.status==='PENDING'))return
  setBusy(true);setMessage('')
  try{
   const checked=(await getVerifiedBrowserUser(supabase)).data.user?.id
   if(checked!==viewerId||!viewerIs(viewerId))return
   const {error}=await supabase.rpc('respond_draft_invite',{target_draft:id,accept_invite:accept})
   if(!viewerIs(viewerId))return
   if(error)setMessage('Não foi possível responder ao convite.')
   else{setMessage(accept?'Convite aceito.':'Convite recusado.');await load(true)}
  }catch{if(viewerIs(viewerId))setMessage('Não foi possível responder ao convite.')}
  finally{if(viewerIs(viewerId))setBusy(false)}
 }
 return <><NovaHeader title="Colaboração"/><main className="draft-collab-page"><header><div><p className="eyebrow">Writer Cloud</p><h1>Colaboração</h1><p>Escreva com coautores ou compartilhe rascunhos para revisão antes de publicar.</p></div><Link className="primary-button" href="/write">Novo rascunho</Link></header>
 <>
 <section className="collab-studio-section"><header><h2>Seus rascunhos</h2><span>{owned.length}</span></header><div>{!owned.length?<p className="collab-studio-empty">Crie um rascunho para organizar sua equipe e receber feedback.</p>:null}{owned.map(d=><article key={d.id}><div><strong>{d.title||'Sem título'}</strong><small>{d.collaborators} colaborador(es)</small></div><div><Link className="secondary-button" href={'/write/'+d.id}>Editar</Link><Link className="primary-button" href={'/write/'+d.id+'/collaborate'}>Equipe e feedback</Link></div></article>)}</div></section>
 <section className="collab-studio-section"><header><h2>Compartilhados com você</h2><span>{shared.length}</span></header><div>{!shared.length?<p className="collab-studio-empty">Seus convites e rascunhos compartilhados aparecerão aqui.</p>:null}{shared.map(d=><article key={d.id}><div><strong>{d.title||'Sem título'}</strong>{d.status!=='DECLINED'?<p>por @{d.owner_username} · {d.role==='COAUTHOR'?'Coautor':'Beta reader'}</p>:null}<small>{d.status==='PENDING'?'Pendente':d.status==='ACCEPTED'?'Aceito':'Sem acesso ao rascunho'}</small></div><div>{d.status==='PENDING'?<><button className="primary-button" disabled={busy} onClick={()=>void respond(d.id,true)}>Aceitar</button><button className="secondary-button" disabled={busy} onClick={()=>void respond(d.id,false)}>Recusar</button></>:d.status==='ACCEPTED'?<>{d.role==='COAUTHOR'?<Link className="secondary-button" href={'/write/'+d.id}>Abrir Writer</Link>:null}<Link className="primary-button" href={'/write/'+d.id+'/collaborate'}>Revisar</Link></>:null}</div></article>)}</div></section></>
 {message?<div className="reader-page-toast" role="status">{message}</div>:null}</main></>
}
