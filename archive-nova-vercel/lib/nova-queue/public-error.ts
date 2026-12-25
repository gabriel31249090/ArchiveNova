// A fixed code is the only queue error detail the UI may render. In particular,
// a fetch/JSON parsing exception must not echo any provider response content.
export class QueueWaitError extends Error {
  readonly kind: 'processing' | 'unavailable'
  constructor(kind: 'processing' | 'unavailable') { super('Queue wait failed'); this.name = 'QueueWaitError'; this.kind = kind }
}
export function publicQueueWaitError(error: unknown): string {
  if(error instanceof QueueWaitError && error.kind==='processing')return 'Um cadastro anterior ainda está sendo processado. Aguarde e tente entrar.'
  return 'O cadastro está temporariamente indisponível. Você pode continuar navegando.'
}
