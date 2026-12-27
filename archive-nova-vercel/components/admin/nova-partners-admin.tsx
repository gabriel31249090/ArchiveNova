'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {preparePrivateAdImage,PRIVATE_AD_DRAFT_MAX_CHARS} from '@/lib/nova-partner-draft-image'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import {
  blankPartnerDraft, partnerPresentationDraft, partnerDestinationPath, parsePartnerDrafts, partnerDraftKey, partnerDraftError, partnerSchedule,
  MAX_PARTNER_DRAFTS, PARTNER_ASSETS, PARTNER_DESTINATIONS, PARTNER_PLACEMENTS,
  type PartnerDraft,
} from '@/lib/nova-partner-drafts'

function Creative({draft}:{draft:PartnerDraft}){
  const image=draft.customImage||PARTNER_ASSETS[draft.image].src
  const destination=draft.cta.trim()?partnerDestinationPath(draft.destination):null
  const creative=<div className="partners-creative">
    {image?<img src={image} alt="" width="180" height="180" loading="lazy" decoding="async"/>:<span className="partners-art" aria-hidden="true">✦</span>}
    <div className="partners-creative-copy"><small>Demonstração · Prévia privada</small><h3>{draft.title.trim()||'Sua mensagem aparece aqui'}</h3><p>{draft.body.trim()||'Escreva uma mensagem curta para a comunidade.'}</p>
      {destination?<span className="partners-cta-example">{draft.cta} ↗</span>:null}
    </div>
  </div>
  return destination?<a className="partners-creative-link" href={destination} target="_blank" rel="noopener noreferrer" aria-label={'Testar destino: '+PARTNER_DESTINATIONS[draft.destination]+' (abre em nova aba)'}>{creative}</a>:creative
}

export function NovaPartnersAdmin({viewerId,verifyAdmin,isCurrent}:{viewerId:string;verifyAdmin:()=>Promise<boolean>;isCurrent:()=>boolean}){
  return <PartnerEditor key={viewerId} viewerId={viewerId} verifyAdmin={verifyAdmin} isCurrent={isCurrent}/>
}

