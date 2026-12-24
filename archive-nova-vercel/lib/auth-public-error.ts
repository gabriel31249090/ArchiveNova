// Authentication UI must never echo provider error text or identify an account's state.
export function publicLoginError(error: {code?:string;status?:number} | null | undefined): string {
  if(error?.status===429 || error?.code==='over_request_rate_limit')return 'Muitas tentativas de acesso. Aguarde um pouco e tente novamente.'
  if(error?.status && error.status>=500)return 'O acesso está temporariamente indisponível. Tente novamente mais tarde.'
  return 'Não foi possível entrar com esses dados. Confira o e-mail e a senha ou use a recuperação de conta.'
}
