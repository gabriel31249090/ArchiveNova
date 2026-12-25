import { UiLanguageSwitch, UiText } from '@/components/shared/ui-locale'
export default function AuthErrorPage() {
  return (
    <main style={{ maxWidth: 720, margin: '80px auto', padding: 24 }}>
      <UiLanguageSwitch/>
      <p className="eyebrow">Archive Nova</p>
      <h1><UiText message="Não foi possível confirmar sua conta."/></h1>
      <p><UiText message="O link pode ter expirado ou já ter sido utilizado. Volte para a página inicial e tente entrar novamente."/></p>
      <a className="primary-button" href="/"><UiText message="Voltar ao Archive Nova"/></a>
    </main>
  )
}
