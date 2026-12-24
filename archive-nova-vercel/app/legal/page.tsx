import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import './legal.css'
import { LegalAcceptance } from './acceptance'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Nova Legal · Minuta',
  robots: { index: false, follow: false },
}

const sections = [
  { id: 'termos', title: 'Termos de uso', description: 'Como participar do Archive Nova e quais são suas responsabilidades.', paragraphs: [
    'O Archive Nova é um espaço para ler, escrever, publicar e colaborar. A criação de uma conta é gratuita nesta etapa e não exige aprovação humana. A fila de cadastro, quando ativada, serve apenas para organizar pedidos simultâneos; ela não limita a leitura nem reserva vagas de navegação.',
    'Você deve escolher uma senha segura, usar uma conta que pertença a você e manter suas credenciais em sigilo. Na proposta de cadastro sem confirmação de e-mail, o endereço informado não comprova que você controla a caixa postal. Não informe o endereço de outra pessoa. A recuperação de conta e a verificação opcional precisam de tratamento próprio.',
    'Você mantém os direitos que possui sobre seus textos. Ao publicar, autoriza apenas os usos necessários para armazenar, apresentar e disponibilizar a obra conforme a visibilidade escolhida. Não há transferência da titularidade. A plataforma não concede direitos sobre personagens, universos ou imagens que pertençam a terceiros.',
    'Não use o site para assédio, perseguição, exposição de dados privados, fraude, ameaças, exploração sexual de menores, incitação à violência, spam ou distribuição de conteúdo ilegal. Respeite os avisos de classificação e as preferências de privacidade dos outros usuários.',
    'A equipe pode avaliar denúncias, preservar evidências quando necessário, restringir o conteúdo e tomar medidas proporcionais conforme as regras e a lei. O NovaShield é uma ferramenta auxiliar de triagem; o NovaCare oferece um canal de contestação. Não há promessa de monitoramento perfeito nem de disponibilidade ininterrupta.',
    'Ao excluir uma publicação, cópias técnicas e registros obrigatórios podem demandar tratamento separado. O alcance da exclusão e os prazos devem ser definidos antes de ativar esta política.'
  ] },
  { id: 'privacidade', title: 'Política de privacidade', description: 'Quais dados podem ser tratados, por quê e quais são seus direitos.', paragraphs: [
    'O cadastro utiliza endereço de e-mail, senha administrada pelo serviço de autenticação e nome de usuário; nome de exibição e outras informações de perfil podem ser fornecidos voluntariamente. Não publique dados de identificação que você não queira tornar públicos.',
    'A aplicação armazena textos, rascunhos, capítulos, interações sociais, preferências de leitura, históricos, denúncias e chamados de suporte conforme as funcionalidades utilizadas. O conteúdo público pode ser lido por outros visitantes; conteúdo privado deve permanecer limitado aos titulares e colaboradores autorizados, sujeito às medidas legais e de segurança aplicáveis.',
    'A infraestrutura utiliza Supabase para autenticação e armazenamento e Vercel para hospedar o serviço. Podem existir registros técnicos de requisições e segurança, métricas pseudonimizadas de leitura e dados necessários ao suporte. A fila proposta usa identificadores aleatórios e limites de rede pseudonimizados; não guarda senhas.',
    'Os propósitos incluem manter a conta e a plataforma, cumprir solicitações do usuário, proteger o serviço, administrar conteúdo e atender obrigações legais. O fundamento jurídico de cada finalidade, os destinatários, os prazos de retenção e as transferências internacionais deverão ser confirmados e publicados antes da vigência deste documento. O aceite dos termos não é autorização genérica para qualquer tratamento de dados.',
    'A legislação brasileira prevê direitos como confirmação de tratamento, acesso, correção, informações sobre compartilhamento, portabilidade quando aplicável, eliminação ou bloqueio em casos cabíveis e revisão de decisões automatizadas nos termos legais. Para exercer esses direitos, será necessário um canal público que funcione sem login. Esse canal e o responsável pelo tratamento ainda precisam ser confirmados.'
  ] },
  { id: 'conteudo', title: 'Publicações e direitos autorais', description: 'Liberdade criativa com respeito à autoria e à comunidade.', paragraphs: [
    'Publique somente materiais próprios, autorizados, em domínio público ou utilizados dentro das permissões legais aplicáveis. A classificação como fanfiction não elimina os direitos de terceiros. Indique autoria e fontes quando necessário; não copie obras, imagens ou traduções de terceiros sem base adequada.',
    'Use a classificação de conteúdo e avisos de temas sensíveis de forma honesta. A classificação por si só não substitui as restrições de acesso exigidas pela legislação ou as regras da plataforma.',
    'Denúncias devem identificar a obra ou publicação, o motivo e informações suficientes para revisão. Não envie dados pessoais de terceiros que sejam desnecessários. O NovaCare e as ferramentas de denúncia existentes podem ajudar, mas é necessário confirmar também um canal acessível a visitantes sem conta.'
  ] },
  { id: 'menores', title: 'Proteção de crianças e adolescentes', description: 'Segurança e privacidade desde o desenho da experiência.', paragraphs: [
    'O melhor interesse de crianças e adolescentes deve prevalecer. A plataforma deve oferecer informações adequadas à idade, limitar a exposição a conteúdo impróprio e facilitar a solicitação de ajuda por seus responsáveis.',
    'Conteúdo adulto, exploração sexual de menores e interações abusivas precisam de proteção específica; um simples filtro ou autodeclaração não comprova que o acesso está adequado. Antes do lançamento desta política, é necessário definir as faixas de idade, os mecanismos proporcionais de acesso e supervisão, e a aplicação das restrições nos pontos de leitura, busca, divulgação e publicação.',
    'Não colete documentos de menores, dados sensíveis ou informações de responsáveis sem uma finalidade definida e um processo seguro. Não direcione publicidade por perfil comportamental de menores. Qualquer política para menores precisa ser validada contra as regras brasileiras aplicáveis ao serviço.'
  ] },
  { id: 'cookies', title: 'Cookies e armazenamento local', description: 'Sessões, preferências e dados de funcionamento.', paragraphs: [
    'O site usa cookies de autenticação para manter a sessão, preferências locais para tema e leitura e armazenamento local para recuperação de rascunhos. Use dispositivos compartilhados com cuidado e encerre a sessão quando terminar.',
    'Na fila proposta, cookies assinados identificam temporariamente a posição e a reserva de cadastro. A identidade de visitante expira em 24 horas; a reserva de admissão em até cinco minutos. O identificador não é sua senha. As reservas usadas ou expiradas têm tratamento separado no banco para impedir reutilização.',
    'O cache de páginas deve evitar guardar conteúdo privado. Anúncios são identificados como patrocinados; a eventual utilização de cookies de publicidade, análise externa ou tecnologias de proteção contra bots dependerá da configuração efetivamente adotada e de aviso adequado antes do uso.'
  ] },
] as const

