// Authentication UI must never echo provider error text or identify an account's state.
export function publicLoginError(error: {code?:string;status?:number} | null | undefined): string {
  if(error?.status===429 || error?.code==='over_request_rate_limit')return 'Muitas tentativas de acesso. Aguarde um pouco e tente novamente.'
  if(error?.status && error.status>=500)return 'O acesso está temporariamente indisponível. Tente novamente mais tarde.'
  return 'Não foi possível entrar com esses dados. Confira o e-mail e a senha ou use a recuperação de conta.'
}

// A short client-side quiet period after overload reduces accidental retries.
// This is UX/backpressure only, not a server-side security or capacity limit.
export function publicLoginRetrySeconds(error: {code?:string;status?:number} | null | undefined): number {
  if(error?.status===429 || error?.code==='over_request_rate_limit' || error?.code==='over_email_send_rate_limit')return 60
  if(!error || (error.status && error.status>=500) || error.status===0)return 10
  return 0
}

// Legacy signup is still available while the queued signup rollout is disabled.
// Never reflect provider message/details or distinguish an already registered email.
export function publicSignupError(error: {code?:string;status?:number} | null | undefined): string {
  if(error?.status===429 || error?.code==='over_request_rate_limit' || error?.code==='over_email_send_rate_limit')return 'Muitas tentativas de cadastro. Aguarde um pouco e tente novamente.'
  if(error?.code==='weak_password')return 'Escolha uma senha mais forte e tente novamente.'
  if(error?.code==='email_address_invalid')return 'Confira o formato do endereço de e-mail e tente novamente.'
  if(error?.status && error.status>=500)return 'O cadastro está temporariamente indisponível. Tente novamente mais tarde.'
  return 'Não foi possível criar sua conta. Confira os dados ou tente entrar se você já possui uma conta.'
}
