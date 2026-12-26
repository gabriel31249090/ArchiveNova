'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import { webLink } from '@/lib/partner-notice'
import { MANAGED_PARTNER_DESTINATIONS, managedNoticeError, parseManagedPartnerState, sameNotice,
  type ManagedPartnerNotice, type ManagedPartnerNoticeState } from '@/lib/nova-managed-partner-notice'

type NoticeRpc=(name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>

function NoticePreview({notice,title}:{notice:ManagedPartnerNotice;title:string}){
  const external=notice.destination==='external'
  const internal=notice.destination==='external'?null:MANAGED_PARTNER_DESTINATIONS[notice.destination]
  const path=external?webLink(notice.external_url):internal?.path
  return <article className="managed-partner-preview">
    <p className="eyebrow">{title}</p>
    <p className="managed-partner-status">{notice.enabled?'Visível após publicação':'Desativado'}</p>
    <h3>{notice.title}</h3><p>{notice.body}</p>
    {path?<a href={path} target="_blank" rel="noopener noreferrer" aria-label={external?'Learn more: '+path+' (abre em nova aba)':'Testar destino: '+internal?.label+' (abre em nova aba)'}>{external?'Learn more':internal?.label} ↗</a>:null}
    {external&&notice.external_url?<p className="managed-partner-external-address">{notice.external_url}</p>:null}
  </article>
}

function asLinkForm(notice:ManagedPartnerNotice):ManagedPartnerNotice{
  if(notice.destination==='external')return {...notice}
  return {...notice,destination:'external',external_url:window.location.origin+MANAGED_PARTNER_DESTINATIONS[notice.destination].path}
}

export function NovaManagedPartnerNotice({rpc,verifyAdmin,isCurrent}:{rpc:NoticeRpc;verifyAdmin:()=>Promise<boolean>;isCurrent:()=>boolean}){
  const [snapshot,setSnapshot]=useState<ManagedPartnerNoticeState|null>(null)
  const [form,setForm]=useState<ManagedPartnerNotice|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [conflict,setConflict]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const inFlight=useRef(false)
  const mounted=useRef(false)
  const {ask,dialog}=useNovaConfirm()

  const apply=useCallback((value:unknown)=>{
    const parsed=parseManagedPartnerState(value)
    if(!parsed)return false
    setSnapshot(parsed);setForm(asLinkForm(parsed.draft));setConflict(false)
    return true
  },[])
  const active=()=>mounted.current&&isCurrent()
  const load=useCallback(async()=>{
    if(inFlight.current)return
    inFlight.current=true;setLoading(true);setError('');setMessage('')
    try{
      if(!await verifyAdmin()||!mounted.current||!isCurrent())return
      const {data,error:responseError}=await rpc('admin_get_partner_notice')
      if(!mounted.current||!isCurrent())return
      if(responseError||!apply(data)){setError('Não foi possível carregar o banner gerenciado. Nenhuma alteração foi publicada.');return}
    }catch{if(mounted.current&&isCurrent())setError('Não foi possível carregar o banner gerenciado. Tente novamente.')}
    finally{inFlight.current=false;if(mounted.current&&isCurrent())setLoading(false)}
  },[rpc,verifyAdmin,isCurrent,apply])

  useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false}},[load])

  const dirty=!!snapshot&&!!form&&!sameNotice(snapshot.draft,form)
  const pending=!!snapshot&&!sameNotice(snapshot.published,snapshot.draft)
  const validation=form?managedNoticeError(form):''
  function change<K extends keyof ManagedPartnerNotice>(key:K,value:ManagedPartnerNotice[K]){
    setForm(s=>s?{...s,[key]:value}:s);setMessage('');setError('')
  }
  function failure(message:string){
    if(message==='REVISION_CONFLICT'){
      setConflict(true);setError('O banner mudou em outra sessão. Seu texto ainda está ao lado; recarregue a revisão atual antes de salvar ou publicar.')
    }else if(message==='INVALID_NOTICE')setError('O servidor recusou o conteúdo. Verifique os limites, o texto e o link.')
    else if(message==='ADMIN_ONLY'||message==='SESSION_CHANGED')setError('A sessão administrativa não está mais disponível.')
    else setError('Não foi possível atualizar o banner. Nenhuma alteração foi confirmada.')
  }

  async function reload(){
    if(inFlight.current)return
    if(dirty&&!await ask({title:'Recarregar revisão atual?',description:'As alterações ainda não salvas serão descartadas. O banner publicado não será alterado.',confirmLabel:'Recarregar'}))return
    if(active())await load()
  }

  async function save(){
    if(inFlight.current||!snapshot||!form||!dirty||validation||conflict||!active())return
    inFlight.current=true;setBusy(true);setError('');setMessage('')
    const fields={...form,title:form.title.trim(),body:form.body.trim()}
    try{
      if(!await verifyAdmin()||!active())return
      const result=await rpc('admin_save_external_partner_notice',{expected_revision:snapshot.revision,p_title:fields.title,p_body:fields.body,p_external_url:fields.external_url,p_enabled:fields.enabled})
      if(!active())return
      if(result.error){failure(result.error.message);return}
      const next=parseManagedPartnerState(result.data)
      if(!next||next.revision!==snapshot.revision+1||!sameNotice(next.published,snapshot.published)||!sameNotice(next.draft,fields)||!apply(next)){setConflict(true);failure('NOTICE_UNAVAILABLE');return}
      setMessage('Rascunho do banner salvo. O conteúdo publicado permanece inalterado.')
    }catch{if(active())failure('NOTICE_UNAVAILABLE')}
    finally{inFlight.current=false;if(active())setBusy(false)}
  }

  async function publish(){
    if(inFlight.current||!snapshot||!form||dirty||!pending||validation||conflict||!active())return
    inFlight.current=true;setBusy(true);setError('');setMessage('')
    try{
      const confirmed=await ask({title:snapshot.draft.enabled?'Publicar banner na página inicial?':'Desativar banner público?',description:snapshot.draft.enabled?'O rascunho salvo será exibido aos visitantes do Archive Nova.':'O rascunho salvo desativará o banner para todos os visitantes.',confirmLabel:snapshot.draft.enabled?'Publicar banner':'Desativar banner'})
      if(!confirmed||!active())return
      if(!await verifyAdmin()||!active())return
      const result=await rpc('admin_publish_partner_notice',{expected_revision:snapshot.revision})
      if(!active())return
      if(result.error){failure(result.error.message);return}
      const next=parseManagedPartnerState(result.data)
      if(!next||next.revision!==snapshot.revision+1||!sameNotice(next.published,snapshot.draft)||!sameNotice(next.draft,snapshot.draft)||!apply(next)){setConflict(true);failure('NOTICE_UNAVAILABLE');return}
      setMessage(snapshot.draft.enabled?'Banner publicado.':'Banner público desativado.')
    }catch{if(active())failure('NOTICE_UNAVAILABLE')}
    finally{inFlight.current=false;if(active())setBusy(false)}
  }

  return <section className="admin-section managed-partner-admin" aria-labelledby="managed-partner-title">
    <header className="partners-admin-header"><div><p className="eyebrow">Nova Partners · Gerenciamento real</p><h2 id="managed-partner-title">Banner público da página inicial</h2><p>Edite o único aviso da landing page. Salvar rascunho não altera o site.</p></div><span className="partners-badge">{snapshot?'Revisão '+snapshot.revision:'Banner gerenciado'}</span></header>
    <p className="partners-warning">O aviso fica público depois de publicado.</p>
    {loading?<p role="status">Carregando estado do banner…</p>:null}
    {error?<p className="partners-validation" role="alert">{error}</p>:null}
    {message?<p className="partners-feedback" role="status">{message}</p>:null}
    <div className="managed-partner-toolbar">
      <button type="button" className="secondary-button" disabled={loading||busy} onClick={()=>void reload()}>Recarregar revisão atual</button>
      {snapshot?<span>{snapshot.published.enabled?'No ar':'Oculto'} · {pending?'Rascunho diferente da versão publicada':'Rascunho igual à versão publicada'}</span>:null}
    </div>
    {snapshot&&form?<div className="managed-partner-workspace">
      <form className="managed-partner-form" onSubmit={e=>{e.preventDefault();void save()}}>
        <h3>Editar rascunho do banner público</h3>
        <label>Título do banner<input maxLength={100} required value={form.title} onChange={e=>change('title',e.target.value)} disabled={loading||busy}/></label>
        <label>Texto do banner<textarea maxLength={320} rows={4} required value={form.body} onChange={e=>change('body',e.target.value)} disabled={loading||busy}/></label>
        <label>Link do botão “Learn more”<input type="url" value={form.external_url||''} placeholder="https://" onChange={e=>change('external_url',e.target.value.trim())} disabled={loading||busy} required/></label>
        <label className="managed-partner-toggle"><input type="checkbox" checked={form.enabled} onChange={e=>change('enabled',e.target.checked)} disabled={loading||busy}/> Mostrar banner após publicação</label>
        {validation?<p className="partners-validation">{validation}</p>:null}
        <div className="partners-actions"><button type="submit" className="secondary-button" disabled={loading||busy||!dirty||!!validation||conflict}>Salvar rascunho do banner público</button>
          <button type="button" className="primary-button" disabled={loading||busy||dirty||!pending||!!validation||conflict} onClick={()=>void publish()}>{snapshot.draft.enabled?'Publicar alterações do banner':'Publicar desativação do banner'}</button></div>
        {dirty?<p className="partners-schedule">Alterações não salvas. Salve antes de publicar.</p>:null}
      </form>
      <div className="managed-partner-previews">
        <NoticePreview notice={snapshot.published} title="Versão publicada"/>
        <NoticePreview notice={form} title="Prévia do rascunho"/>
      </div>
    </div>:null}
    {dialog}
  </section>
}