export default function LegalDraftPage() {
  // No publication by accident: this is a local/staging preview, not the approved legal document.
  if (process.env.NOVA_LEGAL_DRAFT_PREVIEW !== 'true') notFound()
  const contact = process.env.NOVA_LEGAL_CONTACT_EMAIL?.trim() || ''
  const contactEmail = /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(contact) ? contact : null
  return <>
    <NovaHeader title="Nova Legal" />
    <main className="trust-page nova-legal-page">
      <section className="trust-hero nova-aurora-surface">
        <div>
          <p className="eyebrow">Archive Nova · Nova Legal</p>
          <h1>Seu espaço criativo.<br /><em>Seus direitos.</em></h1>
          <p>Conheça as regras de convivência, o uso de dados e as medidas de proteção da comunidade.</p>
          <p className="nova-legal-draft" role="status">Minuta para revisão · ainda não vigente. Identidade do responsável, retenção, regras de menores e validação jurídica pendentes. O endereço público será exibido quando configurado.</p>
        </div>
        <div className="trust-orbit" aria-hidden="true"><span className="trust-core"><NovaIcon name="shield" size={38} /></span><i className="ring r1" /><i className="ring r2" /></div>
      </section>
      <nav className="nova-legal-nav" aria-label="Seções dos documentos legais">
        {sections.map(section => <a key={section.id} href={'#'+section.id}>{section.title}</a>)}
      </nav>
      {sections.map(section => <section key={section.id} id={section.id} className="trust-section nova-legal-card">
        <div className="trust-section-heading"><p className="eyebrow">Nova Legal</p><h2>{section.title}</h2><p>{section.description}</p></div>
        {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </section>)}
      <LegalAcceptance approvedVersion={null} />
      <section className="trust-section nova-legal-card">
        <h2>Ajuda e referências</h2>
        <p>Se você já possui conta, pode consultar os canais de suporte e moderação existentes. Para denúncias e solicitações de privacidade, inclusive de visitantes sem conta, utilize o canal público indicado abaixo.</p>
        {contactEmail ? <p><strong>E-mail de denúncias e privacidade: </strong><a href={'mailto:'+contactEmail}>{contactEmail}</a>. Evite enviar senhas, documentos de identidade ou dados sensíveis sem orientação.</p> : <p>Canal público ainda não configurado neste ambiente de prévia.</p>}
        <div className="trust-hero-actions"><Link className="primary-button" href="/sac">NovaCare</Link><Link className="secondary-button" href="/trust">Trust &amp; Safety</Link></div>
        <ul>
          <li><a href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm">Lei Geral de Proteção de Dados</a></li>
          <li><a href="https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm">Proteção de crianças e adolescentes em ambientes digitais</a></li>
          <li><a href="https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12880.htm">Regulamentação da proteção digital de menores</a></li>
        </ul>
      </section>
    </main>
  </>
}
