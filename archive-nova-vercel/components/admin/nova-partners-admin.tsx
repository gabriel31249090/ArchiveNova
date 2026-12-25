'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { useEffect, useId, useRef, useState } from 'react'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import {
  blankPartnerDraft, partnerPresentationDraft, partnerDestinationPath, parsePartnerDrafts, partnerDraftKey, partnerDraftError, partnerSchedule,
  MAX_PARTNER_DRAFTS, PARTNER_ASSETS, PARTNER_DESTINATIONS, PARTNER_PLACEMENTS,
  type PartnerDraft,
} from '@/lib/nova-partner-drafts'

function Creative({draft}:{draft:PartnerDraft}){
  const { t, translateKnownMessage, locale } = useUiLocale()

  const image=PARTNER_ASSETS[draft.image]
  const destination=draft.cta.trim()?partnerDestinationPath(draft.destination):null
  const creative=<div className="partners-creative">
    {image.src?<img src={image.src} alt="" width="180" height="180" loading="lazy" decoding="async"/>:<span className="partners-art" aria-hidden="true">✦</span>}
    <div className="partners-creative-copy"><small>{t("Demonstração · Prévia privada")}</small><h3>{draft.title.trim()||t('Sua mensagem aparece aqui')}</h3><p>{draft.body.trim()||t('Escreva uma mensagem curta para a comunidade.')}</p>
      {destination?<span className="partners-cta-example">{draft.cta} ↗</span>:null}
    </div>
  </div>
  return destination?<a className="partners-creative-link" href={destination} target="_blank" rel="noopener noreferrer" aria-label={t("Testar destino:")+" "+translateKnownMessage(PARTNER_DESTINATIONS[draft.destination])+" "+t("(abre em nova aba)")}>{creative}</a>:creative
}

export function NovaPartnersAdmin({viewerId,verifyAdmin,isCurrent}:{viewerId:string;verifyAdmin:()=>Promise<boolean>;isCurrent:()=>boolean}){
  return <PartnerEditor key={viewerId} viewerId={viewerId} verifyAdmin={verifyAdmin} isCurrent={isCurrent}/>
}

