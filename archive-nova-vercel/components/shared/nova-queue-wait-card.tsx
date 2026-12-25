import type {RefObject} from 'react'
import type {QueueWaitNotice} from '@/lib/nova-queue/client'

const headings:Record<QueueWaitNotice['phase'],string>={checking:'Preparando sua entrada',waiting:'Na fila de cadastro',paused:'Cadastros em pausa',retrying:'Tentaremos novamente',creating:'Concluindo seu cadastro'}
export function NovaQueueWaitCard({notice,cardRef}:{notice:QueueWaitNotice;cardRef:RefObject<HTMLDivElement|null>}){
 const {phase,position,message}=notice
 return <div ref={cardRef} className="nova-queue-wait-card" data-phase={phase} role="group" aria-label="Acompanhamento do cadastro" tabIndex={-1}>
   <div className="nova-queue-card-heading"><span className="nova-queue-dot" aria-hidden="true"/><div><small>FILA DE CADASTRO</small><strong>{headings[phase]}</strong></div></div>
   {position!==undefined&&<div className="nova-queue-position" aria-hidden="true"><span>Número na fila</span><b>#{position}</b></div>}
   <p className="nova-queue-message" role="status" aria-live="polite" aria-atomic="true">{message}</p>
   <p className="nova-queue-help">{phase==='creating'?'Aguarde a confirmação antes de sair.':'A fila é só para criar contas. Você pode cancelar a espera e continuar navegando pelo Archive Nova.'}</p>
 </div>
}
