'use client'
import {useId,useState,useRef,type FormEvent} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {PROFILE_MEDIA_REASONS,mediaKindLabel,type MediaKind,type MediaReportReason} from '@/lib/nova-profile-media-reports'
import type {MediaMap} from './nova-profile-media'

export function ProfileMediaReportForm({client,id,media}:{client:SupabaseClient;id:string;media:MediaMap}){
 const available=(['avatar','banner'] as const).filter(kind=>Boolean(media[kind]))
 const [open,setOpen]=useState(false),[kind,setKind]=useState<MediaKind>(available[0]||'avatar'),[reason,setReason]=useState<MediaReportReason>('OTHER'),[details,setDetails]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const pending=useRef(false),uid=useId()
 if(!available.length)return null
 async function submit(event:FormEvent){
  event.preventDefault();if(pending.current||!media[kind])return
  pending.current=true;setBusy(true);setNotice('')
  try{
   const {data,error}=await client.rpc('nova_report_profile_media',{target_owner:id,target_kind:kind,target_asset:media[kind]!.asset_id,report_reason:reason,report_details:details.trim()})
   if(error){setNotice(error.message.includes('RATE_LIMITED')?'Limite temporário de denúncias. Aguarde alguns minutos.':error.message.includes('MEDIA_NOT_AVAILABLE')?'Essa imagem não está mais disponível. Atualize o perfil.':'Não foi possível enviar a denúncia. Tente novamente.');return}
   if(data==='reported'||data==='already_reported'){setNotice(data==='already_reported'?'Você já denunciou esta versão da imagem.':'Denúncia enviada à equipe de moderação.');setDetails('');setOpen(false)}
   else setNotice('Não foi possível confirmar o envio.')
  }catch{setNotice('Não foi possível enviar a denúncia. Tente novamente.')}
  finally{pending.current=false;setBusy(false)}
 }
 return <div className="nova-media-report">
  <button className="secondary-button nova-media-report-toggle" type="button" disabled={busy} aria-expanded={open} aria-controls={open?uid:undefined} onClick={()=>{setOpen(!open);setNotice('')}}>Denunciar imagem do perfil</button>
  {open?<form id={uid} onSubmit={submit}>
   <strong>Denunciar imagem</strong>
   <p>A equipe analisará a versão que você está vendo.</p>
   <label>Imagem<select value={kind} onChange={event=>setKind(event.target.value as MediaKind)} disabled={busy}>{available.map(k=><option key={k} value={k}>{mediaKindLabel(k)}</option>)}</select></label>
   <label>Motivo<select value={reason} onChange={event=>setReason(event.target.value as MediaReportReason)} disabled={busy}>{PROFILE_MEDIA_REASONS.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
   <label>Detalhes (opcional)<textarea rows={3} maxLength={500} value={details} onChange={event=>setDetails(event.target.value)} disabled={busy} placeholder="Não inclua senhas ou dados pessoais."/></label>
   <div className="nova-media-review-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setOpen(false);setDetails('')}}>Cancelar</button><button className="primary-button" disabled={busy}>{busy?'Enviando…':'Enviar denúncia'}</button></div>
  </form>:null}
  {notice?<p role="status">{notice}</p>:null}
 </div>
}
