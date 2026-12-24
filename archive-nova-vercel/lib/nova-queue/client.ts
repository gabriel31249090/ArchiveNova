import { safeSameOriginPath } from '@/lib/safe-return-path'

// Client-side signup queue only. Credentials are sent once to the signup endpoint,
// never to the polling endpoint or browser storage.
export const QUEUED_SIGNUP = process.env.NEXT_PUBLIC_NOVA_SIGNUP_ENABLED === 'true'
export const LEGAL_VERSION = process.env.NEXT_PUBLIC_NOVA_LEGAL_VERSION || ''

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

export async function waitForSignupSlot(signal: AbortSignal, onStatus: (message: string) => void) {
  for (;;) {
    const response = await fetch('/api/nova-queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store', credentials: 'same-origin', signal,
    })
    const data = await response.json()
    if (response.ok && data.state === 'admitted') return
    if (response.ok && data.state === 'waiting') {
      const position = Number(data.position)
      const eta = Number(data.etaSeconds)
      const estimate = Number.isSafeInteger(eta) && eta>=5 && eta<=3600
        ? eta>=3600 ? ' Estimativa: uma hora ou mais.' : ' Estimativa aproximada: '+(eta<60?'menos de um minuto':Math.ceil(eta/60)+' min')+'.'
        : ' Calculando o tempo de espera.'
      onStatus((Number.isSafeInteger(position) && position > 0
        ? 'Posição na fila de cadastro: ' + position + '. Aguarde; você não precisa atualizar.'
        : 'Aguardando uma vaga de cadastro.') + estimate)
      await wait(10000 + Math.random() * 4000, signal)
      continue
    }
    if (data.state === 'rate_limited' || data.state === 'unavailable') {
      onStatus('Muitos cadastros neste momento. Tentaremos novamente automaticamente.')
      const delay = Math.max(10, Math.min(60, Number(data.retryAfter) || 30))
      await wait(delay * 1000 + Math.random() * 2000, signal)
      continue
    }
    if (data.state === 'finished') {
      await wait(1000, signal)
      continue
    }
    if (data.state === 'processing') throw new Error('Um cadastro anterior ainda está sendo processado. Aguarde e tente entrar.')
    if (data.state === 'challenge_required') throw new Error('A proteção contra bots exige uma verificação. Tente novamente mais tarde.')
    throw new Error('O cadastro está temporariamente indisponível. Você pode continuar navegando.')
  }
}

export function safeReturnPath(value: string | null): string | null {
  return safeSameOriginPath(value, window.location.origin)
}
