'use client'

import Link from 'next/link'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useUiLocale } from '@/components/shared/ui-locale'

type Copy = readonly [string, string]
const categories = [
  [['Child safety','Segurança infantil'],['Prioritizes potential exploitation or harm involving minors.','Prioriza possíveis sinais de exploração ou risco envolvendo menores.'],'shield'],
  [['Violent extremism','Extremismo violento'],['Distinguishes promotion or recruitment from narrative references.','Distingue promoção ou recrutamento de referências narrativas.'],'flag'],
  [['Hate and dehumanization','Ódio e desumanização'],['Flags potential incitement or dehumanization of protected groups.','Sinaliza possíveis incentivos à violência ou desumanização de grupos protegidos.'],'warning'],
  [['Self-harm','Autoagressão'],['Distinguishes discussion of difficult themes from encouragement or instructions.','Distingue a discussão de temas difíceis de incentivo ou instruções.'],'heart'],
  [['Personal information','Dados pessoais'],['Helps identify possible exposure of personal information for review.','Ajuda a identificar possíveis exposições de dados pessoais para revisão.'],'eye'],
  [['Content ratings','Classificação etária'],['Compares signals of sensitive content with the selected rating.','Compara sinais de conteúdo sensível com a classificação escolhida.'],'book'],
] as const
const principles = [
  [['A signal is not a verdict','Um sinal não é uma sentença'],['Automated triage prioritizes review. People make moderation decisions.','A triagem automática prioriza a revisão. Pessoas tomam decisões de moderação.']],
  [['Explainable review','Revisão explicável'],['Reviewers can see which categories were flagged and assess their context.','Moderadores podem ver as categorias sinalizadas e avaliar seu contexto.']],
  [['Context matters','Contexto importa'],['Historical, critical or horror fiction may discuss difficult themes without violating rules.','Ficção histórica, crítica ou de terror pode discutir temas difíceis sem violar regras.']],
  [['Mistakes can happen','Erros podem acontecer'],['The team can correct false positives and close internal alerts.','A equipe pode corrigir falsos positivos e encerrar alertas internos.']],
] as const
const flow = [
  [['Publication','Publicação'],['Works enter the archive without a heavy scan blocking the publish action.','A obra entra no arquivo sem esperar um scan pesado no clique de publicar.']],
  [['Background triage','Triagem em segundo plano'],['NovaShield processes small batches to reduce impact on the site.','NovaShield processa pequenos lotes para reduzir o impacto no site.']],
  [['Prioritization','Priorização'],['Signals help the team decide which cases to review first.','Os sinais ajudam a equipe a decidir quais casos revisar primeiro.']],
  [['Human review','Revisão humana'],['Moderators review the context and record their decisions.','Moderadores analisam o contexto e registram suas decisões.']],
] as const

