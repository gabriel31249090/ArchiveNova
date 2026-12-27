'use client'

import { UiLanguageSwitch, useUiLocale } from '@/components/shared/ui-locale'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'

const enabled = process.env.NEXT_PUBLIC_NOVA_RECOVERY_ENABLED === 'true'

export default function UpdatePasswordPage() {
  const {t}=useUiLocale()
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [changed,setChanged]=useState(false)
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!enabled||busy||changed) return
    const form=e.currentTarget
    const data=new FormData(form)
    const password=String(data.get('password')||'')
    if(password!==data.get('confirm')){setMessage('As senhas não são iguais.');return}
    if(password.length<10||password.length>120){setMessage('Escolha uma senha entre 10 e 120 caracteres.');return}
    setBusy(true);setMessage('')
    try{
      const response=await fetch('/api/nova-recovery/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password}),credentials:'same-origin',cache:'no-store'})
      const result=await response.json()
      if(result.state==='changed'){
        setChanged(true);form.reset()
        setMessage(result.signedOut?'Senha alterada. Entre novamente com a nova senha.':'Senha alterada. Saia das suas sessões e entre novamente; a revogação não foi confirmada.')
      }else setMessage(result.state==='expired'?'Seu link expirou ou não pertence a esta sessão. Solicite outro.':'Não foi possível alterar a senha. Confira a senha e tente de novo.')
    }catch{setMessage('Não foi possível confirmar a alteração. Antes de repetir, tente entrar com a nova senha.')}
    finally{setBusy(false)}
  }
  return <main style={{maxWidth:530,margin:'80px auto',padding:24}}><UiLanguageSwitch/>
    <p className="eyebrow">{t("Archive Nova · Conta")}</p><h1>{t("Escolher nova senha")}</h1>
    {enabled&&!changed?<form className="auth-form" onSubmit={submit}>
      <label>{t("Nova senha")}<input name="password" type="password" required minLength={10} maxLength={120} autoComplete="new-password" /></label>
      <label>{t("Repita a senha")}<input name="confirm" type="password" required minLength={10} maxLength={120} autoComplete="new-password" /></label>
      <button className="primary-button" type="submit" disabled={busy}>{busy?t('Aguarde…'):t('Alterar senha')}</button>
    </form>:!enabled?<p>{t("O serviço de recuperação está temporariamente indisponível.")}</p>:null}
    <p role="status" aria-live="polite">{message}</p>
    <Link href="/auth/recover" className="secondary-button">{t("Solicitar outro link")}</Link>{' '}
    <Link href="/explore?auth=login" className="secondary-button">{t("Entrar")}</Link>
  </main>
}
