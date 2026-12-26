'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import { reviewedPartnerUrl, normalizeReviewedPartnerInput, EXTERNAL_PARTNER_EXAMPLES } from '@/lib/nova-reviewed-partner-url'
import { MANAGED_PARTNER_DESTINATIONS, managedNoticeError, parseManagedPartnerState, sameNotice,
  type ManagedPartnerNotice, type ManagedPartnerNoticeState } from '@/lib/nova-managed-partner-notice'

type NoticeRpc=(name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>

function NoticePreview({notice,title}:{notice:ManagedPartnerNotice;title:string}){
  const external=notice.destination==='external'
  const internal=notice.destination==='external'?null:MANAGED_PARTNER_DESTINATIONS[notice.destination]
  const path=external?reviewedPartnerUrl(notice.external_url):internal?.path
  return <article className="managed-partner-preview">
    <p className="eyebrow">{title}</p>
    <p className="managed-partner-status">{notice.enabled?'Visível após publicação':'Desativado'}</p>
    <h3>{notice.title}</h3><p>{notice.body}</p>
    {path?<a href={path} target="_blank" rel="noopener noreferrer" aria-label={external?'Follow the link: '+path+' (abre em nova aba)':'Testar destino: '+internal?.label+' (abre em nova aba)'}>{external?'Follow the link':internal?.label} ↗</a>:null}
    {external&&notice.external_url?<p className="managed-partner-external-address">{notice.external_url}</p>:null}
  </article>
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
    setSnapshot(parsed);setForm({...parsed.draft});setConflict(false)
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

  const canonicalForm=form?.destination==='external'?{...form,external_url:normalizeReviewedPartnerInput(form.external_url)??form.external_url}:form
  const dirty=!!snapshot&&!!canonicalForm&&!sameNotice(snapshot.draft,canonicalForm)
  const pending=!!snapshot&&!sameNotice(snapshot.published,snapshot.draft)
  const validation=canonicalForm?managedNoticeError(canonicalForm):''
  const externalBlocked=!!snapshot&&snapshot.draft.destination==='external'&&snapshot.draft.enabled&&snapshot.external_reviewed!==true
  function change<K extends keyof ManagedPartnerNotice>(key:K,value:ManagedPartnerNotice[K]){
    setForm(s=>s?{...s,[key]:value}:s);setMessage('');setError('')
  }
  function changeDestination(value:ManagedPartnerNotice['destination']){
    setForm(s=>{if(!s)return s;const {external_url,...base}=s;return value==='external'?{...base,destination:value,external_url:external_url||''}:{...base,destination:value}});setMessage('');setError('')
  }
  function failure(message:string){
    if(message==='REVISION_CONFLICT'){
      setConflict(true);setError('O banner mudou em outra sessão. Seu texto ainda está ao lado; recarregue a revisão atual antes de salvar ou publicar.')
    }else if(message==='PARTNER_URL_REVIEW_REQUIRED')setError('A URL precisa de revisão e aprovação separada antes de publicar. O anúncio atual não mudou.')
    else if(message==='INVALID_NOTICE')setError('O servidor recusou o conteúdo. Verifique os limites, o texto e o destino interno.')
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
    const fields={...canonicalForm!,title:form.title.trim(),body:form.body.trim()}
    try{
      if(!await verifyAdmin()||!active())return
      const result=fields.destination==='external'
        ?await rpc('admin_save_external_partner_notice',{expected_revision:snapshot.revision,p_title:fields.title,p_body:fields.body,p_external_url:fields.external_url,p_enabled:fields.enabled})
        :await rpc('admin_save_partner_notice',{expected_revision:snapshot.revision,p_title:fields.title,p_body:fields.body,p_destination:fields.destination,p_enabled:fields.enabled})
      if(!active())return
      if(result.error){failure(result.error.message);return}
      const next=parseManagedPartnerState(result.data)
      if(!next||next.revision!==snapshot.revision+1||!sameNotice(next.published,snapshot.published)||!sameNotice(next.draft,fields)||!apply(next)){setConflict(true);failure('NOTICE_UNAVAILABLE');return}
      setMessage('Rascunho do banner salvo. O conteúdo publicado permanece inalterado.')
    }catch{if(active())failure('NOTICE_UNAVAILABLE')}
    finally{inFlight.current=false;if(active())setBusy(false)}
  }

  async function publish(){
    if(inFlight.current||!snapshot||!form||dirty||!pending||validation||externalBlocked||conflict||!active())return
    inFlight.current=true;setBusy(true);setError('');setMessage('')
    try{
      const confirmed=await ask({title:snapshot.draft.enabled?'Publicar banner na página inicial?':'Desativar banner público?',description:snapshot.draft.enabled
        ?(snapshot.draft.destination==='external'?'O destino externo revisado será exibido aos visitantes do Archive Nova. Confirme novamente a mensagem neutra e o destino aprovado. Nenhum anúncio de comunidade adulta ou convite é permitido.':'O rascunho salvo será exibido aos visitantes do Archive Nova. Confirme que o texto é neutro, sem convite, publicidade adulta ou endereço externo.')
        :'O rascunho salvo desativará o banner para todos os visitantes.',confirmLabel:snapshot.draft.enabled?'Publicar banner':'Desativar banner'})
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
    <p className="partners-warning">O aviso é público após confirmação. Use somente informação neutra sobre parcerias, sem promoção adulta, convites ou URLs no texto. Destinos internos estão disponíveis; URLs externas permitidas exigem revisão independente do endereço e da mensagem antes de publicar. Pop-ups e outros banners continuam no estúdio local separado.</p>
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
        <label>Destino do banner<select value={form.destination} onChange={e=>changeDestination(e.target.value as ManagedPartnerNotice['destination'])} disabled={loading||busy}>{Object.entries(MANAGED_PARTNER_DESTINATIONS).map(([key,value])=><option key={key} value={key}>{value.label}</option>)}<option value="external">URL externa revisada</option></select></label>
        {form.destination==='external'?<><label>URL personalizada<input type="text" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={200} value={form.external_url||''} placeholder={EXTERNAL_PARTNER_EXAMPLES[0]} onChange={e=>change('external_url',e.target.value)} onBlur={e=>{const address=normalizeReviewedPartnerInput(e.target.value);if(address)change('external_url',address)}} disabled={loading||busy} required/></label><p className="partners-warning">O prefixo https:// é preenchido automaticamente quando o endereço é compatível. Somente páginas de livros Gutenberg (/ebooks/número), obras Open Library (/works/OL…W) e o repositório oficial ArchiveNova. Sem convites, parâmetros, fragmentos, redirecionadores ou qualquer outro host. Salvar não publica; a URL e o texto precisam de aprovação separada.</p></>:null}
        <label className="managed-partner-toggle"><input type="checkbox" checked={form.enabled} onChange={e=>change('enabled',e.target.checked)} disabled={loading||busy}/> Mostrar banner após publicação</label>
        {validation?<p className="partners-validation">{validation}</p>:null}
        <div className="partners-actions"><button type="submit" className="secondary-button" disabled={loading||busy||!dirty||!!validation||conflict}>Salvar rascunho do banner público</button>
          <button type="button" className="primary-button" disabled={loading||busy||dirty||!pending||!!validation||externalBlocked||conflict} onClick={()=>void publish()}>{snapshot.draft.enabled?'Publicar alterações do banner':'Publicar desativação do banner'}</button></div>
        {externalBlocked?<p className="partners-schedule">Publicação externa bloqueada: aguarda revisão independente da URL.</p>:null}
        {dirty?<p className="partners-schedule">Alterações não salvas. Salve antes de publicar.</p>:null}
      </form>
      <div className="managed-partner-previews">
        <NoticePreview notice={snapshot.published} title="Versão publicada"/>
        <NoticePreview notice={canonicalForm!} title="Prévia do rascunho"/>
      </div>
    </div>:null}
    {dialog}
  </section>
}
