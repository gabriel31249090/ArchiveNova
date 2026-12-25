import { safeSameOriginPath } from '@/lib/safe-return-path'
import { QueueWaitError } from '@/lib/nova-queue/public-error'
export { publicQueueWaitError } from '@/lib/nova-queue/public-error'

// Client-side signup queue only. Credentials are sent once to the signup endpoint,
// never to the polling endpoint or browser storage.
export const QUEUED_SIGNUP = process.env.NEXT_PUBLIC_NOVA_SIGNUP_ENABLED === 'true'
export const LEGAL_VERSION = process.env.NEXT_PUBLIC_NOVA_LEGAL_VERSION || ''
const RESUME_KEY='nova-queue-resume'
export function setQueueResume(pending:boolean){try{if(pending)sessionStorage.setItem(RESUME_KEY,'1');else sessionStorage.removeItem(RESUME_KEY)}catch{}}
export function hasQueueResume(){try{return sessionStorage.getItem(RESUME_KEY)==='1'}catch{return false}}
export async function readQueueResume(signal:AbortSignal){
 const r=await fetch('/api/nova-queue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resume:true}),credentials:'same-origin',cache:'no-store',signal});
 const data=await r.json();if(data.state==='none'||data.state==='finished'||data.state==='disabled'){setQueueResume(false);return ''}
 if(data.state==='expired'){setQueueResume(false);return 'Sua reserva expirou. Preencha os dados para entrar novamente na fila.'}
 if(data.state==='waiting'&&Number.isSafeInteger(data.position)&&data.position>0)return 'Sua posição foi preservada: '+data.position+'. Preencha novamente os dados para continuar.'
 if(data.state==='admitted')return 'Sua vaga está disponível por tempo limitado. Preencha novamente os dados para continuar.'
 return 'A fila pode retomar sua reserva. Preencha novamente os dados para continuar.'
}


function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const abort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, milliseconds)
    signal.addEventListener('abort', abort, { once: true })
  })
}

export type QueueWaitNotice = {phase:'checking'|'waiting'|'paused'|'retrying'|'creating';message:string;position?:number;estimate?:string}
export class QueueChallengeRequired extends Error {}
export async function waitForSignupSlot(signal: AbortSignal, onStatus: (notice: QueueWaitNotice) => void, challengeToken?: string) {
  let challenge=challengeToken
  for (;;) {
    const response = await fetch('/api/nova-queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(challenge?{challenge}:{}), cache: 'no-store', credentials: 'same-origin', signal,
    })
    challenge=undefined // A challenge token is single-use; never resend it.
    const data = await response.json()
    if (response.ok && data.state === 'admitted') return
    if (response.ok && data.state === 'waiting') {
      const position = Number(data.position)
      const validPosition=Number.isSafeInteger(position)&&position>0?position:undefined
      if(data.paused===true){onStatus({phase:'paused',position:validPosition,message:'Novos cadastros estão temporariamente pausados. Sua posição será mantida enquanto você aguarda.'});await wait(15000+Math.random()*5000,signal);continue}
      const eta = Number(data.etaSeconds)
      const estimate = Number.isSafeInteger(eta) && eta>=5 && eta<=3600
        ? eta>=3600 ? ' Estimativa: uma hora ou mais.' : ' Estimativa aproximada: '+(eta<60?'menos de um minuto':Math.ceil(eta/60)+' min')+'.'
        : ' Calculando o tempo de espera.'
      onStatus({phase:'waiting',position:validPosition,estimate:estimate.trim(),message:(validPosition!==undefined
        ? 'Posição na fila de cadastro: ' + validPosition + '. Aguarde; você não precisa atualizar.'
        : 'Aguardando uma vaga de cadastro.') + estimate})
      await wait(10000 + Math.random() * 4000, signal)
      continue
    }
    if (data.state === 'rate_limited' || data.state === 'unavailable') {
      onStatus({phase:'retrying',message:'Muitos cadastros neste momento. Tentaremos novamente automaticamente.'})
      const delay = Math.max(10, Math.min(60, Number(data.retryAfter) || 30))
      await wait(delay * 1000 + Math.random() * 2000, signal)
      continue
    }
    if (data.state === 'finished') {
      await wait(1000, signal)
      continue
    }
    if (data.state === 'processing') throw new QueueWaitError('processing')
    if (data.state === 'challenge_required') throw new QueueChallengeRequired('A proteção contra bots solicita uma verificação.')
    throw new QueueWaitError('unavailable')
  }
}

export function safeReturnPath(value: string | null): string | null {
  return safeSameOriginPath(value, window.location.origin)
}
