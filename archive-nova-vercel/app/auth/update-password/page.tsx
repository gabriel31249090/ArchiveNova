import Link from 'next/link'
import { UiLanguageSwitch, UiText } from '@/components/shared/ui-locale'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { RECOVERY_COOKIE, recoveryEnabled, verifyRecoveryProof } from '@/lib/recovery-proof'
import RecoveryPasswordForm from '@/components/auth/recovery-password-form'

export const dynamic = 'force-dynamic'

export default async function UpdatePasswordPage() {
  let verified=false
  if(recoveryEnabled()){
    try{
      const cookie=(await cookies()).get(RECOVERY_COOKIE)?.value
      if(cookie){
        const client=await createClient()
        const {data,error}=await client.auth.getUser()
        const claims=await client.auth.getClaims()
        const sessionId=claims.data?.claims.session_id
        verified=!error&&!claims.error&&!!data.user&&claims.data?.claims.sub===data.user.id&&typeof sessionId==='string'&&verifyRecoveryProof(cookie,data.user.id,sessionId)
      }
    }catch{}
  }
  if(verified)return <RecoveryPasswordForm />
  return <main style={{maxWidth:530,margin:'80px auto',padding:24}}><UiLanguageSwitch/>
    <p className="eyebrow"><UiText message="Archive Nova · Conta"/></p>
    <h1><UiText message="Link de recuperação necessário"/></h1>
    <p><UiText message="Solicite um novo link de recuperação ou abra o link recebido por e-mail. Nenhuma senha foi alterada."/></p>
    <Link className="secondary-button" href="/auth/recover"><UiText message="Recuperar senha"/></Link>
  </main>
}
