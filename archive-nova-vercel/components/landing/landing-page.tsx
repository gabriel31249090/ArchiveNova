'use client'

import { UI_ENGLISH, type UiMessage } from '@/lib/ui-dictionary'
import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import {useVisibleFandoms} from '@/hooks/use-visible-fandoms'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { compactNumber, fullNumber } from '@/lib/format'
import { NovaIcon, type NovaIconName } from '@/components/ui/nova-icon'
import { AstralIllustration } from './astral-illustration'
import { NovaMascotTeaser } from '@/components/mascot/nova-mascot-teaser'
import { NovaAdPreviewLanding, NovaPartnerNotice } from '@/components/ads/nova-ad-preview'
import type { PartnerNotice } from '@/lib/partner-notice'
import { RootCommunityLink } from '@/components/shared/root-community-link'
import { version as archiveVersion } from '@/package.json'
import { NovaWordmark } from '@/components/shared/nova-context-visitor'

type LandingStats = {
  works: number
  fandoms: number
  users: number
  words: number
}

const EMPTY_STATS: LandingStats = { works: 0, fandoms: 0, users: 0, words: 0 }

const PLATFORM_FEATURES: ReadonlyArray<readonly [string, UiMessage, string, NovaIconName]> = [
  ['Writer Cloud', 'Rascunhos sincronizados entre dispositivos, autosave e capítulos organizados.', '/write', 'cloud'],
  ['NovaShield', 'Triagem explicável de risco que prioriza revisão humana sem banimento automático.', '/trust', 'shield'],
  ['ArchiveNova Classics', 'Clássicos em domínio público com autoria, fonte e direitos preservados.', '/classics', 'book'],
  ['NovaCare', 'SAC interno para bugs, conta, moderação, privacidade e sugestões.', '/sac', 'help'],
  ['Feed transparente', 'Recomendações com o motivo de cada história aparecer para você.', '/feed', 'feed'],
  ['Posts da comunidade', 'Atualizações, imagens, enquetes e conversas entre leitores e escritores.', '/posts', 'posts'],
  ['Colaboração revisável', 'Contribuições inspiradas em pull requests: revisar, pedir mudanças e mesclar.', '/faq', 'branch'],
  ['Busca sem ranking secreto', 'Fandoms, tags, classificação, tamanho e filtros continuam sob seu controle.', '/explore', 'search'],
]

// Editorial chapter index: existing features reordered by visitor intent,
// not extra features or marketing claims. Keep each original route.
const FEATURE_CHAPTERS: ReadonlyArray<readonly [UiMessage, UiMessage, readonly number[]]> = [
  ['Descubra histórias', 'Encontre seu próximo universo, do clássico à comunidade.', [7,2,4]],
  ['Crie e colabore', 'Um espaço para transformar ideias em histórias.', [0,6,5]],
  ['Confiança e cuidado', 'Ferramentas para participar com clareza e suporte.', [1,3]],
]

