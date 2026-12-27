'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { UiLanguageSwitch } from '@/components/shared/ui-locale'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const enabled = process.env.NEXT_PUBLIC_NOVA_RECOVERY_ENABLED === 'true'

export default function RecoverPage() {
  const { t } = useUiLocale()

  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [cooldown,setCooldown] = useState(0)
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!enabled || busy || Date.now()<cooldown) return
    const form=e.currentTarget
    const email=String(new FormData(form).get('email')||'').trim()
    if (!email || email.length>254) return
    setBusy(true);setCooldown(Date.now()+60000)
    try {
      // Provider handles one-time recovery email (never store or log the email).
      await createClient().auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+'/auth/update-password'})
    } catch {}
    finally {
      form.reset();setBusy(false)
      // Always generic, including for unknown addresses and provider errors.
      setMessage('Se houver uma conta elegível e o serviço de e-mail estiver disponível, você receberá um link de recuperação. Confira também o spam. Aguarde um minuto antes de tentar novamente.')
      window.setTimeout(()=>setCooldown(0),60000)
    }
  }
  return <main style={{maxWidth:530,margin:'80px auto',padding:24}}><UiLanguageSwitch/>
    <p className="eyebrow">{t("Archive Nova · Conta")}</p><h1>{t("Recuperar senha")}</h1>
    <p>{t("O cadastro não exige confirmação por e-mail. A recuperação usa um link enviado ao endereço da conta para verificar seu acesso à caixa de entrada.")}</p>
    {enabled?<form className="auth-form" onSubmit={submit}>
      <label>{t("E-mail")}<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <button className="primary-button" disabled={busy||cooldown>0} type="submit">{busy?t("Aguarde…"):t("Enviar link de recuperação")}</button>
    </form>:<p>{t("O serviço de recuperação está temporariamente indisponível.")}</p>}
    <p role="status" aria-live="polite">{message}</p>
    <Link href="/explore?auth=login" className="secondary-button">{t("Voltar para entrar")}</Link>
  </main>
}
