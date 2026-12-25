'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient,getVerifiedBrowserUser } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaHelpAssistant } from '@/components/support/nova-help-assistant'

type TicketSummary={id:number;code:string;category:string;priority:string;status:string;subject:string;last_message_at:string;created_at:string;unread_staff_messages:number}
type TicketMessage={id:number;author_role:'USER'|'STAFF'|'SYSTEM';author_username:string|null;author_display_name:string|null;body:string;created_at:string}
type TicketPayload={ticket:{id:number;code:string;category:string;priority:string;status:string;subject:string;created_at:string;updated_at:string};messages:TicketMessage[]}

const CATEGORIES=[['ACCOUNT','Conta e acesso'],['CONTENT','Obras e conteúdo'],['BUG','Erro / bug'],['MODERATION','Moderação'],['PRIVACY','Privacidade'],['BILLING','Pagamento / apoio'],['SUGGESTION','Sugestão'],['OTHER','Outro']] as const
const STATUS_LABEL:Record<string,string>={OPEN:'Aberto',WAITING_USER:'Aguardando você',IN_PROGRESS:'Em atendimento',RESOLVED:'Resolvido',CLOSED:'Encerrado'}
function dateTime(value:string){return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value))}

export function NovaCareCenter(){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const [user,setUser]=useState<User|null>(null)
  const [tickets,setTickets]=useState<TicketSummary[]>([])
  const [selected,setSelected]=useState<TicketPayload|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [composerOpen,setComposerOpen]=useState(false)
  const [category,setCategory]=useState('BUG')
  const [subject,setSubject]=useState('')
  const [body,setBody]=useState('')
  const [reply,setReply]=useState('');const replyRef=useRef('');replyRef.current=reply

  const viewer=useRef<string|null>(null)
  const epoch=useRef(0)
  const ticketVersion=useRef(0)
  const listVersion=useRef(0)
  const submission=useRef(false)
  const composer=useRef<HTMLDialogElement>(null)
  const thread=useRef<HTMLElement>(null)

  async function rpc(name:string,args?:Record<string,unknown>){
    const account=viewer.current,version=epoch.current
    const valid=()=>Boolean(account&&viewer.current===account&&epoch.current===version)
    if(!supabase||!valid())return {data:null,error:{message:'SESSION_CHANGED'}}
    try{
      const {data}=await getVerifiedBrowserUser(supabase)
      if(!valid()||data.user?.id!==account)return {data:null,error:{message:'SESSION_CHANGED'}}
      const {data:{session}}=await supabase.auth.getSession()
      if(!valid()||session?.user.id!==account)return {data:null,error:{message:'SESSION_CHANGED'}}
      const result=await supabase.rpc(name,args).setHeader('Authorization','Bearer '+session.access_token)
      return valid()?result:{data:null,error:{message:'SESSION_CHANGED'}}
    }catch{return {data:null,error:{message:'SESSION_CHANGED'}}}
  }

  async function loadTickets(){
    if(!supabase||!viewer.current)return
    const version=++listVersion.current,accountEpoch=epoch.current
    const {data,error:rpcError}=await rpc('my_support_tickets')
    if(version!==listVersion.current||accountEpoch!==epoch.current)return
    if(rpcError){setError('Não foi possível carregar seus chamados.');return}
    setTickets(Array.isArray(data)?data as TicketSummary[]:[])
  }
  async function loadTicket(id:number, preserveReply=false){
    if(!supabase||!viewer.current)return
    const version=++ticketVersion.current,accountEpoch=epoch.current
    setBusy('ticket-'+id);setError('')
    if(!preserveReply){setSelected(null);setReply('')}
    const {data,error:rpcError}=await rpc('get_support_ticket',{target_ticket:id})
    if(version!==ticketVersion.current||accountEpoch!==epoch.current)return
    setBusy('')
    if(rpcError||!data||data.ticket?.id!==id||!Array.isArray(data.messages)){
      setError('Não foi possível abrir esse chamado.');return
    }
    setSelected(data as TicketPayload)
    if(!preserveReply&&window.matchMedia('(max-width: 720px)').matches)requestAnimationFrame(()=>{if(version===ticketVersion.current&&accountEpoch===epoch.current)thread.current?.scrollIntoView({block:'start'})})
  }

  useEffect(()=>{
    if(!supabase){setLoading(false);return}
    let active=true,timer:number|undefined
    const hydrate=async()=>{
      const version=epoch.current
      const current=(await getVerifiedBrowserUser(supabase)).data.user||null
      if(!active||version!==epoch.current)return
      viewer.current=current?.id||null
      setUser(current)
      if(current)await loadTickets()
      if(active&&version===epoch.current)setLoading(false)
    }
    void hydrate()
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id||null
      if(!active||viewer.current===next)return
      epoch.current++;viewer.current=next;submission.current=false
      setUser(null);setTickets([]);setSelected(null);setReply('');setBody('');setSubject('')
      setComposerOpen(false);setError('');setNotice('');setBusy('');setLoading(true)
      if(timer!==undefined)window.clearTimeout(timer)
      timer=window.setTimeout(()=>void hydrate(),0)
    })
    return()=>{active=false;epoch.current++;viewer.current=null;subscription.unsubscribe();if(timer!==undefined)window.clearTimeout(timer)}
  },[supabase])

  useEffect(()=>{
    if(!composerOpen)return
    const dialog=composer.current
    if(!dialog)return
    dialog.showModal()
    const previous=document.body.style.overflow
    document.body.style.overflow='hidden'
    return()=>{dialog.close();document.body.style.overflow=previous}
  },[composerOpen])

  function closeComposer(){if(!submission.current)setComposerOpen(false)}

  async function createTicket(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!viewer.current||submission.current)return
    const accountEpoch=epoch.current
    submission.current=true;setBusy('create');setError('');setNotice('')
    try{
      const {data,error:rpcError}=await rpc('create_support_ticket',{ticket_category:category,ticket_subject:subject.trim(),ticket_body:body.trim()})
      if(accountEpoch!==epoch.current)return
      if(rpcError){setError(rpcError.message?.includes('RATE_LIMITED')?'Você abriu muitos chamados em pouco tempo. Tente novamente mais tarde.':'Não foi possível abrir o chamado.');return}
      setSubject('');setBody('');setComposerOpen(false)
      await loadTickets()
      if(accountEpoch!==epoch.current)return
      if(data)await loadTicket(Number(data))
      if(accountEpoch===epoch.current)setNotice('Chamado aberto. A equipe poderá responder por aqui.')
    }catch{if(accountEpoch===epoch.current)setError('Falha de conexão. Confira o chamado e tente novamente.')}finally{if(accountEpoch===epoch.current){submission.current=false;setBusy('')}}
  }
  async function sendReply(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!viewer.current||!selected||!reply.trim()||submission.current)return
    const accountEpoch=epoch.current,id=selected.ticket.id,version=ticketVersion.current,submitted=reply
    submission.current=true;setBusy('reply');setError('')
    try{
      const {error:rpcError}=await rpc('reply_support_ticket',{target_ticket:id,message_body:submitted.trim()})
      if(accountEpoch!==epoch.current)return
      if(rpcError){setError(rpcError.message?.includes('RATE_LIMITED')?'Limite de respostas atingido. Tente novamente mais tarde.':'Não foi possível enviar a mensagem.');return}
      if(version===ticketVersion.current){
        if(replyRef.current===submitted)setReply('')
        await loadTicket(id,true)
      }
      await loadTickets()
    }catch{if(accountEpoch===epoch.current)setError('Falha de conexão. Confira o chamado e tente novamente.')}finally{if(accountEpoch===epoch.current){submission.current=false;setBusy('')}}
  }

  if(loading)return <><NovaHeader title="SAC"/><main className="novacare-page"><div className="studio-loading"><span/><h1>Abrindo NovaCare…</h1></div></main></>
  if(!user)return <><NovaHeader title="SAC"/><main className="novacare-page"><section className="novacare-gate"><span><NovaIcon name="help" size={34}/></span><p className="eyebrow">NovaCare</p><h1>Suporte dentro do Archive Nova.</h1><p>Entre para abrir chamados, acompanhar respostas e manter todo o histórico do atendimento em um só lugar.</p><Link className="primary-button large" href="/explore?auth=login&return=/sac">Entrar para abrir chamado</Link></section><NovaHelpAssistant key="public" supabase={supabase}/></main></>

  return <>
    <NovaHeader title="SAC"/>
    <main className="novacare-page">
      <section className="novacare-hero nova-glow-surface">
        <div><p className="eyebrow">NovaCare · SAC</p><h1>Como podemos ajudar?</h1><p>Conta, bugs, moderação, privacidade ou sugestões: abra um chamado e acompanhe a conversa sem depender de e-mail perdido.</p></div>
        <button className="primary-button large" disabled={Boolean(busy)} onClick={()=>setComposerOpen(true)}><NovaIcon name="plus" size={17}/> Novo chamado</button>
      </section>
      <NovaHelpAssistant key={user.id} supabase={supabase} openTicket={()=>setComposerOpen(true)} disabled={Boolean(busy)}/>
      {error&&!composerOpen?<div role="alert" className="studio-alert error">{error}</div>:null}
      {notice?<div role="status" className="studio-alert success">{notice}</div>:null}

      <div className="novacare-layout">
        <aside className="novacare-list">
          <header><div><p className="eyebrow">Meus chamados</p><strong>{tickets.length}</strong></div></header>
          {tickets.length?tickets.map(ticket=><button key={ticket.id} className={selected?.ticket.id===ticket.id?'active':''} disabled={busy==='create'||busy==='reply'} onClick={()=>{if(!submission.current)void loadTicket(ticket.id)}}>
            <div><span>{ticket.code}</span><b className={'ticket-status '+ticket.status.toLowerCase()}>{STATUS_LABEL[ticket.status]||ticket.status}</b></div>
            <strong>{ticket.subject}</strong>
            <small>{dateTime(ticket.last_message_at)}{ticket.unread_staff_messages?' · '+ticket.unread_staff_messages+' nova(s)':''}</small>
          </button>):<div className="novacare-empty"><NovaIcon name="check" size={25}/><strong>Nenhum chamado</strong><span>Quando precisar, abra um atendimento aqui.</span></div>}
        </aside>

        <section ref={thread} className="novacare-thread">
          {selected?<><header><div><span>{selected.ticket.code+' · '+selected.ticket.category}</span><h2>{selected.ticket.subject}</h2></div><b className={'ticket-status '+selected.ticket.status.toLowerCase()}>{STATUS_LABEL[selected.ticket.status]||selected.ticket.status}</b></header>
            <div className="novacare-messages">{selected.messages.map(message=><article className={'novacare-message '+message.author_role.toLowerCase()} key={message.id}>
              <div><strong>{message.author_role==='STAFF'?'Equipe Archive Nova':message.author_display_name||message.author_username||'Sistema'}</strong><small>{dateTime(message.created_at)}</small></div>
              <p>{message.body}</p>
            </article>)}</div>
            {selected.ticket.status!=='CLOSED'?<form className="novacare-reply" onSubmit={sendReply}><textarea aria-label="Resposta ao chamado" disabled={busy==='create'||busy==='reply'} value={reply} onChange={e=>setReply(e.target.value)} rows={4} placeholder="Escreva uma resposta…" maxLength={12000}/><button className="primary-button" disabled={Boolean(busy)||!reply.trim()}>{busy==='reply'?'Enviando…':'Enviar resposta'}</button></form>:<div className="studio-alert">Este chamado foi encerrado.</div>}
          </>:<div className="novacare-thread-empty"><span>✦</span><h2>Selecione um chamado</h2><p>O histórico completo da conversa aparecerá aqui.</p></div>}
        </section>
      </div>

      {composerOpen?<dialog ref={composer} className="novacare-dialog" aria-label="Novo chamado" onCancel={e=>{e.preventDefault();closeComposer()}} onMouseDown={e=>{if(e.target===e.currentTarget)closeComposer()}}><form className="nova-modal novacare-compose" onSubmit={createTicket} onMouseDown={e=>e.stopPropagation()}>
        <header><div><p className="eyebrow">Novo chamado</p><h2>Fale com o Archive Nova</h2></div><button type="button" className="icon-button" aria-label="Fechar chamado" disabled={busy==='create'||busy==='reply'} onClick={closeComposer}><NovaIcon name="close" size={18}/></button></header>
        {error?<div role="alert" className="studio-alert error">{error}</div>:null}<label>Categoria<select value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>Assunto<input value={subject} onChange={e=>setSubject(e.target.value)} minLength={4} maxLength={180} required placeholder="Resuma o problema"/></label>
        <label>Explique o que aconteceu<textarea value={body} onChange={e=>setBody(e.target.value)} rows={7} minLength={10} maxLength={12000} required placeholder="Inclua detalhes que ajudem a equipe a reproduzir ou entender o problema."/></label>
        <footer><button className="ghost-button" type="button" disabled={busy==='create'||busy==='reply'} onClick={closeComposer}>Cancelar</button><button className="primary-button" disabled={Boolean(busy)}>{busy==='create'?'Abrindo…':'Abrir chamado'}</button></footer>
      </form></dialog>:null}
    </main>
  </>
}