function PartnerEditor({viewerId,verifyAdmin,isCurrent}:{viewerId:string;verifyAdmin:()=>Promise<boolean>;isCurrent:()=>boolean}){
  const { t, translateKnownMessage, locale } = useUiLocale()

  const [drafts,setDrafts]=useState<PartnerDraft[]>([])
  const [editing,setEditing]=useState<PartnerDraft|null>(null)
  const [ready,setReady]=useState(false)
  const [dirty,setDirty]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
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
    try{localStorage.setItem(key,JSON.stringify(next));setDrafts(next);return true}
    catch{setMessage('Não foi possível salvar neste navegador. Nenhuma campanha foi publicada.');return false}
  }
  async function save(status:PartnerDraft['status']){
    if(!editing||inFlight.current||!isCurrent())return
    const error=partnerDraftError(editing)
    if(error){setMessage(error);return}
    if(status==='QA_READY'&&!await ask({title:t('Preparar prévia privada?'),description:t('Este conteúdo fica apenas disponível neste editor privado. Nenhum visitante verá a campanha.'),confirmLabel:t('Preparar prévia')}))return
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
    if(!await ask({title:t('Excluir rascunho local?'),description:t('Apenas esta cópia local será removida deste navegador.'),confirmLabel:t('Excluir'),tone:'danger'}))return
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
    <header className="partners-admin-header"><div><p className="eyebrow">{t("Nova Partners · Estúdio privado")}</p><h2 id="partners-editor-title">{t("Banners e pop-ups")}</h2><p>{t("Planeje campanhas e avisos comunitários sem colocá-los no ar.")}</p></div><span className="partners-badge">{t("Prévia privada · sem publicação")}</span></header>
    <p className="partners-warning">{t("Rascunhos de demonstração neste navegador, vinculados à sua conta administrativa. Não são enviados ao servidor, não são compartilhados e não ativam anúncios nem métricas. Não inclua informações confidenciais. A publicação real exige revisão separada.")}</p>
    <div className="partners-workspace">
      <aside className="partners-drafts" aria-label={t("Rascunhos locais")}>
        <div className="partners-list-head"><h3>{t("Rascunhos")} ({drafts.length}/{MAX_PARTNER_DRAFTS})</h3><button className="secondary-button" type="button" disabled={!ready||dirty||busy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={()=>start()}>{t("+ Novo")}</button></div>
        <button className="secondary-button partners-template" type="button" disabled={!ready||dirty||busy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={()=>start(true)}>{t("Usar modelo de apresentação")}</button>
        {!drafts.length?<p className="partners-empty">{t("Nenhum rascunho salvo.")}</p>:<ul>{drafts.map(item=><li key={item.id}><button className="partners-draft-row" type="button" disabled={dirty||busy} aria-pressed={editing?.id===item.id} onClick={()=>select(item)}><strong>{item.title}</strong><small>{item.format==='BANNER'?'Banner':'Pop-up'} · {item.status==='QA_READY'?t('Prévia preparada'):t('Rascunho')}</small><span>{translateKnownMessage(PARTNER_PLACEMENTS[item.placement])}</span></button></li>)}</ul>}
      </aside>
      <div className="partners-editor">
        {!editing?<div className="partners-empty"><p>{t("Selecione um rascunho ou crie seu primeiro banner para a prévia.")}</p></div>:<>
          <div className="partners-editor-head"><h3>{existing?t('Editar rascunho'):t('Novo rascunho')}</h3>{dirty?<span>{t("Alterações não salvas")}</span>:null}</div>
          <form onSubmit={event=>{event.preventDefault();void save('DRAFT')}}>
            <div className="partners-fields">
              <label>{t("Formato")}<select value={editing.format} onChange={e=>change('format',e.target.value as PartnerDraft['format'])}><option value="BANNER">Banner</option><option value="POPUP">{t("Pop-up descartável (prévia)")}</option></select></label>
              <label>{t("Posição")}<select value={editing.placement} onChange={e=>change('placement',e.target.value as PartnerDraft['placement'])}>{Object.entries(PARTNER_PLACEMENTS).filter(([value])=>editing.format==='BANNER'||['LANDING_TOP','HOME'].includes(value)).map(([value,label])=><option key={value} value={value}>{translateKnownMessage(label)}</option>)}</select></label>
              <label className="partners-wide">{t("Título")}<input value={editing.title} required maxLength={100} onChange={e=>change('title',e.target.value)} placeholder={t("Uma novidade do Archive")}/></label>
              <label className="partners-wide">{t("Texto")}<textarea value={editing.body} rows={3} maxLength={320} onChange={e=>change('body',e.target.value)} placeholder={t("Apresente a novidade em poucas palavras.")}/></label>
              <label className="partners-wide">{t("Imagem (acervo local)")}<select value={editing.image} onChange={e=>change('image',e.target.value as PartnerDraft['image'])}>{Object.entries(PARTNER_ASSETS).map(([value,asset])=><option key={value} value={value}>{translateKnownMessage(asset.label)}</option>)}</select></label>
              <label>{t("Destino interno")}<select value={editing.destination} onChange={e=>change('destination',e.target.value as PartnerDraft['destination'])}>{Object.entries(PARTNER_DESTINATIONS).map(([value,label])=><option key={value} value={value}>{translateKnownMessage(label)}</option>)}</select></label>
              <label>{t("Texto do botão")}<input value={editing.cta} maxLength={36} onChange={e=>change('cta',e.target.value)} placeholder={t("Conhecer")}/></label>
              <label>{t("Início (hora local)")}<input type="datetime-local" value={editing.starts} onChange={e=>change('starts',e.target.value)}/></label>
              <label>{t("Fim (hora local)")}<input type="datetime-local" value={editing.ends} onChange={e=>change('ends',e.target.value)}/></label>
            </div>
            {error?<p className="partners-validation">{translateKnownMessage(error)}</p>:<p className="partners-schedule">{t("Agenda simulada:")}{' '}{partnerSchedule(editing)}. Não há agendamento real.</p>}
            <div className="partners-actions"><button className="primary-button" type="submit" disabled={busy||!!error}>{t("Salvar rascunho")}</button><button className="secondary-button" type="button" disabled={busy||!!error} onClick={()=>void save('QA_READY')}>{t("Preparar prévia privada")}</button><button type="button" className="ghost-button" disabled={busy} onClick={()=>select(drafts.find(d=>d.id===editing.id)||null)}>{dirty?t('Descartar alterações'):t('Fechar edição')}</button>
              {existing&&!dirty?<><button type="button" className="ghost-button" disabled={busy||drafts.length>=MAX_PARTNER_DRAFTS} onClick={duplicate}>{t("Duplicar")}</button><button type="button" className="danger-button" disabled={busy} onClick={()=>void remove()}>{t("Excluir rascunho")}</button></>:null}
            </div>
          </form>
          <section className="partners-preview" aria-label={t("Prévia simulada")}>
            <div className="partners-preview-top"><h3>{t("Prévia")} · {translateKnownMessage(PARTNER_PLACEMENTS[editing.placement])}</h3><div role="group" aria-label={t("Tamanho da prévia")}><button type="button" className="secondary-button" aria-pressed={selectedViewport==='desktop'} onClick={()=>setViewport('desktop')}>Desktop</button><button type="button" className="secondary-button" aria-pressed={selectedViewport==='mobile'} onClick={()=>setViewport('mobile')}>{t("Celular")}</button></div></div>
            <div className={'partners-preview-frame '+selectedViewport}><Creative draft={editing}/></div>
            {editing.format==='POPUP'?<button ref={trigger} type="button" className="secondary-button" onClick={()=>setPreviewOpen(true)}>{t("Testar pop-up")}</button>:null}
            <p>{t("Clique no banner para testar o destino interno em nova aba, se houver. Nada é publicado: sem links externos, rastreamento, reprodução automática ou abertura para visitantes.")}</p>
          </section>
        </>}
        {message?<p className="partners-feedback" role="status">{translateKnownMessage(message)}</p>:null}
      </div>
    </div>
    {editing&&previewOpen?<dialog ref={dialogRef} className="partners-popup" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();closePreview()}}><div className="partners-popup-head"><h3 id={titleId}>{t("Pop-up de demonstração")}</h3><button ref={closeButton} type="button" className="secondary-button" onClick={closePreview} aria-label={t("Fechar pop-up")}>×</button></div><Creative draft={editing}/><button className="ghost-button" onClick={closePreview}>{t("Fechar prévia")}</button></dialog>:null}
    {dialog}
  </section>
}
