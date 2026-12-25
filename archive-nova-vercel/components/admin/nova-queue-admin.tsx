'use client'
import {useCallback,useEffect,useState} from 'react'
import type {NovaConfirmOptions} from '@/components/ui/nova-confirm'

type Metrics={gateEnabled:boolean;admissionsPaused:boolean;capacity:number;adaptiveEnabled?:boolean;effectiveCapacity?:number;adaptiveReason?:string;waiting:number;admitted:number;processing:number;completedFiveMinutes:number;staleClaims:number;available:number;sampledAt:string}
function parseMetrics(value:unknown):Metrics|null{
 if(!value||typeof value!=='object')return null
 const m=value as Record<string,unknown>
 if(typeof m.gateEnabled!=='boolean'||typeof m.admissionsPaused!=='boolean'||typeof m.sampledAt!=='string'||!Number.isFinite(Date.parse(m.sampledAt)))return null
 if(!['capacity','waiting','admitted','processing','completedFiveMinutes','staleClaims','available'].every(k=>Number.isSafeInteger(m[k])&&Number(m[k])>=0))return null
 if(m.adaptiveEnabled!==undefined&&typeof m.adaptiveEnabled!=='boolean'||m.effectiveCapacity!==undefined&&(!Number.isSafeInteger(m.effectiveCapacity)||Number(m.effectiveCapacity)<1)||m.adaptiveReason!==undefined&&typeof m.adaptiveReason!=='string')return null
 return m as unknown as Metrics
}
export function NovaQueueAdmin({confirm,rpc,isCurrent}:{confirm:(options:NovaConfirmOptions)=>Promise<boolean>;rpc:(name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>;isCurrent:()=>boolean}){
 const [metrics,setMetrics]=useState<Metrics|null>(null),[capacity,setCapacity]=useState(''),[paused,setPaused]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const update=useCallback((value:unknown)=>{const m=parseMetrics(value);if(!m){setMessage('Não foi possível consultar a fila.');return false}setMetrics(m);setCapacity(String(m.capacity));setPaused(m.admissionsPaused);return true},[])
 const refresh=useCallback(async()=>{
  setBusy(true);setMessage('');try{const result=await rpc('nova_queue_admin_metrics');if(!isCurrent())return;if(result.error||!update(result.data))setMessage('Não foi possível consultar os dados da fila.')}catch{setMessage('Não foi possível consultar os dados da fila.')}finally{setBusy(false)}
 },[rpc,update,isCurrent])
 useEffect(()=>{void refresh()},[refresh])
 async function save(){
  const n=Number(capacity)
  if(!metrics||busy||!Number.isInteger(n)||n<1||n>300)return
  if(!(await confirm({title:paused?'Pausar novas admissões?':'Atualizar capacidade da fila?',description:'Reservas em uso continuam válidas. Esta alteração não liga nem desliga a proteção do cadastro e não limita a navegação.',confirmLabel:'Aplicar',tone:paused?'danger':'default'})))return
  setBusy(true);setMessage('')
  try{const r=await rpc('nova_queue_admin_controls',{next_capacity:n,next_pause:paused});if(!isCurrent())return;if(r.error||!update(r.data))setMessage('Não foi possível atualizar a fila. Nenhuma confirmação recebida.');else setMessage('Configuração registrada.')}catch{setMessage('Não foi possível confirmar a alteração. Atualize antes de repetir.')}finally{setBusy(false)}
 }
 return <section className="admin-section"><div className="admin-section-head"><div><h2>Nova Queue · cadastro</h2><p>Visão agregada de admissões e capacidade. Nenhuma senha, e-mail ou identificador de visitante é exibido.</p></div><button className="secondary-button" disabled={busy} onClick={()=>void refresh()}>Atualizar métricas</button></div>
 {message&&<p role="status" aria-live="polite">{message}</p>}
 {metrics?<><p role="status">Proteção de cadastro: <strong>{metrics.gateEnabled?'Ativa':'Desativada'}</strong> · {metrics.admissionsPaused?'Novas admissões pausadas':'Admissões não pausadas'}</p>
 <div className="admin-analytics-summary">{[['Teto efetivo',metrics.effectiveCapacity??metrics.capacity],['Na espera',metrics.waiting],['Vagas reservadas',metrics.admitted],['Cadastros em execução',metrics.processing],['Vagas disponíveis',metrics.available],['Concluídos em 5 minutos',metrics.completedFiveMinutes],['Execuções antigas',metrics.staleClaims]].map(([label,value])=><article key={String(label)}><small>{label}</small><strong>{value}</strong></article>)}</div>
 <p>Adaptação automática: <strong>{metrics.adaptiveEnabled?'Ativa':'Desativada'}</strong>. A ativação depende de validação da capacidade real.</p><section className="admin-section"><h3>Controle de admissão</h3><p>O valor 300 é um teto de configuração, não uma capacidade já comprovada. Reduzir o teto preserva quem já tem vaga. A pausa impede alocar novas vagas sem derrubar o site.</p><label>Limite de vagas <input type="number" min={1} max={300} step={1} value={capacity} onChange={e=>setCapacity(e.target.value)} disabled={busy}/></label><label><input type="checkbox" checked={paused} onChange={e=>setPaused(e.target.checked)} disabled={busy}/> Pausar novas admissões</label><button className="primary-button" disabled={busy||!Number.isInteger(Number(capacity))||Number(capacity)<1||Number(capacity)>300||(Number(capacity)===metrics.capacity&&paused===metrics.admissionsPaused)} onClick={()=>void save()}>Aplicar alterações</button></section><small>Última amostra: {new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium'}).format(new Date(metrics.sampledAt))}</small></>:<p>{busy?'Consultando a fila…':'Nenhum dado disponível.'}</p>}
 </section>
}
