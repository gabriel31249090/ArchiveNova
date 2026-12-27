'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient,getVerifiedBrowserUser } from '@/lib/supabase/client'
import { useUiLocale } from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaHelpAssistant } from '@/components/support/nova-help-assistant'

type TicketSummary={id:number;code:string;category:string;priority:string;status:string;subject:string;last_message_at:string;created_at:string;unread_staff_messages:number}
type TicketMessage={id:number;author_role:'USER'|'STAFF'|'SYSTEM';author_username:string|null;author_display_name:string|null;body:string;created_at:string}
type TicketPayload={ticket:{id:number;code:string;category:string;priority:string;status:string;subject:string;created_at:string;updated_at:string};messages:TicketMessage[]}

const CATEGORIES=[['ACCOUNT','Conta e acesso'],['CONTENT','Obras e conteúdo'],['BUG','Erro / bug'],['MODERATION','Moderação'],['PRIVACY','Privacidade'],['BILLING','Pagamento / apoio'],['SUGGESTION','Sugestão'],['OTHER','Outro']] as const
const STATUS_LABEL:Record<string,string>={OPEN:'Aberto',WAITING_USER:'Aguardando você',IN_PROGRESS:'Em atendimento',RESOLVED:'Resolvido',CLOSED:'Encerrado'}
function dateTime(value:string,locale:string){return new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'}).format(new Date(value))}

const STATUS_EN:Record<string,string>={OPEN:'Open',WAITING_USER:'Waiting for you',IN_PROGRESS:'In progress',RESOLVED:'Resolved',CLOSED:'Closed'}
const CATEGORY_EN:Record<string,string>={ACCOUNT:'Account and access',CONTENT:'Works and content',BUG:'Error / bug',MODERATION:'Moderation',PRIVACY:'Privacy',BILLING:'Payment / support',SUGGESTION:'Suggestion',OTHER:'Other'}
const SUPPORT_MESSAGES_EN:Record<string,string>={
 'Não foi possível carregar seus chamados.':'Could not load your tickets.',
 'Não foi possível abrir esse chamado.':'Could not open this ticket.',
 'Você abriu muitos chamados em pouco tempo. Tente novamente mais tarde.':'Too many tickets opened in a short period. Please try again later.',
 'Não foi possível abrir o chamado.':'Could not open the ticket.',
 'Chamado aberto. A equipe poderá responder por aqui.':'Ticket opened. The team can reply here.',
 'Falha de conexão. Confira o chamado e tente novamente.':'Connection failed. Check the ticket and try again.',
 'Limite de respostas atingido. Tente novamente mais tarde.':'Reply limit reached. Please try again later.',
 'Não foi possível enviar a mensagem.':'Could not send the message.'
}
export function NovaCareCenter(){
  const {locale}=useUiLocale()
  const en=locale==='en'
  const tr=(pt:string,english:string)=>en?english:pt
  const statusLabel=(status:string)=>(en?STATUS_EN:STATUS_LABEL)[status]||status
  const localizedMessage=(message:string)=>en?SUPPORT_MESSAGES_EN[message]||message:message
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
      setComposerOpen(false);setCategory('BUG');setError('');setNotice('');setBusy('');setLoading(true)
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

  if(loading)return <><NovaHeader title="SAC"/><main className="novacare-page nova-help-redesign"><div className="studio-loading"><span/><h1>{tr("Abrindo NovaCare…","Opening NovaCare…")}</h1></div></main></>
  if(!user)return <><NovaHeader title="SAC"/><main className="novacare-page nova-help-redesign"><section className="novacare-gate"><div><p className="eyebrow">NovaCare</p><h1>{tr("Suporte dentro do Archive Nova.","Support within Archive Nova.")}</h1><p>{tr("Entre para abrir chamados, acompanhar respostas e manter todo o histórico do atendimento em um só lugar.","Sign in to open tickets, track replies and keep your support history in one place.")}</p></div><div className="novacare-entry-actions"><Link className="primary-button large" href="/explore?auth=login&return=/sac">{tr("Entrar para abrir chamado","Sign in to open a ticket")}</Link><Link href="/faq" prefetch={false}>{tr("Ver perguntas frequentes","Read frequently asked questions")} →</Link></div></section><NovaHelpAssistant key="public" supabase={supabase}/></main></>

  return <>
    <NovaHeader title="SAC"/>
    <main className="novacare-page nova-help-redesign">
      <section className="novacare-hero">
        <div><p className="eyebrow">NovaCare · SAC</p><h1>{tr("Como podemos ajudar?","How can we help?")}</h1><p>{tr("Conta, bugs, moderação, privacidade ou sugestões: abra um chamado e acompanhe a conversa sem depender de e-mail perdido.","Account access, bugs, moderation, privacy or suggestions: open a ticket and follow the conversation here.")}</p></div>
        <div className="novacare-entry-actions"><button className="primary-button large" disabled={Boolean(busy)} onClick={()=>setComposerOpen(true)}><NovaIcon name="plus" size={17}/> {tr("Novo chamado","New ticket")}</button><Link className="secondary-button" href="/faq" prefetch={false}>{tr("Ver FAQ","Read FAQ")}</Link></div>
      </section>
      <NovaHelpAssistant key={user.id} supabase={supabase} openTicket={()=>setComposerOpen(true)} disabled={Boolean(busy)}/>
      {error&&!composerOpen?<div role="alert" className="studio-alert error">{localizedMessage(error)}</div>:null}
      {notice?<div role="status" className="studio-alert success">{localizedMessage(notice)}</div>:null}

      <div className="novacare-layout">
        <aside className="novacare-list">
          <header><div><p className="eyebrow">{tr("Meus chamados","My tickets")}</p><strong>{tickets.length}</strong></div></header>
          {tickets.length?tickets.map(ticket=><button key={ticket.id} className={selected?.ticket.id===ticket.id?'active':''} disabled={busy==='create'||busy==='reply'} onClick={()=>{if(!submission.current)void loadTicket(ticket.id)}}>
            <div><span>{ticket.code}</span><b className={'ticket-status '+ticket.status.toLowerCase()}>{statusLabel(ticket.status)}</b></div>
            <strong>{ticket.subject}</strong>
            <small>{dateTime(ticket.last_message_at,locale)}{ticket.unread_staff_messages?' · '+ticket.unread_staff_messages+tr(' nova(s)',' new'):''}</small>
          </button>):<div className="novacare-empty"><NovaIcon name="check" size={25}/><strong>{tr("Nenhum chamado","No tickets yet")}</strong><span>{tr("Quando precisar, abra um atendimento aqui.","Open a ticket whenever you need help.")}</span></div>}
        </aside>

        <section ref={thread} className="novacare-thread">
          {selected?<><header><div><span>{selected.ticket.code+' · '+((en?CATEGORY_EN[selected.ticket.category]:CATEGORIES.find(([value])=>value===selected.ticket.category)?.[1])||selected.ticket.category)}</span><h2>{selected.ticket.subject}</h2></div><b className={'ticket-status '+selected.ticket.status.toLowerCase()}>{statusLabel(selected.ticket.status)}</b></header>
            <div className="novacare-messages">{selected.messages.map(message=><article className={'novacare-message '+message.author_role.toLowerCase()} key={message.id}>
              <div><strong>{message.author_role==='STAFF'?tr('Equipe Archive Nova','Archive Nova team'):message.author_display_name||message.author_username||tr('Sistema','System')}</strong><small>{dateTime(message.created_at,locale)}</small></div>
              <p>{message.body}</p>
            </article>)}</div>
            {selected.ticket.status!=='CLOSED'?<form className="novacare-reply" onSubmit={sendReply}><textarea aria-label={tr("Resposta ao chamado","Reply to ticket")} disabled={busy==='create'||busy==='reply'} value={reply} onChange={e=>setReply(e.target.value)} rows={4} placeholder={tr("Escreva uma resposta…","Write a reply…")} maxLength={12000}/><button className="primary-button" disabled={Boolean(busy)||!reply.trim()}>{busy==='reply'?tr('Enviando…','Sending…'):tr('Enviar resposta','Send reply')}</button></form>:<div className="studio-alert">{tr("Este chamado foi encerrado.","This ticket has been closed.")}</div>}
          </>:<div className="novacare-thread-empty"><span>✦</span><h2>{tr("Selecione um chamado","Select a ticket")}</h2><p>{tr("O histórico completo da conversa aparecerá aqui.","Your complete conversation history will appear here.")}</p></div>}
        </section>
      </div>

      {composerOpen?<dialog ref={composer} className="novacare-dialog" aria-label={tr("Novo chamado","New ticket")} onCancel={e=>{e.preventDefault();closeComposer()}} onMouseDown={e=>{if(e.target===e.currentTarget)closeComposer()}}><form className="nova-modal novacare-compose" onSubmit={createTicket} onMouseDown={e=>e.stopPropagation()}>
        <header><div><p className="eyebrow">{tr("Novo chamado","New ticket")}</p><h2>{tr("Fale com o Archive Nova","Contact Archive Nova")}</h2></div><button type="button" className="icon-button" aria-label={tr("Fechar chamado","Close ticket")} disabled={busy==='create'||busy==='reply'} onClick={closeComposer}><NovaIcon name="close" size={18}/></button></header>
        {error?<div role="alert" className="studio-alert error">{localizedMessage(error)}</div>:null}<label>{tr("Categoria","Category")}<select value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(([value,label])=><option key={value} value={value}>{en?CATEGORY_EN[value]||label:label}</option>)}</select></label>
        {category==='MODERATION'||category==='PRIVACY'||category==='CONTENT'?<aside className="nova-ticket-guidance" aria-label={tr('Orientação do chamado','Ticket guidance')}>
          <NovaIcon name={category==='PRIVACY'?'shield':'flag'} size={20}/><div><strong>{category==='MODERATION'?tr('Denúncias e recursos','Reports and appeals'):category==='PRIVACY'?tr('Privacidade e dados','Privacy and data'):tr('Obras e conteúdo','Works and content')}</strong><p>{category==='MODERATION'?tr('Informe a referência da obra, comentário ou decisão e o motivo do pedido. Se já existe um chamado, continue por ele.','Include the work, comment or decision reference and explain the concern. If a ticket already exists, continue there.'):category==='PRIVACY'?tr('Explique qual dado ou solicitação você quer que a equipe analise. Não envie documentos de identidade neste formulário.','Explain which data or request the team should review. Do not send identity documents in this form.'):tr('Identifique a obra ou capítulo e descreva o problema sem copiar conteúdo prejudicial.','Identify the work or chapter and describe the issue without copying harmful content.')}</p></div>
        </aside>:null}
        <label>{tr("Assunto","Subject")}<input value={subject} onChange={e=>setSubject(e.target.value)} minLength={4} maxLength={180} required placeholder={tr("Resuma o problema","Summarize the issue")}/></label>
        <label>{tr("Explique o que aconteceu","Explain what happened")}<textarea aria-describedby="nova-ticket-privacy" value={body} onChange={e=>setBody(e.target.value)} rows={5} minLength={10} maxLength={12000} required placeholder={tr("Inclua detalhes que ajudem a equipe a reproduzir ou entender o problema.","Include details to help the team understand or reproduce the issue.")}/></label>
        <div className="nova-ticket-note"><p id="nova-ticket-privacy">{tr('Não inclua senhas, arquivos sensíveis ou dados pessoais desnecessários.','Do not include passwords, sensitive files or unnecessary personal information.')}</p><span aria-hidden="true">{body.length.toLocaleString(locale)} / {(12000).toLocaleString(locale)}</span></div>
        <footer><button className="ghost-button" type="button" disabled={busy==='create'||busy==='reply'} onClick={closeComposer}>{tr("Cancelar","Cancel")}</button><button className="primary-button" disabled={Boolean(busy)}>{busy==='create'?tr('Abrindo…','Opening…'):tr('Abrir chamado','Open ticket')}</button></footer>
      </form></dialog>:null}
    </main>
  </>
}