export function TrustGuide(){
 const {locale}=useUiLocale(); const en=locale==='en'
 const t=(copy:Copy)=>copy[en?0:1]
 const tr=(english:string,portuguese:string)=>t([english,portuguese])
 return <main className="trust-page nova-trust-guide" lang={locale}>
  <header className="trust-hero nova-aurora-surface">
   <div><p className="eyebrow">NovaShield · Trust &amp; Safety</p>
    <h1>{tr('A safer archive.','Um arquivo mais seguro.')}<br/><em>{tr('Human decisions.','Decisões humanas.')}</em></h1>
    <p>{tr('NovaShield uses explainable rules to prioritize risks. Flags help the team review content; they are not automatic bans or takedowns.','NovaShield usa regras explicáveis para priorizar riscos. Os sinais ajudam a equipe a revisar conteúdo; não são banimentos ou remoções automáticas.')}</p>
    <div className="trust-hero-actions"><a className="primary-button large" href="#reporting">{tr('Report a concern','Fazer uma denúncia')}</a><a className="secondary-button large" href="#appeals">{tr('Request a review','Pedir revisão')}</a></div>
   </div>
   <div className="trust-orbit" aria-hidden="true"><i className="ring r1"/><i className="ring r2"/><span className="trust-core"><NovaIcon name="shield" size={48}/></span><b className="node n1">{tr('care','cuidado')}</b><b className="node n2">{tr('context','contexto')}</b><b className="node n3">{tr('review','revisão')}</b></div>
  </header>
  <nav className="nova-trust-nav" aria-label={tr('Safety topics','Tópicos de segurança')}>
   <a href="#reporting">{tr('Reporting','Denúncias')}</a><a href="#appeals">{tr('Appeals','Recursos')}</a><a href="#principles">{tr('Our approach','Nossa abordagem')}</a><a href="#risk-categories">{tr('Safety categories','Categorias')}</a><a href="#review-process">{tr('Review process','Fluxo de revisão')}</a>
  </nav>
  <section className="nova-trust-actions" aria-label={tr('Get help','Obter ajuda')}>
   <article id="reporting" className="nova-trust-card">
    <span className="nova-trust-mark"><NovaIcon name="flag" size={24}/></span>
    <p className="eyebrow">{tr('01 · Content safety','01 · Segurança de conteúdo')}</p><h2>{tr('Report a concern','Fazer uma denúncia')}</h2>
    <p>{tr('Use the report option on a work or comment when available. For other concerns, sign in to NovaCare, open a ticket, and select Moderation or the relevant category.','Use a opção de denúncia em uma obra ou comentário quando disponível. Para outros problemas, entre no NovaCare, abra um chamado e selecione Moderação ou a categoria adequada.')}</p>
    <ul><li>{tr('Identify the work, page or comment.','Identifique a obra, página ou comentário.')}</li><li>{tr('Explain the concern briefly, without copying harmful material.','Explique o problema brevemente, sem copiar material prejudicial.')}</li><li>{tr('Do not share passwords, sensitive files or unnecessary personal data.','Não compartilhe senhas, arquivos sensíveis ou dados pessoais desnecessários.')}</li></ul>
    <div className="nova-trust-card-footer"><Link className="primary-button" href="/sac">{tr('Open NovaCare','Abrir NovaCare')}</Link><Link className="secondary-button" href="/faq">FAQ</Link></div>
   </article>
   <article id="appeals" className="nova-trust-card">
    <span className="nova-trust-mark"><NovaIcon name="book" size={24}/></span>
    <p className="eyebrow">{tr('02 · Human review','02 · Revisão humana')}</p><h2>{tr('Request a review','Pedir revisão')}</h2>
    <p>{tr('If you disagree with a moderation decision, use NovaCare to open a Moderation ticket. You can follow replies in the existing ticket history.','Se discordar de uma decisão de moderação, abra um chamado de Moderação pelo NovaCare. Você pode acompanhar as respostas no histórico do chamado.')}</p>
    <ul><li>{tr('Include the decision or case reference, if available.','Inclua a decisão ou referência do caso, se houver.')}</li><li>{tr('Explain what you believe should be reconsidered.','Explique o que acredita que deveria ser reconsiderado.')}</li><li>{tr('Keep related messages in the same ticket. Review does not guarantee a reversal.','Mantenha as mensagens relacionadas no mesmo chamado. A revisão não garante reversão.')}</li></ul>
    <div className="nova-trust-card-footer"><Link className="primary-button" href="/sac">{tr('Go to support','Ir para o suporte')}</Link></div>
   </article>
  </section>
  <section id="principles" className="trust-section"><div className="trust-section-heading"><p className="eyebrow">NovaShield</p><h2>{tr('Our approach','Nossa abordagem')}</h2></div><div className="trust-principles">{principles.map(([title,description],i)=><article key={title[0]}><span>{String(i+1).padStart(2,'0')}</span><h3>{t(title)}</h3><p>{t(description)}</p></article>)}</div></section>
  <section id="risk-categories" className="trust-section"><div className="trust-section-heading"><p className="eyebrow">{tr('What gets prioritized','O que é priorizado')}</p><h2>{tr('Safety categories','Categorias de segurança')}</h2><p>{tr('The categories guide review, not automatic decisions.','As categorias orientam a revisão, não decisões automáticas.')}</p></div><div className="trust-category-grid">{categories.map(([title,description,icon])=><article key={title[0]}><span><NovaIcon name={icon} size={22}/></span><h3>{t(title)}</h3><p>{t(description)}</p></article>)}</div></section>
  <section id="review-process" className="trust-flow"><div className="trust-section-heading"><p className="eyebrow">{tr('Moderation workflow','Fluxo de moderação')}</p><h2>{tr('From publication to review','Da publicação à revisão')}</h2></div><ol>{flow.map(([title,description],i)=><li key={title[0]}><b aria-hidden="true">{i+1}</b><div><strong>{t(title)}</strong><p>{t(description)}</p></div></li>)}</ol></section>
  <section className="nova-trust-card nova-trust-privacy"><span className="nova-trust-mark"><NovaIcon name="eye" size={24}/></span><div><h2>{tr('Privacy or account concerns?','Privacidade ou problemas com sua conta?')}</h2><p>{tr('NovaCare offers account and privacy categories. Signed-in members can also find privacy request controls in their settings.','NovaCare oferece categorias de conta e privacidade. Membros autenticados também encontram controles de solicitação de privacidade nas configurações.')}</p></div><Link className="secondary-button" href="/settings/privacy">{tr('Privacy settings','Configurações de privacidade')}</Link></section>
 </main>
}
