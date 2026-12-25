'use client'

import Link from 'next/link'
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'

type QueueItem={id:number;code:string;category:string;priority:string;status:string;subject:string;assigned_to:string|null;last_message_at:string;created_at:string;requester_username:string;requester_display_name:string;assigned_username:string|null;message_count:number}
type Message={id:number;author_role:'USER'|'STAFF'|'SYSTEM';author_username:string|null;author_display_name:string|null;body:string;created_at:string}
type TicketPayload={ticket:{id:number;code:string;category:string;priority:string;status:string;subject:string;assigned_to:string|null;created_at:string;updated_at:string};messages:Message[]}

const STATUSES=['OPEN','IN_PROGRESS','WAITING_USER','RESOLVED','CLOSED']
const PRIORITIES=['LOW','NORMAL','HIGH','URGENT']
function dt(value:string){return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value))}

export function NovaCareStaff(){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'novacare-staff')
  if(!ready)return <StaffLoading/>
  if(!supabase||!viewer)return <StaffGate/>
  return <StaffSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function StaffLoading(){return <><NovaHeader title="NovaCare Staff"/><main className="novacare-page"><div className="studio-loading"><span/><h1>Abrindo fila…</h1></div></main></>}
function StaffGate(){return <><NovaHeader title="NovaCare Staff"/><main className="novacare-page"><section className="studio-gate"><span><NovaIcon name="shield" size={32}/></span><h1>Área restrita.</h1><p>Somente moderadores e administradores podem responder chamados.</p><Link className="primary-button" href="/sac">Ir para meu SAC</Link></section></main></>}
function StaffSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {id:viewerId,isCurrent,authorize}=viewer
  const listVersion=useRef(0),ticketVersion=useRef(0),activeTicket=useRef<number|null>(null),mutation=useRef(false),replyRef=useRef('')

  const [role,setRole]=useState('USER')
  const [queue,setQueue]=useState<QueueItem[]>([])
  const [selected,setSelected]=useState<TicketPayload|null>(null)
  const [filter,setFilter]=useState('');const filterRef=useRef('');filterRef.current=filter
  const [reply,setReply]=useState('')
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const rpc=useCallback(async(name:string,args:Record<string,unknown>)=>{
    const token=await authorize()
    if(!token){if(isCurrent())setRole('USER');return {data:null,error:{message:'SESSION_CHANGED'}}}
    const result=await supabase.rpc(name,args).setHeader('Authorization','Bearer '+token)
    if(!isCurrent())return {data:null,error:{message:'SESSION_CHANGED'}}
    if(result.error?.message==='STAFF_ONLY')setRole('USER')
    return result
  },[supabase,authorize,isCurrent])
  const loadQueue=useCallback(async(nextFilter:string)=>{
    if(!isCurrent())return
    const version=++listVersion.current
    const {data,error:rpcError}=await rpc('support_staff_queue',{status_filter:nextFilter||null,limit_count:150})
    if(!isCurrent()||version!==listVersion.current)return
    if(rpcError){setQueue([]);setError('Não foi possível carregar a fila do SAC.');return}
    setQueue(Array.isArray(data)?data as QueueItem[]:[])
  },[rpc,isCurrent])
  async function loadTicket(id:number,preserveReply=false){
    if(!isCurrent())return
    const version=++ticketVersion.current;activeTicket.current=id
    setBusy('ticket-'+id);setError('')
    if(!preserveReply){setSelected(null);setReply('');replyRef.current=''}
    const {data,error:rpcError}=await rpc('get_support_ticket',{target_ticket:id})
    if(!isCurrent()||version!==ticketVersion.current||activeTicket.current!==id)return
    setBusy('')
    const payload=data as TicketPayload|null
    if(rpcError||!payload||payload.ticket?.id!==id||!Array.isArray(payload.messages)){setSelected(null);setError('Não foi possível abrir esse chamado.');return}
    setSelected(payload)
  }
  const checkRole=useCallback(async()=>{
    const token=await authorize()
    if(!isCurrent())return false
    const response=token?await supabase.from('profiles').select('role,status').eq('id',viewerId).setHeader('Authorization','Bearer '+token).maybeSingle():null
    if(!isCurrent())return false
    const nextRole=!response?.error&&response?.data?.status==='ACTIVE'?String(response.data.role||'USER'):'USER'
    setRole(nextRole)
    if(!['ADMIN','MODERATOR'].includes(nextRole)){++listVersion.current;++ticketVersion.current;activeTicket.current=null;setQueue([]);setSelected(null);setReply('');replyRef.current='';return false}
    return true
  },[authorize,isCurrent,supabase,viewerId])
  useEffect(()=>{
    let active=true
    void (async()=>{if(await checkRole()&&active)await loadQueue('');if(active&&isCurrent())setLoading(false)})()
    const focus=()=>{void checkRole().then(ok=>{if(ok&&isCurrent())void loadQueue(filterRef.current)})}
    window.addEventListener('focus',focus)
    return()=>{active=false;++listVersion.current;++ticketVersion.current;window.removeEventListener('focus',focus)}
  },[checkRole,loadQueue,isCurrent])
  async function updateTicket(status?:string,priority?:string,assign=false){
    if(!selected||mutation.current||!isCurrent())return
    const id=selected.ticket.id,version=ticketVersion.current
    mutation.current=true;setBusy('update');setError('');setNotice('')
    try{
      const {error:rpcError}=await rpc('support_staff_update_ticket',{target_ticket:id,next_status:status||null,next_priority:priority||null,assign_to_self:assign})
      if(!isCurrent())return
      if(rpcError){setError('Não foi possível atualizar o chamado.');return}
      await Promise.all([activeTicket.current===id&&ticketVersion.current===version?loadTicket(id,true):Promise.resolve(),loadQueue(filterRef.current)])
      if(isCurrent())setNotice('Chamado atualizado.')
    }finally{mutation.current=false;if(isCurrent()&&activeTicket.current===id)setBusy('')}
  }
  async function sendReply(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!selected||!reply.trim()||mutation.current||!isCurrent())return
    const id=selected.ticket.id,version=ticketVersion.current,submitted=reply
    mutation.current=true;setBusy('reply');setError('')
    try{
      const {error:rpcError}=await rpc('reply_support_ticket',{target_ticket:id,message_body:submitted.trim()})
      if(!isCurrent())return
      if(rpcError){setError('Não foi possível responder.');return}
      if(activeTicket.current===id&&version===ticketVersion.current){
        if(replyRef.current===submitted){setReply('');replyRef.current=''}
        await loadTicket(id,true)
      }
      await loadQueue(filterRef.current)
    }finally{mutation.current=false;if(isCurrent()&&activeTicket.current===id)setBusy('')}
  }

  if(loading)return <StaffLoading/>
  if(!['ADMIN','MODERATOR'].includes(role))return <StaffGate/>

  return <>
    <NovaHeader title="NovaCare Staff"/>
    <main className="novacare-page staff">
      <section className="novacare-hero staff nova-glow-surface"><div><p className="eyebrow">NovaCare · Atendimento</p><h1>Central de chamados</h1><p>Priorize casos urgentes, assuma atendimentos e mantenha decisões registradas.</p></div><Link className="secondary-button" href="/moderation"><NovaIcon name="shield" size={16}/> Moderação</Link></section>
      {error?<div className="studio-alert error">{error}</div>:null}
      {notice?<div className="studio-alert success">{notice}</div>:null}

      <div className="novacare-staff-toolbar">
        <div className="segmented"><button className={!filter?'active':''} onClick={()=>{setFilter('');void loadQueue('')}}>Todos</button>{STATUSES.slice(0,4).map(item=><button key={item} className={filter===item?'active':''} onClick={()=>{setFilter(item);void loadQueue(item)}}>{item.replaceAll('_',' ')}</button>)}</div>
        <strong>{queue.length} chamados</strong>
      </div>

      <div className="novacare-layout staff">
        <aside className="novacare-list">{queue.length?queue.map(item=><button key={item.id} className={selected?.ticket.id===item.id?'active':''} onClick={()=>void loadTicket(item.id)}>
          <div><span>{item.code}</span><b className={'ticket-priority '+item.priority.toLowerCase()}>{item.priority}</b></div>
          <strong>{item.subject}</strong><small>{item.requester_display_name+' · '+item.status.replaceAll('_',' ')+' · '+dt(item.last_message_at)}</small>
        </button>):<div className="novacare-empty"><NovaIcon name="check" size={25}/><strong>Fila limpa</strong><span>Nenhum chamado neste filtro.</span></div>}</aside>

        <section className="novacare-thread">
          {selected?<><header><div><span>{selected.ticket.code+' · '+selected.ticket.category}</span><h2>{selected.ticket.subject}</h2></div><b className={'ticket-status '+selected.ticket.status.toLowerCase()}>{selected.ticket.status.replaceAll('_',' ')}</b></header>
            <div className="novacare-staff-controls">
              <button className="secondary-button" disabled={Boolean(busy)&&busy!=='reply'} onClick={()=>void updateTicket(undefined,undefined,true)}>Assumir</button>
              <select aria-label="Prioridade do chamado" disabled={Boolean(busy)} value={selected.ticket.priority} onChange={e=>void updateTicket(undefined,e.target.value,false)}>{PRIORITIES.map(p=><option key={p}>{p}</option>)}</select>
              <select aria-label="Estado do chamado" disabled={Boolean(busy)} value={selected.ticket.status} onChange={e=>void updateTicket(e.target.value,undefined,false)}>{STATUSES.map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select>
            </div>
            <div className="novacare-messages">{selected.messages.map(message=><article className={'novacare-message '+message.author_role.toLowerCase()} key={message.id}><div><strong>{message.author_role==='STAFF'?'Equipe · '+(message.author_display_name||message.author_username||'Staff'):message.author_display_name||message.author_username||'Sistema'}</strong><small>{dt(message.created_at)}</small></div><p>{message.body}</p></article>)}</div>
            <form className="novacare-reply" onSubmit={sendReply}><textarea aria-label="Resposta da equipe" value={reply} onChange={e=>{replyRef.current=e.target.value;setReply(e.target.value)}} rows={4} placeholder="Resposta da equipe…" maxLength={12000}/><button className="primary-button" disabled={busy==='reply'||!reply.trim()}>{busy==='reply'?'Enviando…':'Responder como equipe'}</button></form>
          </>:<div className="novacare-thread-empty"><span>✦</span><h2>Selecione um chamado</h2><p>Os controles de atendimento aparecerão aqui.</p></div>}
        </section>
      </div>
    </main>
  </>
}