function PartnerEditor({viewerId,verifyAdmin,isCurrent}:{viewerId:string;verifyAdmin:()=>Promise<boolean>;isCurrent:()=>boolean}){
  const [drafts,setDrafts]=useState<PartnerDraft[]>([])
  const [editing,setEditing]=useState<PartnerDraft|null>(null)
  const [ready,setReady]=useState(false)
  const [dirty,setDirty]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [imageBusy,setImageBusy]=useState(false)
  const [selectedViewport,setViewport]=useState<'desktop'|'mobile'>('desktop')
  const [previewOpen,setPreviewOpen]=useState(false)
  const dialogRef=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const closeButton=useRef<HTMLButtonElement>(null)
  const inFlight=useRef(false)
  const titleId=useId()
  const {ask,dialog}=useNovaConfirm()
  const key=partnerDraftKey(viewerId)

  useEffect(()=>{
    try{setDrafts(parsePartnerDrafts(localStorage.getItem(key)))}
    catch{setMessage('Armazenamento local indisponível. A prévia ainda pode ser editada, mas não será salva.')}
    setReady(true)
  },[key])
  useEffect(()=>{
    if(!previewOpen)return
    const node=dialogRef.current
    if(node&&!node.open){node.showModal();closeButton.current?.focus()}
    return ()=>{if(node?.open)node.close()}
  },[previewOpen])

  function change<K extends keyof PartnerDraft>(field:K,value:PartnerDraft[K]){
    setEditing(old=>old?{...old,[field]:value,status:'DRAFT',...(field==='format'&&value==='POPUP'&&!['LANDING_TOP','HOME'].includes(old.placement)?{placement:'LANDING_TOP' as const}:{})}:old)
    setDirty(true)
    setMessage('')
  }
  function select(draft:PartnerDraft|null){setEditing(draft?{...draft}:null);setDirty(false);setMessage('');setPreviewOpen(false)}
  const closePreview=()=>{setPreviewOpen(false);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))}
  function store(next:PartnerDraft[]){
    try{const json=JSON.stringify(next);if(json.length>PRIVATE_AD_DRAFT_MAX_CHARS){setMessage('Limite de armazenamento local atingido. Remova uma imagem ou um rascunho.');return false}localStorage.setItem(key,json);setDrafts(next);return true}
    catch{setMessage('Não foi possível salvar neste navegador. Nenhuma campanha foi publicada.');return false}
  }
  async function uploadImage(file:File){
    if(!editing||imageBusy||!isCurrent())return
    const id=editing.id;setImageBusy(true);setMessage('')
    try{const image=await preparePrivateAdImage(file);if(!isCurrent())return;setEditing(old=>old?.id===id?{...old,customImage:image,status:'DRAFT'}:old);setDirty(true);setMessage('Imagem preparada apenas neste navegador. Salve o rascunho para conservar a prévia.')}catch(error){if(isCurrent())setMessage(error instanceof Error?error.message:'Não foi possível preparar a imagem.')}finally{setImageBusy(false)}
  }
  async function save(status:PartnerDraft['status']){
    if(!editing||imageBusy||inFlight.current||!isCurrent())return
    const error=partnerDraftError(editing)
    if(error){setMessage(error);return}
    if(status==='QA_READY'&&!await ask({title:'Preparar prévia privada?',description:'Este conteúdo fica apenas disponível neste editor privado. Nenhum visitante verá a campanha.',confirmLabel:'Preparar prévia'}))return
    if(inFlight.current)return
    inFlight.current=true;setBusy(true)
    try{
      if(!await verifyAdmin()||!isCurrent())return
      const exists=drafts.some(item=>item.id===editing.id)
      if(!exists&&drafts.length>=MAX_PARTNER_DRAFTS){setMessage('Limite de rascunhos locais atingido.');return}
      const saved={...editing,status,updated:new Date().toISOString()}
      const next=[saved,...drafts.filter(d=>d.id!==saved.id)]
      if(store(next)){setEditing(saved);setDirty(false);setMessage(status==='QA_READY'?'Prévia privada preparada. Nada está publicado.':'Rascunho salvo neste navegador.')}
    }catch{if(isCurrent())setMessage('Não foi possível verificar a sessão administrativa. Tente novamente.')}finally{inFlight.current=false;setBusy(false)}
  }
  async function remove(){
    if(!editing||inFlight.current||!isCurrent())return
    if(!await ask({title:'Excluir rascunho local?',description:'Apenas esta cópia local será removida deste navegador.',confirmLabel:'Excluir',tone:'danger'}))return
    inFlight.current=true;setBusy(true)
    try{
      if(!await verifyAdmin()||!isCurrent())return
      if(store(drafts.filter(item=>item.id!==editing.id))){select(null);setMessage('Rascunho local excluído.')}
    }catch{if(isCurrent())setMessage('Não foi possível verificar a sessão administrativa. Tente novamente.')}finally{inFlight.current=false;setBusy(false)}
  }
  function start(template=false){select(template?partnerPresentationDraft(crypto.randomUUID()):blankPartnerDraft(crypto.randomUUID()));setDirty(true);if(template)setMessage('Modelo local criado. Edite e salve o rascunho; o anúncio público não muda.')}
  function duplicate(){
    if(!editing||drafts.length>=MAX_PARTNER_DRAFTS)return
    const copy={...editing,id:crypto.randomUUID(),title:(editing.title+' (cópia)').slice(0,100),status:'DRAFT' as const,updated:''}
    select(copy);setDirty(true)
  }
  const error=editing?partnerDraftError(editing):''
  const existing=editing&&drafts.some(item=>item.id===editing.id)

  return <section className="admin-section partners-admin" aria-labelledby="partners-editor-title">
    <header className="partners-admin-header"><div><p className="eyebrow">Nova Partners · Estúdio privado</p><h2 id="partners-editor-title">Banners e pop-ups</h2><p>Planeje campanhas e avisos comunitários sem colocá-los no ar.</p></div><span className="partners-badge">Prévia privada · sem publicação</span></header>
    <p className="partners-warning">Rascunhos de demonstração neste navegador, vinculados à sua conta administrativa. Não são enviados ao servidor, não são compartilhados e não ativam anúncios nem métricas. Não inclua informações confidenciais. A publicação real exige revisão separada.</p>
    <div className="partners-workspace">
      <aside className="partners-drafts" aria-label="Rascunhos locais">
        <div className="partners-list-head"><h3>Rascunhos ({drafts.length}/{MAX_PARTNER_DRAFTS})</h3><button className="secondary-button" type="button" disabled={!ready||dirty||busy||imageBusy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={()=>start()}>+ Novo</button></div>
        <button className="secondary-button partners-template" type="button" disabled={!ready||dirty||busy||imageBusy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={()=>start(true)}>Usar modelo de apresentação</button>
        {!drafts.length?<p className="partners-empty">Nenhum rascunho salvo.</p>:<ul>{drafts.map(item=><li key={item.id}><button className="partners-draft-row" type="button" disabled={dirty||busy||imageBusy} aria-pressed={editing?.id===item.id} onClick={()=>select(item)}><strong>{item.title}</strong><small>{item.format==='BANNER'?'Banner':'Pop-up'} · {item.status==='QA_READY'?'Prévia preparada':'Rascunho'}</small><span>{PARTNER_PLACEMENTS[item.placement]}</span></button></li>)}</ul>}
      </aside>
      <div className="partners-editor">
        {!editing?<div className="partners-empty"><p>Selecione um rascunho ou crie seu primeiro banner para a prévia.</p></div>:<>
          <div className="partners-editor-head"><h3>{existing?'Editar rascunho':'Novo rascunho'}</h3>{dirty?<span>Alterações não salvas</span>:null}</div>
          <form onSubmit={event=>{event.preventDefault();void save('DRAFT')}}>
            <div className="partners-fields">
              <label>Formato<select value={editing.format} onChange={e=>change('format',e.target.value as PartnerDraft['format'])}><option value="BANNER">Banner</option><option value="POPUP">Pop-up descartável (prévia)</option></select></label>
              <label>Posição<select value={editing.placement} onChange={e=>change('placement',e.target.value as PartnerDraft['placement'])}>{Object.entries(PARTNER_PLACEMENTS).filter(([value])=>editing.format==='BANNER'||['LANDING_TOP','HOME'].includes(value)).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              <label className="partners-wide">Título<input value={editing.title} required maxLength={100} onChange={e=>change('title',e.target.value)} placeholder="Uma novidade do Archive"/></label>
              <label className="partners-wide">Texto<textarea value={editing.body} rows={3} maxLength={320} onChange={e=>change('body',e.target.value)} placeholder="Apresente a novidade em poucas palavras."/></label>
              <label className="partners-wide">Imagem (acervo local)<select value={editing.image} disabled={imageBusy} onChange={e=>{change('image',e.target.value as PartnerDraft['image']);change('customImage',undefined)}}>{Object.entries(PARTNER_ASSETS).map(([value,asset])=><option key={value} value={value}>{asset.label}</option>)}</select></label>
              <fieldset className="partners-wide partners-custom-image"><legend>Imagem do dispositivo (prévia privada)</legend><label>Selecionar JPG, PNG ou WebP estático<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||imageBusy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void uploadImage(file)}}/></label><p>{imageBusy?'Preparando imagem…':'Até 4 MB. A imagem é redimensionada e salva apenas neste navegador; não é publicada.'}</p>{editing.customImage?<button className="ghost-button" type="button" disabled={busy||imageBusy} onClick={()=>change('customImage',undefined)}>Remover imagem personalizada</button>:null}</fieldset>
              <label>Destino interno<select value={editing.destination} onChange={e=>change('destination',e.target.value as PartnerDraft['destination'])}>{Object.entries(PARTNER_DESTINATIONS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              <label>Texto do botão<input value={editing.cta} maxLength={36} onChange={e=>change('cta',e.target.value)} placeholder="Conhecer"/></label>
              <label>Início (hora local)<input type="datetime-local" value={editing.starts} onChange={e=>change('starts',e.target.value)}/></label>
              <label>Fim (hora local)<input type="datetime-local" value={editing.ends} onChange={e=>change('ends',e.target.value)}/></label>
            </div>
            {error?<p className="partners-validation">{error}</p>:<p className="partners-schedule">Agenda simulada: {partnerSchedule(editing)}. Não há agendamento real.</p>}
            <div className="partners-actions"><button className="primary-button" type="submit" disabled={busy||imageBusy||!!error}>Salvar rascunho</button><button className="secondary-button" type="button" disabled={busy||imageBusy||!!error} onClick={()=>void save('QA_READY')}>Preparar prévia privada</button><button type="button" className="ghost-button" disabled={busy||imageBusy} onClick={()=>select(drafts.find(d=>d.id===editing.id)||null)}>{dirty?'Descartar alterações':'Fechar edição'}</button>
              {existing&&!dirty?<><button type="button" className="ghost-button" disabled={busy||imageBusy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={duplicate}>Duplicar</button><button type="button" className="danger-button" disabled={busy||imageBusy} onClick={()=>void remove()}>Excluir rascunho</button></>:null}
            </div>
          </form>
          <section className="partners-preview" aria-label="Prévia simulada">
            <div className="partners-preview-top"><h3>Prévia · {PARTNER_PLACEMENTS[editing.placement]}</h3><div role="group" aria-label="Tamanho da prévia"><button type="button" className="secondary-button" aria-pressed={selectedViewport==='desktop'} onClick={()=>setViewport('desktop')}>Desktop</button><button type="button" className="secondary-button" aria-pressed={selectedViewport==='mobile'} onClick={()=>setViewport('mobile')}>Celular</button></div></div>
            <div className={'partners-preview-frame '+selectedViewport}><Creative draft={editing}/></div>
            {editing.format==='POPUP'?<button ref={trigger} type="button" className="secondary-button" onClick={()=>setPreviewOpen(true)}>Testar pop-up</button>:null}
            <p>Clique no banner para testar o destino interno em nova aba, se houver. Nada é publicado: sem links externos, rastreamento, reprodução automática ou abertura para visitantes.</p>
          </section>
        </>}
        {message?<p className="partners-feedback" role="status">{message}</p>:null}
      </div>
    </div>
    {editing&&previewOpen?<dialog ref={dialogRef} className="partners-popup" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();closePreview()}}><div className="partners-popup-head"><h3 id={titleId}>Pop-up de demonstração</h3><button ref={closeButton} type="button" className="secondary-button" onClick={closePreview} aria-label="Fechar pop-up">×</button></div><Creative draft={editing}/><button className="ghost-button" onClick={closePreview}>Fechar prévia</button></dialog>:null}
    {dialog}
  </section>
}
