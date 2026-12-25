'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import type {NovaConfirmOptions} from '@/components/ui/nova-confirm'

type Metrics={gateEnabled:boolean;admissionsPaused:boolean;capacity:number;adaptiveEnabled?:boolean;effectiveCapacity?:number;adaptiveReason?:string;waiting:number;admitted:number;processing:number;completedFiveMinutes:number;staleClaims:number;available:number;sampledAt:string}
type Notice={kind:'error'|'success';text:string}
const numberFormat=new Intl.NumberFormat('pt-BR')
const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium'})
const validCapacity=(n:unknown)=>typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=300
function parseMetrics(value:unknown):Metrics|null{
 if(!value||typeof value!=='object')return null
 const m=value as Record<string,unknown>
 if(typeof m.gateEnabled!=='boolean'||typeof m.admissionsPaused!=='boolean'||typeof m.sampledAt!=='string'||!Number.isFinite(Date.parse(m.sampledAt)))return null
 if(!validCapacity(m.capacity)||!['waiting','admitted','processing','completedFiveMinutes','staleClaims','available'].every(k=>Number.isSafeInteger(m[k])&&Number(m[k])>=0))return null
 if(m.adaptiveEnabled!==undefined&&typeof m.adaptiveEnabled!=='boolean'||m.effectiveCapacity!==undefined&&(!validCapacity(m.effectiveCapacity)||Number(m.effectiveCapacity)>Number(m.capacity))||m.adaptiveReason!==undefined&&typeof m.adaptiveReason!=='string')return null
 return m as unknown as Metrics
}

export function NovaQueueAdmin({confirm,rpc,isCurrent}:{confirm:(options:NovaConfirmOptions)=>Promise<boolean>;rpc:(name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>;isCurrent:()=>boolean}){
 const [metrics,setMetrics]=useState<Metrics|null>(null),[capacity,setCapacity]=useState(''),[paused,setPaused]=useState(false)
 const [busy,setBusy]=useState(false),[fresh,setFresh]=useState(false),[notice,setNotice]=useState<Notice|null>(null)
 const confirming=useRef(false)
 const update=useCallback((value:unknown)=>{
  const m=parseMetrics(value)
  if(!m){setFresh(false);return false}
  setMetrics(m);setCapacity(String(m.capacity));setPaused(m.admissionsPaused);setFresh(true);return true
 },[])
 const refresh=useCallback(async(announce=false)=>{
  setBusy(true);setFresh(false);setNotice(null)
  try{
   const result=await rpc('nova_queue_admin_metrics')
   if(!isCurrent())return
   if(result.error||!update(result.data))setNotice({kind:'error',text:'Não foi possível consultar os dados da fila.'})
   else if(announce)setNotice({kind:'success',text:'Métricas atualizadas.'})
  }catch{if(isCurrent())setNotice({kind:'error',text:'Não foi possível consultar os dados da fila.'})}
  finally{if(isCurrent())setBusy(false)}
 },[rpc,update,isCurrent])
 useEffect(()=>{void refresh()},[refresh])
 const n=Number(capacity),changed=Boolean(metrics&&(metrics.capacity!==n||metrics.admissionsPaused!==paused))
 const canSave=Boolean(metrics&&fresh&&!busy&&validCapacity(n)&&changed)
 async function save(){
  if(!canSave||confirming.current)return
  confirming.current=true
  try{
   if(!(await confirm({title:paused?'Pausar novas admissões?':'Atualizar capacidade da fila?',description:`Teto configurado: ${numberFormat.format(n)}. ${paused?'Novas admissões ficarão pausadas.':'Novas admissões não ficarão pausadas.'} Reservas em uso continuam válidas. Esta alteração não liga nem desliga a proteção do cadastro e não limita a navegação.`,confirmLabel:'Aplicar',tone:paused?'danger':'default'})))return
   if(!isCurrent())return
   setBusy(true);setFresh(false);setNotice(null)
   try{
    const r=await rpc('nova_queue_admin_controls',{next_capacity:n,next_pause:paused})
    if(!isCurrent())return
    if(r.error||!update(r.data))setNotice({kind:'error',text:'Não foi possível atualizar a fila. Nenhuma confirmação recebida. Atualize antes de repetir.'})
    else setNotice({kind:'success',text:'Configuração registrada.'})
   }catch{if(isCurrent())setNotice({kind:'error',text:'Não foi possível confirmar a alteração. Atualize antes de repetir.'})}
   finally{if(isCurrent())setBusy(false)}
  }finally{confirming.current=false}
 }
 return <section className="admin-section nova-queue-admin" aria-busy={busy}>
  <div className="admin-section-head"><div><h2>Nova Queue · cadastro</h2><p>Visão agregada de admissões e capacidade. Nenhuma senha, e-mail ou identificador de visitante é exibido.</p></div><button type="button" className="secondary-button" disabled={busy} onClick={()=>void refresh(true)}>{busy?'Aguarde…':'Atualizar métricas'}</button></div>
  {notice&&<p className={'nova-queue-admin-notice '+notice.kind} role="status" aria-live="polite">{notice.text}</p>}
  {metrics?<>
   <div className="nova-queue-admin-states"><span>Proteção de cadastro: <strong>{metrics.gateEnabled?'Ativa':'Desativada'}</strong></span><span>{metrics.admissionsPaused?'Novas admissões pausadas':'Admissões não pausadas'}</span></div>
   {!fresh&&!busy?<div className="nova-queue-admin-stale"><strong>Amostra desatualizada</strong><p>Estes são os últimos dados confirmados. Atualize as métricas antes de editar os controles.</p></div>:null}
   <div className="nova-queue-admin-metrics" aria-label="Métricas de admissão">
    {([['Teto efetivo',metrics.effectiveCapacity??metrics.capacity],['Na espera',metrics.waiting],['Vagas reservadas',metrics.admitted],['Cadastros em execução',metrics.processing],['Vagas disponíveis',metrics.available],['Concluídos em 5 minutos',metrics.completedFiveMinutes],['Execuções antigas',metrics.staleClaims]] as [string,number][]).map(([label,value])=><article key={label}><small>{label}</small><strong>{numberFormat.format(value)}</strong></article>)}
   </div>
   <p className="nova-queue-admin-adaptive">Adaptação automática: <strong>{metrics.adaptiveEnabled?'Ativa':'Desativada'}</strong>. A ativação depende de validação da capacidade real.</p>
   <section className="nova-queue-admin-controls" aria-labelledby="nova-queue-controls-title"><h3 id="nova-queue-controls-title">Controle de admissão</h3><p>O valor 300 é um teto de configuração, não uma capacidade já comprovada. Reduzir o teto preserva quem já tem vaga. A pausa impede alocar novas vagas sem derrubar o site.</p>
    <label className="nova-queue-capacity-label">Limite de vagas <input type="number" min={1} max={300} step={1} value={capacity} onChange={e=>setCapacity(e.target.value)} disabled={busy||!fresh}/></label>
    <label className="nova-queue-pause-label"><input type="checkbox" checked={paused} onChange={e=>setPaused(e.target.checked)} disabled={busy||!fresh}/> Pausar novas admissões</label>
    <button type="button" className="primary-button" disabled={!canSave} onClick={()=>void save()}>Aplicar alterações</button>
   </section>
   <small className="nova-queue-admin-sample">Última amostra: {dateFormat.format(new Date(metrics.sampledAt))}</small>
  </>:<p role="status">{busy?'Consultando a fila…':'Nenhum dado disponível.'}</p>}
 </section>
}
