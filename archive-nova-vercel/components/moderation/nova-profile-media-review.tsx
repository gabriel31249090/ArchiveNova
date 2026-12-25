'use client'
import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {NovaConfirmOptions} from '@/components/ui/nova-confirm'
import {PROFILE_MEDIA_REASONS,mediaKindLabel,mediaReportPreview,normalizeMediaReview,type ProfileMediaReport,type ProfileMediaLock} from '@/lib/nova-profile-media-reports'
const when=(date:string)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(date))

function ReportPreview({report,onReady}:{report:ProfileMediaReport;onReady:(ready:boolean)=>void}){
 const src=mediaReportPreview(report)
 const [failed,setFailed]=useState(false)
 if(!src)return <div className="nova-media-review-unavailable">{!report.is_current?'A versão denunciada foi substituída ou removida.':report.hidden?'Imagem já ocultada.':'A conta não está ativa.'}</div>
 if(failed)return <div className="nova-media-review-unavailable">Não foi possível verificar esta imagem. Atualize a fila antes de ocultar.</div>
 return <img className="nova-media-review-poster" src={src} alt={mediaKindLabel(report.kind)+' denunciado'} decoding="async" loading="lazy" onLoad={()=>onReady(true)} onError={()=>{setFailed(true);onReady(false)}}/>
}
function ReportCard({report,busy,onDecision}:{report:ProfileMediaReport;busy:boolean;onDecision:(report:ProfileMediaReport,decision:'REVIEWING'|'DISMISSED'|'HIDE')=>void}){
 const [previewReady,setPreviewReady]=useState(false)
 return <article className="nova-media-review-card">
  <div className="nova-media-review-summary"><div><strong>{mediaKindLabel(report.kind)} de <Link prefetch={false} href={'/users/'+encodeURIComponent(report.username)}> @{report.username}</Link></strong><p>{PROFILE_MEDIA_REASONS.find(r=>r.key===report.reason)?.label||'Outro motivo'} · {report.status==='OPEN'?'Nova':'Em revisão'}</p></div><small>{when(report.created_at)}</small></div>
  <ReportPreview key={report.asset_id+String(report.is_current)+String(report.hidden)+String(report.owner_active)} report={report} onReady={setPreviewReady}/>
  {report.details?<p className="nova-media-review-detail">{report.details}</p>:<p className="nova-media-review-detail">Sem detalhes adicionais.</p>}
  {!report.is_current?<small>Não é possível ocultar uma imagem nova usando uma denúncia antiga.</small>:null}
  <div className="nova-media-review-actions">
   {report.status==='OPEN'?<button type="button" className="secondary-button" disabled={busy} onClick={()=>onDecision(report,'REVIEWING')}>Assumir revisão</button>:null}
   <button type="button" className="ghost-button" disabled={busy} onClick={()=>onDecision(report,'DISMISSED')}>Descartar denúncia</button>
   <button type="button" className="danger-button" disabled={busy||!previewReady||!report.is_current||report.hidden||!report.owner_active} onClick={()=>onDecision(report,'HIDE')}>Ocultar imagem</button>
  </div>
 </article>
}
export function ProfileMediaReview({client,confirm,rpc,isCurrent}:{client:SupabaseClient;confirm:(options:NovaConfirmOptions)=>Promise<boolean>;rpc:(name:string,args:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>;isCurrent:()=>boolean}){
 const [open,setOpen]=useState(false),[data,setData]=useState<{reports:ProfileMediaReport[];locks:ProfileMediaLock[]}|null>(null),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const guard=useRef(false),epoch=useRef(0)
 async function refresh(){
  const request=++epoch.current;setLoading(true)
  try{const {data:payload,error}=await rpc('nova_profile_media_review_queue',{limit_count:40})
   if(request!==epoch.current||!isCurrent())return
   const result=normalizeMediaReview(payload)
   if(error||!result){setData(null);setNotice('Não foi possível abrir a fila de imagens.');return}
   setData(result)
  }catch{if(request===epoch.current){setData(null);setNotice('Não foi possível abrir a fila de imagens.')}}
  finally{if(request===epoch.current)setLoading(false)}
 }
 useEffect(()=>{if(open)void refresh();return()=>{epoch.current++}},[open,client])
 async function review(report:ProfileMediaReport,decision:'REVIEWING'|'DISMISSED'|'HIDE'){
  if(guard.current)return
  guard.current=true;setBusy(true)
  try{
   if(decision==='HIDE'&&!(await confirm({title:'Ocultar esta imagem?',description:'O avatar ou banner ficará indisponível ao público. Novos envios desse tipo ficam bloqueados até a revisão da equipe.',confirmLabel:'Ocultar imagem',tone:'danger'})))return
   const {error}=await rpc('nova_review_profile_media_report',{target_report:report.id,decision})
   if(!isCurrent())return
   setNotice(error?(error.message.includes('REPORT_STALE_ASSET')?'A versão mudou. Nenhuma imagem nova foi ocultada.':'Não foi possível registrar a decisão. A fila será atualizada.'):'Decisão registrada.')
   await refresh()
  }catch{setNotice('Conexão indisponível. Atualize a fila para confirmar.');await refresh()}
  finally{guard.current=false;setBusy(false)}
 }
 async function restore(lock:ProfileMediaLock){
  if(guard.current)return
  guard.current=true;setBusy(true)
  try{
   if(!(await confirm({title:'Restaurar '+mediaKindLabel(lock.kind).toLowerCase()+'?',description:'Este tipo de imagem voltará a poder aparecer no perfil, inclusive se o usuário tiver um link anterior salvo.',confirmLabel:'Restaurar permissão'})))return
   const {error}=await rpc('nova_restore_profile_media_lock',{target_owner:lock.owner_id,target_kind:lock.kind,expected_updated_at:lock.updated_at})
   if(!isCurrent())return
   setNotice(error?'O bloqueio mudou ou não pôde ser restaurado. Atualize a fila.':'Permissão restaurada e decisão registrada.')
   await refresh()
  }catch{setNotice('Conexão indisponível. Atualize a fila para confirmar.');await refresh()}
  finally{guard.current=false;setBusy(false)}
 }
 return <section className="nova-media-review" aria-label="Moderação de imagens de perfil">
  <header><div><p className="eyebrow">NovaShield · perfis</p><h2>Imagens denunciadas</h2><p>Revise avatares e banners enviados ao Archive Nova.</p></div><button type="button" className="secondary-button" aria-expanded={open} disabled={busy} onClick={()=>{setOpen(!open);setNotice('');if(open)setData(null)}}>{open?'Recolher fila':'Abrir fila de imagens'}</button></header>
  {open?<><div className="nova-media-review-actions"><button type="button" className="secondary-button" disabled={busy||loading} onClick={()=>void refresh()}>Atualizar fila</button></div>
   {notice?<p role="status">{notice}</p>:null}
   {loading?<p role="status">Carregando denúncias…</p>:data?<><h3>Denúncias abertas ({data.reports.length})</h3>{data.reports.length?<div className="nova-media-review-grid">{data.reports.map(r=><ReportCard key={r.id+String(r.is_current)+String(r.hidden)} report={r} busy={busy} onDecision={(r,d)=>void review(r,d)}/>)}</div>:<p>Nenhuma denúncia pendente.</p>}
    <h3>Imagens ocultadas ({data.locks.length})</h3>{data.locks.length?<div className="nova-media-review-grid">{data.locks.map(l=><article className="nova-media-review-card" key={l.owner_id+l.kind+l.updated_at}><strong>{mediaKindLabel(l.kind)} de @{l.username}</strong><small>Bloqueado em {when(l.updated_at)}</small><button type="button" className="secondary-button" disabled={busy} onClick={()=>void restore(l)}>Restaurar permissão</button></article>)}</div>:<p>Nenhum bloqueio ativo.</p>}<small>Até 40 registros por categoria nesta visualização. Denúncias encerradas não aparecem na fila.</small></>:null}</>:null}
 </section>
}
