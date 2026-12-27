'use client'

import Link from 'next/link'
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import {useUiLocale} from '@/components/shared/ui-locale'

type QueueItem={id:number;code:string;category:string;priority:string;status:string;subject:string;assigned_to:string|null;last_message_at:string;created_at:string;requester_username:string;requester_display_name:string;assigned_username:string|null;message_count:number}
type Message={id:number;author_role:'USER'|'STAFF'|'SYSTEM';author_username:string|null;author_display_name:string|null;body:string;created_at:string}
type TicketPayload={ticket:{id:number;code:string;category:string;priority:string;status:string;subject:string;assigned_to:string|null;created_at:string;updated_at:string};messages:Message[]}

const STATUSES=['OPEN','IN_PROGRESS','WAITING_USER','RESOLVED','CLOSED']
const PRIORITIES=['LOW','NORMAL','HIGH','URGENT']
const LABELS:Record<string,[string,string]>={
 OPEN:['Aberto','Open'],IN_PROGRESS:['Em atendimento','In progress'],WAITING_USER:['Aguardando usuário','Waiting for user'],RESOLVED:['Resolvido','Resolved'],CLOSED:['Encerrado','Closed'],
 LOW:['Baixa','Low'],NORMAL:['Normal','Normal'],HIGH:['Alta','High'],URGENT:['Urgente','Urgent'],
 ACCOUNT:['Conta e acesso','Account and access'],CONTENT:['Obras e conteúdo','Works and content'],BUG:['Erro / bug','Error / bug'],MODERATION:['Moderação','Moderation'],PRIVACY:['Privacidade','Privacy'],BILLING:['Pagamento / apoio','Payment / support'],SUGGESTION:['Sugestão','Suggestion'],OTHER:['Outro','Other'],
}
const MESSAGES:Record<string,[string,string]>={
 update:['Não foi possível atualizar o chamado.','Could not update the ticket.'],
 reply:['Não foi possível responder.','Could not send the reply.'],
 updated:['Chamado atualizado.','Ticket updated.'],
 sent:['Resposta enviada.','Reply sent.'],
}
function useStaffCopy(){
 const {locale}=useUiLocale(),en=locale==='en'
 const tr=(pt:string,english:string)=>en?english:pt
 return {tr,locale,label:(value:string)=>LABELS[value]?.[en?1:0]||value,msg:(value:string)=>MESSAGES[value]?.[en?1:0]||value,dt:(value:string)=>{const d=new Date(value);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'}).format(d)}}
}

export function NovaCareStaff(){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'novacare-staff')
  if(!ready)return <StaffLoading/>
  if(!supabase||!viewer)return <StaffGate/>
  return <StaffSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function StaffLoading(){const {tr}=useStaffCopy();return <><NovaHeader title="NovaCare Staff"/><main className="novacare-page"><div className="studio-loading" role="status"><span/><h1>{tr("Abrindo fila…","Opening queue…")}</h1></div></main></>}
function StaffGate(){const {tr}=useStaffCopy();return <><NovaHeader title="NovaCare Staff"/><main className="novacare-page"><section className="studio-gate"><span><NovaIcon name="shield" size={32}/></span><h1>{tr("Área restrita.","Restricted area.")}</h1><p>{tr("Somente moderadores e administradores podem responder chamados.","Only moderators and administrators can reply to support tickets.")}</p><Link className="primary-button" href="/sac">{tr("Ir para meu SAC","Go to my support")}</Link></section></main></>}
function StaffSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {id:viewerId,isCurrent,authorize}=viewer
  const {tr,locale,label,msg,dt}=useStaffCopy()
  const listVersion=useRef(0),ticketVersion=useRef(0),activeTicket=useRef<number|null>(null),mutation=useRef(false),replyRef=useRef('')

  const queueElement=useRef<HTMLElement>(null),threadElement=useRef<HTMLElement>(null)
  const jumpTo=(element:HTMLElement|null)=>{if(!element)return;element.focus({preventScroll:true});element.scrollIntoView({block:'start',behavior:'auto'})}
  const [role,setRole]=useState('USER')
  const [queue,setQueue]=useState<QueueItem[]>([])
  const [selected,setSelected]=useState<TicketPayload|null>(null)
  const [filter,setFilter]=useState('');const filterRef=useRef('');filterRef.current=filter
  const [reply,setReply]=useState('')
  const [loading,setLoading]=useState(true)
  const [queueState,setQueueState]=useState<'loading'|'ready'|'error'>('loading')
  const [threadState,setThreadState]=useState<'idle'|'loading'|'ready'|'error'>('idle')
  const [ticketTarget,setTicketTarget]=useState<number|null>(null)
  const [busy,setBusy]=useState<'reply'|'update'|''>('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const rpc=useCallback(async(name:string,args:Record<string,unknown>)=>{
    const token=await authorize()
    if(!token){if(isCurrent())setRole('USER');return {data:null,error:{message:'SESSION_CHANGED'}}}
    try{
      const result=await supabase.rpc(name,args).setHeader('Authorization','Bearer '+token)
      if(!isCurrent())return {data:null,error:{message:'SESSION_CHANGED'}}
      if(result.error?.message==='STAFF_ONLY')setRole('USER')
      return result
    }catch{return {data:null,error:{message:'REQUEST_FAILED'}}}
  },[supabase,authorize,isCurrent])
  const loadQueue=useCallback(async(nextFilter:string)=>{
    if(!isCurrent())return
    const version=++listVersion.current
    setQueueState('loading')
    const {data,error:rpcError}=await rpc('support_staff_queue',{status_filter:nextFilter||null,limit_count:150})
    if(!isCurrent()||version!==listVersion.current)return
    if(rpcError||!Array.isArray(data)){setQueue([]);setQueueState('error');return}
    setQueue(data as QueueItem[]);setQueueState('ready')
  },[rpc,isCurrent])
  async function loadTicket(id:number,preserveReply=false){
    if(!isCurrent())return
    const version=++ticketVersion.current;activeTicket.current=id
    setThreadState('loading');setTicketTarget(id);setError('');setNotice('')
    if(!preserveReply){setSelected(null);setReply('');replyRef.current=''}
    const {data,error:rpcError}=await rpc('get_support_ticket',{target_ticket:id})
    if(!isCurrent()||version!==ticketVersion.current||activeTicket.current!==id)return
    const payload=data as TicketPayload|null
    if(rpcError||!payload||payload.ticket?.id!==id||!Array.isArray(payload.messages)){setSelected(null);setThreadState('error');return}
    setSelected(payload);setThreadState('ready')
  }
  const checkRole=useCallback(async()=>{
    const token=await authorize()
    if(!isCurrent())return false
    const response=token?await supabase.from('profiles').select('role,status').eq('id',viewerId).setHeader('Authorization','Bearer '+token).maybeSingle():null
    if(!isCurrent())return false
    const nextRole=!response?.error&&response?.data?.status==='ACTIVE'?String(response.data.role||'USER'):'USER'
    setRole(nextRole)
    if(!['ADMIN','MODERATOR'].includes(nextRole)){++listVersion.current;++ticketVersion.current;activeTicket.current=null;setQueue([]);setSelected(null);setReply('');setTicketTarget(null);setThreadState('idle');setQueueState('loading');setError('');setNotice('');replyRef.current='';return false}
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
    if(!selected||threadState!=='ready'||mutation.current||!isCurrent())return
    const id=selected.ticket.id,version=ticketVersion.current
    mutation.current=true;setBusy('update');setError('');setNotice('')
    try{
      const {error:rpcError}=await rpc('support_staff_update_ticket',{target_ticket:id,next_status:status||null,next_priority:priority||null,assign_to_self:assign})
      if(!isCurrent())return
      if(rpcError){if(activeTicket.current===id&&ticketVersion.current===version)setError('update');return}
      await Promise.all([activeTicket.current===id&&ticketVersion.current===version?loadTicket(id,true):Promise.resolve(),loadQueue(filterRef.current)])
      if(isCurrent()&&activeTicket.current===id)setNotice('updated')
    }finally{mutation.current=false;if(isCurrent())setBusy('')}
  }
  async function sendReply(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!selected||threadState!=='ready'||!reply.trim()||mutation.current||!isCurrent())return
    const id=selected.ticket.id,version=ticketVersion.current,submitted=reply
    mutation.current=true;setBusy('reply');setError('');setNotice('')
    try{
      const {error:rpcError}=await rpc('reply_support_ticket',{target_ticket:id,message_body:submitted.trim()})
      if(!isCurrent())return
      if(rpcError){if(activeTicket.current===id&&ticketVersion.current===version)setError('reply');return}
      if(activeTicket.current===id&&version===ticketVersion.current){
        if(replyRef.current===submitted){setReply('');replyRef.current=''}
        await loadTicket(id,true)
        if(isCurrent()&&activeTicket.current===id)setNotice('sent')
      }
      await loadQueue(filterRef.current)
    }finally{mutation.current=false;if(isCurrent())setBusy('')}
  }

  if(loading)return <StaffLoading/>
  if(!['ADMIN','MODERATOR'].includes(role))return <StaffGate/>

  const changeFilter=(next:string)=>{filterRef.current=next;setFilter(next);void loadQueue(next)}
  const controlsDisabled=Boolean(busy)||threadState!=='ready'
  return <>
    <NovaHeader title="NovaCare Staff"/>
    <main className="novacare-page staff novacare-staff-polish">
      <section className="novacare-hero staff nova-glow-surface"><div><p className="eyebrow">{tr('NovaCare · Atendimento','NovaCare · Support')}</p><h1>{tr('Central de chamados','Ticket center')}</h1><p>{tr('Priorize casos urgentes, assuma atendimentos e mantenha decisões registradas.','Prioritize urgent cases, take ownership and keep decisions documented.')}</p></div><Link className="secondary-button" href="/moderation"><NovaIcon name="shield" size={16}/> {tr('Moderação','Moderation')}</Link></section>
      <div className="novacare-staff-toolbar">
        <div className="segmented staff-filters" role="group" aria-label={tr('Filtrar por estado','Filter by status')}>
          <button type="button" aria-pressed={!filter} className={!filter?'active':''} onClick={()=>changeFilter('')}>{tr('Todos','All')}</button>
          {STATUSES.map(item=><button type="button" key={item} aria-pressed={filter===item} className={filter===item?'active':''} onClick={()=>changeFilter(item)}>{label(item)}</button>)}
        </div>
        <div className="staff-queue-summary">
          <span role="status">{queueState==='ready'?tr(queue.length+(queue.length===1?' chamado carregado':' chamados carregados'),queue.length+(queue.length===1?' ticket loaded':' tickets loaded')):queueState==='loading'?tr('Carregando fila…','Loading queue…'):tr('Fila indisponível','Queue unavailable')}</span>
          <button type="button" className="secondary-button" onClick={()=>void loadQueue(filterRef.current)}>{tr('Atualizar fila','Refresh queue')}</button>
          {ticketTarget!==null?<button type="button" className="secondary-button staff-jump" onClick={()=>jumpTo(threadElement.current)}>{tr('Ir à conversa','Go to conversation')}</button>:null}
        </div>
      </div>
      <div className="novacare-layout staff">
        <aside ref={queueElement} tabIndex={-1} className="novacare-list" aria-label={tr('Chamados carregados','Loaded tickets')} aria-busy={queueState==='loading'}>
          {queueState==='loading'?<div className="novacare-empty"><strong>{tr('Carregando chamados…','Loading tickets…')}</strong></div>:
          queueState==='error'?<div className="novacare-empty" role="alert"><strong>{tr('Não foi possível carregar a fila do SAC.','Could not load the support queue.')}</strong><button type="button" className="secondary-button" onClick={()=>void loadQueue(filterRef.current)}>{tr('Tentar novamente','Try again')}</button></div>:
          queue.length?queue.map(item=><button type="button" key={item.id} aria-pressed={ticketTarget===item.id} className={ticketTarget===item.id?'active':''} onClick={()=>void loadTicket(item.id)}>
            <div><span>{item.code}</span><b className={'ticket-priority '+item.priority.toLowerCase()}>{label(item.priority)}</b></div>
            <strong>{item.subject}</strong><small>{item.requester_display_name+' · '+label(item.status)+' · '+dt(item.last_message_at)}</small>
          </button>):<div className="novacare-empty"><NovaIcon name="check" size={25}/><strong>{tr('Fila limpa','Queue empty')}</strong><span>{tr('Nenhum chamado neste filtro.','No tickets in this filter.')}</span></div>}
        </aside>
        <section ref={threadElement} tabIndex={-1} className="novacare-thread" aria-label={tr('Conversa do chamado','Ticket conversation')} aria-busy={threadState==='loading'}>
          {ticketTarget!==null?<button type="button" className="secondary-button staff-jump staff-back" onClick={()=>jumpTo(queueElement.current)}>{tr('Voltar à fila','Back to queue')}</button>:null}
          {error?<div className="studio-alert error" role="alert">{msg(error)}</div>:null}
          {notice?<div className="studio-alert success" role="status">{msg(notice)}</div>:null}
          {threadState==='loading'&&!selected?<div className="novacare-thread-empty" role="status"><h2>{tr('Abrindo chamado…','Opening ticket…')}</h2></div>:
          threadState==='error'?<div className="novacare-thread-empty" role="alert"><h2>{tr('Não foi possível abrir esse chamado.','Could not open this ticket.')}</h2>{ticketTarget!==null?<button type="button" className="secondary-button" onClick={()=>void loadTicket(ticketTarget,true)}>{tr('Tentar novamente','Try again')}</button>:null}</div>:
          selected?<><header><div><span>{selected.ticket.code+' · '+label(selected.ticket.category)}</span><h2>{selected.ticket.subject}</h2></div><b className={'ticket-status '+selected.ticket.status.toLowerCase()}>{label(selected.ticket.status)}</b></header>
            <div className="novacare-staff-controls">
              <button className="secondary-button" disabled={controlsDisabled} onClick={()=>void updateTicket(undefined,undefined,true)}>{tr('Assumir','Assign to me')}</button>
              <label>{tr('Prioridade','Priority')}<select aria-label={tr('Prioridade do chamado','Ticket priority')} disabled={controlsDisabled} value={selected.ticket.priority} onChange={e=>void updateTicket(undefined,e.target.value,false)}>{PRIORITIES.map(p=><option key={p} value={p}>{label(p)}</option>)}</select></label>
              <label>{tr('Estado','Status')}<select aria-label={tr('Estado do chamado','Ticket status')} disabled={controlsDisabled} value={selected.ticket.status} onChange={e=>void updateTicket(e.target.value,undefined,false)}>{STATUSES.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
            </div>
            <div className="novacare-messages">{selected.messages.length?selected.messages.map(message=><article className={'novacare-message '+message.author_role.toLowerCase()} key={message.id}><div><strong>{message.author_role==='STAFF'?tr('Equipe · ','Staff · ')+(message.author_display_name||message.author_username||'Staff'):message.author_display_name||message.author_username||tr('Sistema','System')}</strong><small>{dt(message.created_at)}</small></div><p>{message.body}</p></article>):<div className="novacare-empty">{tr('Sem mensagens neste chamado.','No messages in this ticket.')}</div>}</div>
            <form className="novacare-reply" onSubmit={sendReply}>
              <label htmlFor="staff-reply">{tr('Resposta da equipe','Staff reply')}</label>
              <textarea id="staff-reply" aria-label={tr('Resposta da equipe','Staff reply')} value={reply} onChange={e=>{replyRef.current=e.target.value;setReply(e.target.value)}} rows={4} placeholder={tr('Resposta da equipe…','Staff reply…')} maxLength={12000} aria-describedby="staff-reply-count"/>
              <div className="staff-reply-footer"><small id="staff-reply-count">{reply.length.toLocaleString(locale)} / {(12000).toLocaleString(locale)}</small><button className="primary-button" disabled={controlsDisabled||!reply.trim()}>{busy==='reply'?tr('Enviando…','Sending…'):tr('Responder como equipe','Reply as staff')}</button></div>
            </form>
          </>:<div className="novacare-thread-empty"><span>✦</span><h2>{tr('Selecione um chamado','Select a ticket')}</h2><p>{tr('Os controles de atendimento aparecerão aqui.','Support controls will appear here.')}</p></div>}
        </section>
      </div>
    </main>
  </>
}