export function LandingPage({notice=null,noticeArt=null}: {notice?:PartnerNotice|null;noticeArt?:{id:string;alt:string}|null} = {}) {
  const { t } = useUiLocale()
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  )
  const supabase = useMemo(() => (configured ? createClient() : null), [configured])
  const [stats, setStats] = useState<LandingStats>(EMPTY_STATS)
  const {fandoms,ready:dataReady}=useVisibleFandoms(supabase,10)
  const [statsAvailable, setStatsAvailable] = useState(false)

  useEffect(() => {
    if (!supabase) {
      return
    }

    const client = supabase
    let active = true

    async function loadLandingData() {
      const statsResponse = await client.rpc('platform_stats')

      if (!active) return

      if (statsResponse.error) reportClientIssue('landing-stats')

      const rawStats = statsResponse.error ? null : statsResponse.data as Record<string, unknown> | null
      setStatsAvailable(Boolean(rawStats))
      setStats(
        rawStats
          ? {
              works: Number(rawStats.works || 0),
              fandoms: Number(rawStats.fandoms || 0),
              users: Number(rawStats.users || 0),
              words: Number(rawStats.words || 0),
            }
          : EMPTY_STATS,
      )
    }

    void loadLandingData()

    return () => {
      active = false
    }
  }, [supabase])

  useEffect(() => {
    const root = document.documentElement
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-landing-reveal]'))
    root.classList.add('landing-motion-ready')

    if (!('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('is-visible'))
      return () => root.classList.remove('landing-motion-ready')
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        })
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )

    elements.forEach((element) => observer.observe(element))
    return () => {
      observer.disconnect()
      root.classList.remove('landing-motion-ready')
    }
  }, [])

  const statValue = (value: number) => (statsAvailable ? fullNumber(value) : '—')

  return (
    <main className="landing-page landing-v4">
      <header className="landing-nav-wrap">
        <nav className="landing-nav" aria-label={t("Navegação da página inicial")}>
          <Link className="landing-brand" href="/">
            <span className="landing-brand-mark" aria-hidden="true">✦</span>
            <span>
              <strong><NovaWordmark/></strong>
              <small>{t("histórias sem algoritmo")}</small>
            </span>
          </Link>

          <div className="landing-links" aria-label={t("Atalhos")}>
            <Link href="/explore">{t("Explorar")}</Link>
            <Link href="/feed">Feed</Link>
            <Link href="/posts">Posts</Link>
            <Link href="/classics">Classics</Link>
            <Link href="/faq">FAQ</Link>
          </div>

          <div className="landing-nav-actions"><UiLanguageSwitch/>
            <Link className="landing-login" href="/explore?auth=login&return=%2Fexplore">{t("Entrar")}</Link>
            <Link className="landing-button small" href="/write">{t("Escrever")}</Link>
          </div>
        </nav>
      </header>

      {notice && <NovaPartnerNotice notice={notice} art={noticeArt} />}

      <section className="landing-hero landing-v4-hero" id="arquivo">
        <div className="landing-hero-copy landing-v4-copy">
          <div className="landing-v4-badge-row">
            <div className="landing-kicker"><span /> Archive Nova v{archiveVersion}</div>
            <span className="landing-v4-live"><i />{' '}{t("trust + criação")}</span>
          </div>

          <h1>{t("Histórias merecem um lugar para")}{' '}<em>{t("continuar existindo.")}</em>
          </h1>
          <p>{t("Leia, escreva, publique, converse e colabore em um arquivo comunitário feito para pessoas. O Archive Nova reúne Writer Cloud, Classics, NovaCare, feed transparente e uma camada de Trust & Safety explicável — sem esconder decisões importantes atrás de uma caixa-preta.")}{' '}</p>

          <div className="landing-hero-actions">
            <Link className="landing-button" href="/explore">{t("Entrar no arquivo")}{' '}<span>→</span></Link>
            <Link className="landing-button secondary" href="/write">{t("Começar a escrever")}</Link>
            <Link className="landing-appearance-link" href="/settings/appearance">{t("Personalizar aparência ↗")}</Link>
          </div>

          <div className="landing-v4-community-actions">
            <RootCommunityLink className="landing-button secondary" />
          </div>

          <div className="landing-v4-trust">
            <span><b><NovaIcon name="shield" size={15} /></b>{' '}{t("NovaShield + revisão humana")}</span>
            <span><b><NovaIcon name="cloud" size={15} /></b>{' '}{t("rascunhos na nuvem")}</span>
            <span><b><NovaIcon name="book" size={15} /></b>{' '}{t("clássicos em domínio público")}</span>
          </div>
        </div>

        <AstralIllustration/>
      </section>

      <nav className="landing-quick-nav" aria-label={t("Conheça as áreas do Archive Nova")}>
        <a href="#recursos">{t("Recursos")}</a><a href="#escritores">{t("Para escritores")}</a><a href="#comunidade">{t("Comunidade")}</a><a href="#contato">{t("Contato e ajuda")}</a><Link href="/settings/appearance">{t("Personalização")}</Link>
      </nav>

      <NovaAdPreviewLanding />

      <section className="landing-v4-metrics" aria-label={t("Estatísticas atuais do Archive Nova")} data-landing-reveal>
        <div><strong>{statValue(stats.works)}</strong><span>{t("obras públicas")}</span></div>
        <div><strong>{statValue(stats.fandoms)}</strong><span>fandoms</span></div>
        <div><strong>{statValue(stats.users)}</strong><span>{t("contas")}</span></div>
        <div><strong>{statsAvailable ? compactNumber(stats.words) : '—'}</strong><span>{t("palavras arquivadas")}</span></div>
      </section>

      <section className="landing-fandom-strip" aria-label={t("Fandoms ativos")} data-landing-reveal>
        <div className="landing-strip-label">{t("NO ARQUIVO AGORA")}</div>
        <div className="landing-fandom-list">
          {!dataReady ? (
            <>
              <span className="landing-v4-chip-skeleton" />
              <span className="landing-v4-chip-skeleton" />
              <span className="landing-v4-chip-skeleton" />
            </>
          ) : fandoms.length ? fandoms.map((fandom) => (
            <Link key={fandom.id} href="/explore" title={fandom.work_count + ' obras'}>
              <span>✦</span>{fandom.name}<small>{fandom.work_count}</small>
            </Link>
          )) : <span className="landing-empty-inline">{t("Os fandoms publicados aparecerão aqui.")}</span>}
        </div>
      </section>

      <section className="landing-section landing-v4-section" id="recursos" data-landing-reveal>
        <div className="landing-section-heading">
          <span>{t("O ARCHIVE NOVA HOJE")}</span>
          <h2>{t("Mais que um lugar para publicar capítulos.")}</h2>
          <p>{t("A plataforma cresceu para acompanhar o processo inteiro: descobrir, escrever, revisar, colaborar, conversar com a comunidade e apoiar quem cria.")}{' '}</p>
        </div>

        <div className="landing-editorial-index">
          {FEATURE_CHAPTERS.map(([heading,summary,indexes],chapter)=>(
            <section className="landing-index-chapter" key={heading} aria-labelledby={'feature-chapter-'+chapter}>
              <header className="landing-index-header">
                <span className="landing-index-number" aria-hidden="true">{String(chapter+1).padStart(2,'0')}</span>
                <div><h3 id={'feature-chapter-'+chapter}>{t(heading)}</h3><p>{t(summary)}</p></div>
              </header>
              <div className="landing-index-links">
                {indexes.map(index=>{
                  const [title, description, href, icon]=PLATFORM_FEATURES[index]
                  return <Link className="landing-index-item" key={title} href={href}>
                    <span className="landing-index-icon" aria-hidden="true"><NovaIcon name={icon} size={20}/></span>
                    <span className="landing-index-copy"><strong>{title in UI_ENGLISH ? t(title as UiMessage) : title}</strong><small>{t(description)}</small></span>
                    <NovaIcon name="arrowRight" size={19} className="landing-index-arrow" aria-hidden="true"/>
                  </Link>
                })}
              </div>
            </section>
          ))}
        </div>
      </section>

      <section className="landing-v4-writer" id="escritores" data-landing-reveal>
        <div className="landing-v4-writer-copy">
          <p className="landing-kicker"><span />{' '}{t("Para escritores")}</p>
          <h2>{t("Do primeiro rascunho à publicação, sem trocar de ferramenta.")}</h2>
          <p>{t("O Writer Pro oferece formatação rica, modos de foco e leitura, capítulos, autosave, sincronização entre dispositivos e importação de documentos.")}{' '}</p>
          <div className="landing-v4-format-list">
            <span>DOCX</span><span>PDF</span><span>TXT</span><span>Markdown</span><span>HTML</span><span>RTF</span>
          </div>
          <Link className="landing-button" href="/write">{t("Abrir Writer")}{' '}<span>→</span></Link>
        </div>

        <div className="landing-v4-editor-demo" aria-hidden="true">
          <div className="landing-v4-editor-toolbar">
            <span>↶</span><span>↷</span><i />
            <b>Serif</b><b>18</b><i />
            <strong>B</strong><em>I</em><u>U</u><span>≡</span><span>☷</span>
          </div>
          <div className="landing-v4-editor-sheet">
            <small>{t("CAPÍTULO 07")}</small>
            <h3>{t("A cidade que lembrava nossos nomes")}</h3>
            <p>{t("O cursor piscava como se também estivesse esperando pela próxima frase.")}</p>
            <p>{t("Do lado de fora, a chuva desenhava pequenas linhas na janela.")}</p>
            <span className="landing-v4-caret" />
          </div>
          <div className="landing-v4-save-state"><i />{' '}{t("Salvo na nuvem")}</div>
        </div>
      </section>

      <section className="landing-v4-community" id="comunidade" data-landing-reveal>
        <div className="landing-v4-community-preview" aria-label={t("Demonstração ilustrativa dos recursos da comunidade")}>
          <div className="landing-v4-post-card">
            <header><span>AN</span><div><strong>Archive Nova</strong><small>{t("Exemplo de post · demonstração")}</small></div><b>•••</b></header>
            <p>{t("Uma história não precisa terminar quando o autor fecha o editor. Ela pode continuar em leitores, comentários, revisões e novas contribuições.")}</p>
            <div className="landing-v4-poll">
              <span><i style={{ width: '72%' }} />{t("Mais capítulos")}</span>
              <span><i style={{ width: '46%' }} />{t("Nova história")}</span>
            </div>
            <footer><span><NovaIcon name="heart" size={13} />{' '}{t("Exemplo")}</span><span><NovaIcon name="posts" size={13} />{' '}{t("Comentários")}</span><span><NovaIcon name="share" size={13} />{t("compartilhar")}</span></footer>
          </div>
          <div className="landing-v4-contribution-card">
            <span><NovaIcon name="branch" size={19} /></span>
            <div><small>{t("CONTRIBUIÇÃO")}</small><strong>{t("Correção de continuidade no capítulo 4")}</strong><p>{t("2 revisões · pronta para mesclar")}</p></div>
            <b><NovaIcon name="check" size={16} /></b>
          </div>
        </div>

        <div className="landing-v4-community-copy">
          <p className="landing-kicker"><span />{' '}{t("Comunidade")}</p>
          <h2>{t("Leitores também fazem parte do arquivo.")}</h2>
          <p>{t("Posts, enquetes, comentários, seguidores e contribuições deixam o Archive Nova vivo sem transformar popularidade em uma regra invisível de distribuição.")}{' '}</p>
          <div className="landing-v4-community-actions">
            <Link className="landing-button" href="/posts">{t("Ver posts")}</Link>
            <Link className="landing-button secondary" href="/feed">{t("Abrir feed")}</Link>
          </div>
        </div>
      </section>

      <NovaMascotTeaser/>
      <section className="landing-manifesto landing-v4-manifesto" data-landing-reveal>
        <div>
          <span className="manifesto-mark">✦</span>
          <p>{t("Publicidade é identificada. Recomendações explicam o motivo. A escolha continua sendo sua.")}</p>
        </div>
        <blockquote>{t("“Preservar histórias também significa preservar a autonomia de quem lê e de quem escreve.”")}</blockquote>
      </section>

      <section className="landing-cta landing-v4-cta" data-landing-reveal>
        <div>
          <span>ARCHIVE NOVA · V{archiveVersion}</span>
          <h2>{t("Leia uma história. Escreva outra. Ajude uma terceira a ficar ainda melhor.")}</h2>
        </div>
        <div className="landing-cta-actions">
          <Link className="landing-button light" href="/explore">{t("Entrar no Archive Nova")}{' '}<span>→</span></Link>
          <small>{statsAvailable ? fullNumber(stats.words) : '—'} palavras publicadas até agora.</small>
        </div>
      </section>

      <section className="landing-project-info" id="contato" aria-labelledby="landing-project-title">
        <div className="landing-project-intro">
          <span>{t("UM PROJETO INDEPENDENTE")}</span>
          <h2 id="landing-project-title">{t("Onde histórias continuam.")}</h2>
          <p>{t("O Archive Nova é um espaço literário para histórias originais, fanfics, clássicos e comunidades de criação. Ler e escrever são o coração do projeto.")}</p>
          <div className="landing-project-actions"><Link href="/sac">{t("Abrir NovaCare →")}</Link><Link href="/support">{t("Conhecer formas de apoio →")}</Link></div>
        </div>
        <div className="landing-project-cards">
          <article><NovaIcon name="help" size={23}/><h3>{t("Ajuda e contato")}</h3><p>{t("Dúvidas, problemas técnicos, relatos de segurança e sugestões.")}</p><Link href="/faq">{t("Perguntas frequentes →")}</Link><Link href="/sac">{t("Central de atendimento →")}</Link></article>
          <article><NovaIcon name="shield" size={23}/><h3>{t("Privacidade e confiança")}</h3><p>{t("Informações sobre moderação, segurança e denúncias.")}</p><Link href="/trust">Trust & Safety →</Link><a className="landing-contact-email" href="mailto:gabriel31249090@gmail.com">gabriel31249090@gmail.com</a><small>{t("Canal de privacidade e denúncias")}</small></article>
          <article><NovaIcon name="heart" size={23}/><h3>{t("Manter o arquivo vivo")}</h3><p>{t("Apoio voluntário e informações sobre publicidade identificada.")}</p><Link href="/support">{t("Apoiar o projeto →")}</Link><Link href="/advertise">{t("Publicidade e parcerias →")}</Link></article>
        </div>
      </section>
      <footer className="landing-footer landing-v4-footer landing-directory">
        <div className="landing-directory-brand"><Link className="landing-brand compact" href="/"><span className="landing-brand-mark" aria-hidden="true">✦</span><strong>Archive Nova</strong></Link><p>Where stories live on.</p></div>
        <nav aria-label={t("Diretório do Archive Nova")}>
          <div><h3>{t("Descobrir")}</h3><Link href="/explore">{t("Explorar obras")}</Link><Link href="/feed">Feed</Link><Link href="/classics">{t("Clássicos")}</Link><Link href="/library">{t("Minha biblioteca")}</Link></div>
          <div><h3>{t("Criar")}</h3><Link href="/write">Writer Cloud</Link><Link href="/cover-studio">Cover Studio</Link><Link href="/dashboard">Creator Studio</Link><Link href="/publish">{t("Publicar")}</Link><Link href="/collaboration">{t("Colaboração")}</Link></div>
          <div><h3>{t("Comunidade")}</h3><Link href="/posts">Posts</Link><RootCommunityLink compact /><Link href="/settings/profile">{t("Meu perfil")}</Link><Link href="/settings/appearance">{t("Aparência")}</Link><Link href="/settings/privacy">{t("Privacidade da conta")}</Link></div>
          <div><h3>Archive Nova</h3><Link href="/faq">FAQ</Link><Link href="/trust">Trust & Safety</Link><Link href="/sac">NovaCare</Link><Link href="/support">{t("Apoiar")}</Link><Link href="/advertise">{t("Publicidade")}</Link></div>
        </nav>
        <div className="landing-directory-bottom"><span>{t("Archive Nova · Projeto independente")}</span><a href="#arquivo">{t("Voltar ao início ↑")}</a></div>
      </footer>
    </main>
  )
}
