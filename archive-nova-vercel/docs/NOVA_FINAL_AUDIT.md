# Archive Nova — auditoria final e evidências de lançamento

Solicitação de Gabriel: testar todas as abas, procurar bugs funcionais e visuais, capturar prints de todas as telas possíveis e incluir banners. Esta etapa complementa a checklist de 155, sem alterar sua contagem histórica.

Inventário inicial: 57 arquivos de página e 14 seções do Admin Center. O inventário será recalculado na versão candidata final.

## Ordem e critério de liberação

1. Concluir correções isoladas e preparar as migrações/rollback.
2. Criar fixtures fictícias autorizadas no QA gratuito, verificar autenticação real e perfil/roles; ligar flags somente no ambiente aprovado.
3. Testar jornadas ponta a ponta, incluindo falhas e retomadas, sem gravar dados reais.
4. Definir com Gabriel a finalidade, local e arte dos banners; integrar e testar contraste, dimensões responsivas, acessibilidade, carregamento, links, direitos de uso e ausência de bloqueio da navegação.
5. Executar regressão funcional + visual de todas as páginas e abas após a inclusão dos banners.
6. Corrigir e retestar cada falha; anexar screenshots e matriz de status; só considerar lançamento após aprovação e capacidade validada.

## Matriz de cobertura obrigatória

| Área | Jornadas mínimas |
|---|---|
| Visitante | Landing, pesquisa e filtros, fandoms/tags/personagens/relacionamentos, clássicos, páginas públicas, offline, FAQ, confiança, termos, suporte, publicidade, login/cadastro/recuperação, fila apenas no cadastro. |
| Leitor autenticado | Perfil, biblioteca, histórico, seguir/bloquear, kudos, comentários, notificações, preferências, feed, postagem, denúncia, exclusão/recuperação da conta, sessão em dois dispositivos. |
| Autor | Criar, editar, importar documentos, autosave, conflito offline/online, capítulos, publicar/agendar, versões/exportar, analytics, comentários, contribuição, convite e revisão beta, coleções/estantes/séries. |
| Moderador e admin | Permissões negativas, moderação e SAC, conteúdo, usuários, taxonomia, publicidade, FAQ, suporte, auditoria, analytics, saúde, fila e configurações; testes apenas com usuários fictícios. |
| Transversal | Tema claro/escuro, teclado/foco, leitura de textos, multimídia, responsividade, erro/empty/loading, performance, segurança, cache, isolamento de dados. |

## Rotas inventariadas

Cada rota dinâmica requer fixtures válidas, ausentes e, quando aplicável, privadas. Captura da tela de acesso negado não equivale à validação da função autenticada.

| Rota | Estado de auditoria final |
|---|---|
| `/` | Pendente |
| `/admin/[[...section]]` | Pendente |
| `/advertise` | Pendente |
| `/auth/error` | Pendente |
| `/auth/recover` | Pendente |
| `/auth/update-password` | Pendente |
| `/beta/[token]` | Pendente |
| `/characters/[slug]` | Pendente |
| `/classics` | Pendente |
| `/classics/[slug]` | Pendente |
| `/collaboration` | Pendente |
| `/collections/[id]` | Pendente |
| `/dashboard` | Pendente |
| `/dashboard/analytics` | Pendente |
| `/dashboard/comments` | Pendente |
| `/dashboard/library` | Pendente |
| `/dashboard/library/collections/[id]` | Pendente |
| `/dashboard/library/series/[id]` | Pendente |
| `/dashboard/library/shelves/[id]` | Pendente |
| `/dashboard/works` | Pendente |
| `/explore` | Pendente |
| `/fandoms/[slug]` | Pendente |
| `/faq` | Pendente |
| `/feed` | Pendente |
| `/home` | Pendente |
| `/legal` | Pendente |
| `/library` | Pendente |
| `/moderation` | Pendente |
| `/notifications` | Pendente |
| `/offline` | Pendente |
| `/posts` | Pendente |
| `/publish` | Pendente |
| `/publish/[draftId]` | Pendente |
| `/queue` | Pendente |
| `/relationships/[slug]` | Pendente |
| `/sac` | Pendente |
| `/sac/staff` | Pendente |
| `/series/[id]` | Pendente |
| `/settings/notifications` | Pendente |
| `/settings/privacy` | Pendente |
| `/settings/profile` | Pendente |
| `/settings/support` | Pendente |
| `/shelves/[id]` | Pendente |
| `/support` | Pendente |
| `/support/[username]` | Pendente |
| `/tags/[slug]` | Pendente |
| `/trust` | Pendente |
| `/users/[username]` | Pendente |
| `/works/[id]` | Pendente |
| `/works/[id]/contribute` | Pendente |
| `/works/[id]/export` | Pendente |
| `/works/[id]/manage` | Pendente |
| `/works/[id]/schedule` | Pendente |
| `/works/[id]/versions` | Pendente |
| `/write` | Pendente |
| `/write/[draftId]` | Pendente |
| `/write/[draftId]/collaborate` | Pendente |

### Subabas administrativas

| Aba | Estado de auditoria final |
|---|---|
| `/admin/overview` | Pendente |
| `/admin/users` | Pendente |
| `/admin/moderation` | Pendente |
| `/admin/content` | Pendente |
| `/admin/taxonomy` | Pendente |
| `/admin/analytics` | Pendente |
| `/admin/ads` | Pendente |
| `/admin/faq` | Pendente |
| `/admin/support` | Pendente |
| `/admin/sac` | Pendente |
| `/admin/audit` | Pendente |
| `/admin/health` | Pendente |
| `/admin/queue` | Pendente |
| `/admin/settings` | Pendente |

## Prioridade extra: celular

- Começar por telas de 320, 360, 390 e 430 px; checar menu, login/cadastro, teclado virtual, área de toque, navegação inferior, filtros, leitor, editor, scroll e modais.
- Garantir que o conteúdo e os botões principais caibam sem rolagem horizontal acidental; manter rolagem intencional de carrosséis e tabelas acessíveis.
- Revisar as abas autenticadas com textos longos e dados fictícios, estados de erro e carregamento, e verificar em aparelhos reais antes de declarar iOS/Android validados.

## Capturas e evidências

- Cobrir desktop 1366×900, tablet 768×1024, celular 390×844 e largura mínima 320 px; claro e escuro. Não confundir emulação com aparelho físico.
- Incluir screenshots diferentes para cada rota e seus estados significativos; verificar recortes, sobreposições, overflow, legibilidade, contraste, links quebrados, foco e mensagens de erro.
- Identificar commit, data, ambiente, navegador, viewport, papel do usuário e estado; usar nomes e conteúdo fictícios. Não incluir e-mails reais, tokens ou dados privados.
- Registrar resultado como PASSOU, FALHOU, BLOQUEADO ou NÃO EXECUTADO, com passos de reprodução e captura quando aplicável.
- Rodar no final o inventário local com `scripts/nova-queue-qa/route-audit.cjs` (somente baseline anônimo com mocks); complementar com testes autenticados, dados reais do fluxo em QA fictício, e verificação manual.
- Resultado final exige nenhuma falha de alta prioridade aberta, compilação e TypeScript corretos, validação de permissões, regressão de recursos existentes, testes de carga seguros, rollback e aprovação de publicação. Não prometer ausência absoluta de bugs.

## Pré-auditoria local de 24/12/2026

- Inventário automatizado: 57 arquivos de página, 14 subabas administrativas,
  71 URLs expandidas. 142 screenshots iniciais (390 claro, 1366 escuro).
- Corrigida a largura da busca no shell legado que abre o login: a tela
  de 390 px apresentava 412 px de largura após redirecionamentos.
- Preferências de notificação e organização da biblioteca não exibem formulários
  inoperantes para visitantes. Gerenciamento de grupo exige usuário e titularidade.
- Respostas inesperadas/ausentes de grupo, perfil, obra, colaboração e clássicos
  passam a exibir estados de erro compreensíveis em vez de falhar ou carregar sem fim.
- Repetição das 71 URLs: 142 screenshots, sem overflow horizontal de documento,
  erro JavaScript não tratado, resposta HTTP 5xx ou tela totalmente vazia nos
  estados locais observados. Rotas com fixture inexistente exibem acesso negado,
  ausência de conteúdo ou estado de erro esperado, não a função completa.
- Foco celular: 64 screenshots em oito rotas/variantes, 320/360/390/430 px,
  temas claro e escuro; nenhum dos critérios automáticos acima falhou.
- 39 assertions com sessão simulada (visitante, dono e outro usuário; 320/390/1366),
  incluindo salvar preferências, biblioteca e acesso ao gerenciamento. Build
  e TypeScript passaram.
- Esta é **pré-auditoria com mock**, não aprovação de lançamento. A interface
  autenticada completa, dispositivos reais, conteúdo válido, banners finais,
  backend hospedado, Firefox e verificação manual de acessibilidade permanecem.

## Regressão pública local, 24/12 21h49 MT
- Rastreamento de 11 superfícies públicas (landing, explorar, posts, feed, clássicos, confiança, FAQ, offline, anúncios, biblioteca e painel em modo visitante), claro/escuro, 320/768/1366 px, usando WebKit headless em TLS local e backend sintético. 330 verificações, nenhuma falha detectada no escopo. Não representa Safari físico, autenticação real nem auditoria final completa. Repetição em Firefox bloqueada antes de navegar: compositor SWGL da nuvem não conseguiu mapear framebuffer, mesmo depois de corrigir cache de fontes. Não contar Firefox como aprovado. Chrome/Edge/Safari e aparelhos físicos continuam sujeitos à matriz final.

## Pré-auditoria pública local — 25/12/2026 00h45 MT
- Commit compilado: `6ea04659b58ee31567294d7e35f8cb2ea9dc6cdf`. 62 arquivos de página, 78 rotas/estados expandidos, 312 screenshots em 390/1366 px, claro e escuro. Tema real confirmado em 312/312.
- 304 HTTP 200; 8 HTTP 404 esperados nas combinações de `/legal` e `/settings/privacy` com seus flags desativados. Não houve HTTP 5xx, erro JavaScript, tela vazia ou overflow horizontal de documento.
- axe-core 4.14.1, regras automatizadas WCAG A/AA: 0 violações; 2.502 observações incompletas para revisão manual. O resultado não implica conformidade WCAG, nem valida estados autenticados de rotas com gate ou registros ausentes.
- Amostras visuais conferidas de landing, explorar, início, biblioteca, feed, aparência, Cover Studio, FAQ, SAC, Writer, mascote e cadastro. Capturas de todos os 312 estados foram disponibilizadas ao proprietário. Inventário sintético em `NOVA_PREAUDIT_20261225_PUBLIC.csv`.
- Repetição em larguras menores e tablet com prévia legal e privacidade ativadas apenas localmente é uma fase independente. Nenhuma política de produção foi ativada.

## Pré-auditoria adicional — celular compacto e tablet
- 18 URLs/estados, 320/360/430/768 px nos dois temas, total de 144 capturas por rodada. Prévia jurídica e formulário de solicitação de privacidade habilitados exclusivamente no servidor local, com contato fictício e sem dados reais.
- Na primeira rodada, 10 telas com 14 ocorrências automatizadas: contraste do link de exportação de obras no tema escuro e alvos de toque das referências legais. Corrigidos o contraste e a área de toque, preservando detalhes visuais.
- Repetição integral: 144 HTTP 200, 144 temas corretos, 0 violações automatizadas WCAG, 0 erros JS/HTTP 5xx/telas vazias/overflow. 2.348 observações incompletas requerem revisão manual. Evidência em `NOVA_PREAUDIT_20261225_COMPACT.csv`; prints entregues ao proprietário.

## Pré-auditoria visual autenticada — autor e configurações
- 10 áreas autorais (Writer, Studio, Minhas obras, Gerenciar, Beta Reader, Analytics, Comentários, Histórico, Agendamento, Apoio) com dados fictícios de autor e administrador local. Incluídos rascunho de resposta e confirmação de restauração, sem disparar mutações. 12 estados × 320/390/1366 px × dois temas = 72 views; 72 screenshots.
- Rodada inicial: 16 telas com 33 ocorrências de contraste/área de toque e 6 overflows em 320 px (ambos os temas, Gerenciamento, Analytics e Agendamento). Formulário de apoio utilizava controles nativos sem estilo; links de Writer, Beta e comentários com contraste insuficiente.
- Correções de CSS escopadas: grid sem largura mínima indevida; métricas legíveis; horário e botão empilhados em telas estreitas; inputs e controles de apoio com altura mínima, espaçamento e aparência coerente; links legíveis e cabeçalho de comentários compacto.
- Repetição: 72/72 tema correto, zero overflow e zero violações automatizadas WCAG. 656 observações incompletas para análise manual. 107 verificações de sessão/funcionalidade de autor passaram e 6 telas de apoio anônimo também passaram sem violação ou overflow. Build e TypeScript passaram. Comparativos e ZIP de capturas entregues ao proprietário; inventário em `NOVA_PREAUDIT_20261225_AUTHOR.csv`.
- Ainda não valida dados hospedados, acessibilidade manual, dispositivos físicos ou todos os perfis autenticados.

### Complemento autenticado — Feed e preferências de notificação
- 12 telas de dados fictícios com sessão verificada (2 superfícies, 320/390/1366 px e dois temas) no commit `0ba4a09125204d594ede8c11bdd574becd411ad4`. Sem mutações; zero overflow ou violações automatizadas, tema correto em 12/12. Inventário: `NOVA_PREAUDIT_20261225_SOCIAL.csv`. Não substitui a auditoria de todas as abas sociais.

## Pré-auditoria autenticada estendida — leitura, biblioteca, comunidade e staff
- 210 telas com fixtures sintéticas: biblioteca/lista de catálogo, Library Studio, editor de séries/coleções/estantes, Reader e rascunho de comentário, perfil/canal de apoio, fandom em três contextos, colaboração/proposta, notificações/filtro, 14 subabas do Admin Center e moderação/SAC staff. Larguras 320/390/1366 px, claro/escuro; inclui confirmação sem efetivar mudança.
- Primeira rodada: 91 telas com 233 ocorrências de regras automatizadas (contraste, nome acessível de selects, foco em região de rolagem), 22 overflows. Correções: links e perigos com contraste adequado; formulário e cards sem mínimo de largura indevido; labels de revisão/mesclagem de tags; tabelas roláveis focáveis; menu administrativo compacto e expansível no celular; filtros SAC quebram linha; cartão de perfil legado respeita tema.
- Repetição integral: 210 temas confirmados, zero violações WCAG automatizadas, zero overflow de documento. 3.696 observações incompletas exigem análise manual. Tabelas que necessitam rolagem horizontal possuem região focável; não foram ocultadas colunas. Capturas completas em PNG e comparativos enviados ao proprietário.
- Muitos módulos administrativos usam listas vazias do mock: isso verifica renderização/estado e navegação do painel, não prova as operações reais. Sem atividade real, alterações de contas ou finanças. Inventário em `NOVA_PREAUDIT_20261225_AUTHENTICATED.csv`.
- Regressões funcionais depois das correções: biblioteca 45, leitor 28, perfil 25, fandom 24, colaboração 21, notificações 20, staff 57 = 220. Navegação administrativa por teclado: 13 verificações (abrir menu móvel com Enter, alcançar Analytics, região de rolagem focável, menu desktop preservado, sem mutação).
- Fluxos sintéticos mais profundos (posts/enquete/comentários, NovaCare/composer/erros e propostas de publicidade) passaram 62+52+45 = 159 verificações, mais 22 capturas acessíveis nos dois temas em estados significativos: 0 violações/overflow, 136 observações incompletas. Nenhum envio, pagamento ou dado real. Inventário adicional `NOVA_PREAUDIT_20261225_AUTHENTICATED_DEEP.csv`.

## WebKit cross-engine recheck — 25/12 01h27 MT
- WPE WebKit local TLS fixture, 78 routes/states × (320 light / 1366 dark): 156 actual captures, all requested theme datasets, no horizontal document overflow or HTTP 5xx. Four expected feature-off 404s. Initial 3 contrast-failing views/21 node occurrences; one access-control error on a prefetched RSC request.
- Fixed visible select text/background, scoped dark heading text, immediate body canvas theme update and mirrored wrong cover canvas (explicit opposite-face visibility). Actual 1366 screenshots confirm corrected appearance headings, filter selects and readable cover face. Targeted 18 views in three configurations after changes: no overflow/5xx, but three views with 13 contrast occurrences are still open (intermittent inherited color on cover and header). One auth-register view still logs RSC prefetch access-control errors under the local TLS fixture. Do not mark WebKit/Safari complete. Need reproduce on stable per-route theme startup, inspect CSS inheritance and RSC redirect/origin, repeat full inventory after fix. Firefox could not launch earlier due cloud compositor, physical Safari/Android/Windows still pending. CSV `NOVA_PREAUDIT_20261225_WEBKIT.csv`.

## WebKit root-cause follow-up — 25/12 01h40 MT
Fresh-context trace identified late initial theme application. Allowlisted guest preferences now establish appearance in the same-origin bootstrap before hydration. All 12 previously light-first WebKit visits now start dark. Full 156-view repeat: 156 correct themes, 0 automated WCAG rule violations, 0 JS errors, 0 document overflow, 4 intentional feature-off 404s, 1,266 observations requiring manual review. Updated inventory `NOVA_PREAUDIT_20261225_WEBKIT_BOOT.csv`. Local WebKit does not certify Safari hardware or all authenticated flows. Legacy explicit link navigation retained 36 checks per run; speculative RSC responses before click declined from 192 to zero across 12 visits. Hosted QA read-only inventory confirmed 41 source migrations applied and 41 staged. Exact order, checksums, free QA rollout gates and remaining approvals in `NOVA_HOSTED_QA_HANDOFF.md`. No production changes or additional cost.

### QA hosted read-only parity
The isolated free QA baseline matched all seven structural fingerprints of the local reconstruction at migration #41 (tables, columns, public and Storage policy predicates, public definer signatures/grants, custom Auth triggers). This is strong evidence of metadata alignment, not a functional hosted test. Local fingerprints at #53, #62, #71, #82 provide checkpoints for later approved writes. No data rows, credentials or production accessed. `NOVA_HOSTED_QA_CENSUS_20261225.json` and `NOVA_HOSTED_QA_HANDOFF.md` document scope and pending release gates.

### Admin appearance: manual surface correction
Visual inspection of the actual dark-mode WebKit screenshot revealed an entirely light Admin shell despite matching root theme and automated contrast. The legacy palette tokens were undefined. Scoped aliases now use the selected root colors, including controls and placeholders. Final 60 palette screenshots (12 palettes, both modes, guest/synthetic admin, mobile and selected desktop) passed 451 checks, no automated violations/overflow, 402 incomplete observations. Full repeat of 108 admin/moderation/SAC screens across 320/390/1366 and both modes: no automated violations/overflow, 833 incomplete observations. Mobile before/after and different current tabs delivered. Firefox headless software compositor failed, and an isolated authenticated Debian Xvfb package could not initialize its local display socket; Firefox remains blocked by the environment. See `NOVA_ADMIN_THEME_QA.md` and `NOVA_PREAUDIT_20261225_ADMIN_THEME.csv`.

### Lossless mascot optimization and PWA regression
The approved real 3D preview is 757,476 raw bytes smaller (15.15%) through exact duplication removal, not mesh or animation reduction. 10,125 reference/byte-equivalence checks, independent 3,600 joint + 22,320 prop + 720 morph reference checks, 63 browser assertions per run, and eight fixed-pose captures with zero differing RGB pixels. All 15 clips/21 bones are unchanged. Current compiled browser airplane-mode regression also passes 22 assertions after its test mock port was aligned to the build. Production and hosted data untouched.

### UI error/privacy retry and readability — 25/12 02h18 MT
Fictitious local baseline demonstrated raw provider details in legacy signup/work manager messages and console, Writer import messages and DOCX style warnings. 42 handled raw logging sites replaced with fixed local categories, exact public error translations and neutral unknown fallbacks. Failed reorder now displays the error after authoritative reload; failed Writer import preserves text. 72 unit/static +17 login policy, 140 legacy/116 queued signup per engine, 126 author error +128 Writer import error, 39 import API, 71 DOCX image, 64 Writer image, 43 author, 57 staff,35 Writer lifecycle,40 login and330 public regressions. Error-state axe:16 signup,4 author,8 Writer dialog views pass after fixing 2.64:1 dark signup error and 4.46:1 active work danger text; WebKit focus ring visibly backed by solid shadow/outline. 89 local queue route checks including two upstream failure outcomes, 8 structured signals, no fictional marker in app log; original “Testar falhas durante cadastro” T in isolation. No actual provider/log data or production consulted. More detail in `NOVA_CLIENT_DIAGNOSTICS_PRIVACY.md`.

### Actual GLB A/B load/heap measurement
8 local cold-browser observations/72 assertions on 1366 desktop and 390 simulated 4×/1.6Mbps/120ms. The identical compact model reduced encoded body from 2,869,385→2,665,639 bytes (7.1%); throttled click→loaded median 16.892→15.763 s and forced-GC JS heap increase median 11.77→9.55 MB. Two repeats per variant, software renderer; not physical phone, hosted bandwidth or field latency. Some heap remains after closing viewer, so repeat lifecycle separately. No production changes. Raw `NOVA_MASCOT_PERFORMANCE_LAB_RESULTS.json`.

### 25 December — dialog and formatting keyboard interoperability

Actual local Chromium baseline: focus escaped the import/report/Workspace preview and comparison dialogs, Escape did not dismiss, Workspace dialogs lacked names, destructive confirmation focused Delete, and collapsed advanced formatting controls remained in Tab order at zero height. Corrected modal lifecycle, cancellation focus, labels, scroll, disclosure order and visible focus, with top-level mobile import sheet and readable WebKit toolbar selects. Local keyboard tests covered 592 assertions per engine (1,184 total), 56 automated axe dialog views with zero violations, plus actual mobile/desktop screenshots. Incomplete findings and real device/assistive technology validation remain; no increase to the original checklist count. See `NOVA_MODAL_KEYBOARD_QA.md`. Production untouched and R$0 additional.
Additional verified color-picker keyboard and existing value handling: 32 checks, so 1,216 total targeted. Regression suite 1,425 checks, including 330 public smoke checks on the default-off build; both builds/typecheck passed. Automated axe incomplete observations totaled 66, all retained for manual review.

### 25 December — actual repeated 3D gallery resource lifecycle

Local synthetic Chromium A/B: ten repeated open/play/close cycles and eight real SPA revisits, both 390 and 1366 px. The prior implementation retained detached nodes/listeners; final reuse/detach of one custom element (weak slot across routes) prevents growth of those counters in matched final series. JS heap growth from first to last use reduced about 79% in the gallery and 67% for route revisits, not whole-device RAM. All 440 matched-cycle/route assertions passed (baseline and final), with no new GLB request on normal repeat, no connected viewer while closed, and 53 checks for failed load, cancellation, successful user retry and bounded retry exhaustion. No production traffic/cost. See `NOVA_MASCOT_GLB_QA.md` and `NOVA_MASCOT_SESSION_RESULTS.json`. Physical devices and hosted QA are still unresolved.
Final viewer replay/reopen regression: 105 checks, eight fixed-frame mascot poses match the previously approved render pixel-for-pixel. No model or animation geometry changes.

### 25 December — global keyboard navigation and mobile disclosure
Previously, hidden mobile sidebar links received Tab focus, the main content bypass was absent on most pages or did not transfer focus, the compact menu did not focus entries, Escape did not close, and the drawer obscured controls through a translucent surface. Fixed the global skip link with bounded handling of replaced loading landmarks, both sidebar implementations, compact header, visible close and focus restoration, opaque drawer and WebKit compositing. Normal-motion testing exposed an offscreen focused control during the old slide; navigation disclosures are now immediate, leaving other decorative motion unchanged. 17 representative routes, 320/390/1366 px, both themes and normal/reduced motion: 966 targeted assertions in Chromium and WPE WebKit, 36 opened-menu axe scans with zero automated violations and 53 incomplete observations. See NOVA_NAVIGATION_KEYBOARD_QA.md. The original comprehensive accessibility and physical-browser tasks remain partial. No production changes or costs.
The complete 78-state public/gate inventory was repeated at 320 px for this navigation change in both engines: 436 keyboard assertions per engine, plus 12 opened-menu axe views (zero violations/17 incomplete). Across targeted and compact runs: 1,838 successful keyboard assertions. Chromium default-off public regression: 330 checks without defects.
WebKit public regression also passed 330 checks, no defects: total 2,498 local keyboard/public assertions, 48 opened-menu automated audits, zero automated violations and 70 manual-review observations. No additional cost.

### 25 December — complete local Nova Queue interface and populated admin panel
The conditional verification step previously clipped the 320px account modal horizontally. The responsive dedicated card uses the provider's supported compact size, preserves editable details in memory and handles focus, expiry, simulated script/error/resize and unconfigured states. The populated admin panel gained formatted aggregate tiles and prevents editing stale/unconfirmed samples after read/write failures until a successful refresh. Confirmations describe the intended setting; no database/API policy changes. Chromium and Linux WPE WebKit, synthetic responses only: 452 challenge-interface assertions, 156 admin, 21 prior admin, 884 queue-on and 940 default-off regression assertions (2,453; default-off public smoke had zero defects). 22 specific opened-panel/dialog axe views with zero automated violations and 30 manual-review observations. A further 108 isolated identity-lifecycle and 41 verifier-mock assertions passed; total 2,602 local checks. TypeScript and both build configurations passed, final local build restored to flags off. No actual CAPTCHA provider, hosted data, production or additional cost. Details in NOVA_QUEUE_INTERFACE_FINAL_QA.md; grouped release decisions in NOVA_RELEASE_DECISIONS.md.

### 25 December — full tablet viewport inventory (04h26 MT)
Local default-off compiled development source at `0fd487c2ab865823f5c23567cd4a5eebdaa03c7b`, Chromium: all 78 public/missing-fixture/admin-gate route states at 768×1024 light and 1024×768 dark. 156 captures, 146 HTTP 200 and 10 intentional flag-off 404s (legal, mascot, monetization preview, blocks and privacy), 156 actual requested themes, zero automated axe violations, overflow, JavaScript/navigation errors, HTTP 5xx or blank pages; 1,204 axe observations incomplete/manual. Visually sampled different pages (landing, home, explore, Cover Studio, admin gate). Real tablet hardware, nonempty authenticated tablet fixtures and assistive technology are not certified. Inventory: `NOVA_PREAUDIT_20261225_TABLET.csv`. No production changes or cost.

### 25 December — populated workspace navigation
The empty-route tablet inventory did not exercise real-length fandom or account labels. In the local Chromium baseline, six fictional fandoms and a long fictional display name/username caused the sidebar to overflow horizontally in all 20 sampled states. The profile was unreachable by wheel/focus in the 12 short desktop/tablet-landscape states. The sidebar now scrolls within its own viewport, preserves vertical spacing, and wraps text within its available width rather than allowing links to overlap the main page. Actual wheel scrolling and keyboard traversal reach the profile, appearance, and theme controls; the hamburger/menu closing and focus restoration still work. Home and Explore, five viewport sizes (390×844, 768×1024, 1024×768, 1024×600, 1366×768), both themes, Chromium and Linux WPE WebKit: 432 targeted assertions, 40 populated-sidebar axe views, zero automated violations and 380 incomplete observations. Baseline 44 failed of 96; corrected Chromium passed the same checks plus additional checks. 120 original screenshots captured, synthetic account only. Metrics: `NOVA_POPULATED_WORKSPACE_RESULTS.csv`. This corrects a demonstrated layout defect, not comprehensive tablet or assistive-technology certification. TypeScript and default-off build passed.
Regression after the fix: 345 navigation checks per engine, 18 shared identity lifecycle and 24 fandom-session checks (732 additional; 1,164 total successful). 24 additional expanded-menu axe views passed, 35 incomplete observations. All 64 combined axe views had zero automated violations. No production or hosted data changes.

### 25 December — authenticated tablet fixture inventory and confirmation focus
Tested 26 named authenticated surfaces and 32 base/interactive states at both 768×1024 and 1024×768 in both themes using local synthetic reader/author/admin/staff sessions. Library/series/collection/shelf, notifications, public profile/support, reading and comment draft, collaboration/proposal draft, all 14 Admin Center sections, moderation and staff SAC were captured. Some admin sections contain only empty fixtures; this is visual routing/layout QA, not proof of complete functionality or live role policies. 128 final captures (staff 72 repeated after the focus correction), all intended themes, no automated axe violations or document overflow; 1,686 axe observations incomplete/manual. Fourteen bounds notices were confined to deliberate horizontally scrollable tables or contribution heatmaps, not page overflow. No actual writes in the visual suite. See `NOVA_PREAUDIT_20261225_AUTHENTICATED_TABLET.csv`.

The ordinary administrative role confirmation focused the affirmative action in all eight initial local observations (four widths, both themes); repeated Enter could commit a change without a deliberate second selection. The shared confirmation dialog now initially focuses Cancel regardless of visual tone. Local normal UI tests validate Enter/Escape cancellation, preserved select value, returned focus and deliberate Tab/Enter confirmation against a fictional stub. 72 targeted checks, plus 464 existing staff, author, collaboration, library, profile, queue and cross-engine confirmation regressions (536 total), 16 dedicated modal/panel automated axe views with zero violations/48 incomplete observations. Initial old admin queue fixture timed out due to differing local port; rerun with the compiled fixture port passed all 21 checks. No hosted data or production changes; TypeScript and default-off build passed.

### 25 December — keyboard-accessible contribution calendar and administrative table
Chromium initially scrolled the unnamed contribution chart automatically, but all ten tested states lacked a named focusable region and a non-color, human-readable date/count alternative (20 failures of 50 checks). Linux WPE WebKit did not scroll the chart with ArrowRight in a 320 px observation, and failed keyboard horizontal movement for the already-focusable administrative table in all eight overflowing states (8 of 40 baseline checks). A shared keyboard handler now scrolls only the focused horizontal region, by arrow keys or Home/End, without intercepting keys from nested form controls. Profile chart has labelled focus, localized dates/counts, a collapsible semantic date table including zero/singular behavior, a matching total for the displayed year, and a stacked compact heading. No per-cell Tab stops; the decorative color grid remains visible. On five widths (320/390/768/1024/1366), both themes and both Chromium and WPE WebKit, 154 profile + 82 admin assertions per engine, 8 edge-case + 1 no-write assertions per engine, and 82 normal session regressions passed (572 total). 60 automatic axe views (including expanded date alternatives), zero automated violations, 46 incomplete observations. 60 final screenshots and 21 baseline/intermediate screenshots retained; selected visual checks verified. See `NOVA_HORIZONTAL_SCROLL_RESULTS.csv`. Synthetic local data only, not screen-reader or physical-device certification. TypeScript and default-off build passed. No hosted or production changes.

### 25 December — text reflow and Reader Pro maximum-size controls
The account dialogs passed the default-off Chromium baseline (384 checks). In both engines, test-only styles then doubled each visible descendant's original computed font and line-height or applied 1.5 line-height, .12em letter spacing, .16em word spacing and 2em paragraph spacing; stylesheet-based overrides survive hydration. The test is a local text-only stress simulation, not native browser zoom or device certification. Login and registration at 320/390/768/1366 in both themes passed 416 checks per engine; flag-on registration with mandatory consent and the legal link passed another 288 per engine. Every tested field/action was reachable by focus; horizontal fit, text rectangles and Escape were checked. No signup, real data or external requests.

In the genuine Reader Pro controls, the maximum 32px monospace and 2.4 spacing with a fictional long word and linked title pushed the 320px document to 1170px (and overflowed all eight baseline viewport/theme states). Text flowed outside the paper. No descriptive size-control names or expanded state were exposed. Baseline 48 failures / 80 checks. Reader now wraps unbroken prose instead of cutting it, preserves the original text, adds a wrapping rule for preformatted text (not separately exercised here), gives 44px size/preferences controls visible focus, exposes descriptive names and expanded state, and allows compact wrapping. The same four widths and both themes passed 152 checks per engine, plus one no-bookmark-write check per engine; real font decrease, maximum spacing, panel linkage, text integrity and independent Light/Dark/Sepia contrast checked. 137 existing reader session/progress/report checks, 102 related-work flag-on, 229 mascot-context flag-on, and 10 default-off checks: 2,192 total final successful assertions. 112 targeted axe views with zero automatic violations and 228 incomplete observations. 224 final plus 16 before screenshots, selected visually inspected. See `NOVA_TEXT_REFLOW_RESULTS.csv`. Both local builds and TypeScript passed, default-off restored. Hosted QA and physical native zoom/assistive-tech remain open; no production changes or cost.

### 25 December — Writer formatting and chapter preview reflow
Draft fixture includes a long unbroken word, linked reference, a long preformatted code line with multiple spaces/newline and a final paragraph. The real font and family selectors applied 48px and Courier New to the selected word; normal autosave, reopen and preview preserved the text/marks in synthetic local sessions. Chromium baseline: 8 failures of 152 checks, overflow of the preview modal at all eight viewport/theme states due to preformatted text. The editor itself already kept the code in its internal scroll container. The preview now wraps preformatted lines without removing spaces/newlines, uses a distinct theme-aware code block and underlined theme-accent link styling. Final checks: 184 per engine (Chromium/WPE WebKit, 320/390/768/1366 px, two themes), including actual text selection, rendered mark, links, fit, the saved/reopened text, code content and preview not writing. 128 workspace modal keyboard, 119 chapter-board/outline and 72 navigation/template regressions per engine; 1,006 successful assertions, 16 regression axe views with zero violations and 18 incomplete/manual observations. 72 directed screenshots (24 before/48 after) plus 16 modal regression screenshots. Selected previews visually inspected; see `NOVA_WRITER_REFLOW_RESULTS.csv`. Default-off build and TypeScript passed. Hosted QA/physical devices and full accessibility certification remain pending; no production changes or cost.

### 25 December — profile and administrative text reflow
Local profile and populated Admin Center users fixtures: simulated doubling of computed text/line-height and WCAG-style spacing override (1.5 line-height, .12em letter spacing, .16em word spacing, 2em paragraph margin). This is not native zoom or physical-device certification. Use the actual readable list fallback rather than measuring decorative 3D book faces; do not mistake visually hidden accessible calendar captions or the deliberately scrollable tables/heatmap for document overflow. Check the real focus targets via client rectangles. Refined Chromium baseline: profile 176 checks passed, but profile posts were visibly unstyled (unlabelled counts crowded together and default blue links); admin 6 failures of 304: current-section text outside the 320px menu at double size in both themes, search field shrunk to 27.9px at double size or 56.9px at spacing in 768px (both themes). The fix adds styled wrapping profile post cards, theme-aware underlined 44px link, visible likes/comments labels and time semantics; preserves both posts and original visibility. Admin disclosure and heading/form flex wrapping keep search usable (minimum 120px where space allows). An intermediate WPE run exposed an independent library-heading/count overflow to 371px at 320px (4 failures of 288); wrap the heading/count. Fixed the test-only spacing stylesheet to apply through admin hydration reliably and wait for measured spacing; no claim that the earlier un-applied override constituted a successful test.
Final: 288 profile and 320 admin checks per engine, two additional no-write assertions, 320/390/768/1366px, both themes, both stress modes, Chromium and Linux WPE WebKit. All 64 final views had no document overflow, clipped nondecorative text, unreachable tested controls or automatic axe violation; 918 incomplete/manual observations. Regressed ordinary horizontal keyboard scrolling/profile date lists/empty and single contributions and session lifecycle: 572 additional passed, 60 axe views with zero violation/46 incomplete. Total 1,790 successful isolated checks. 300 raw screenshots (80 refined baseline,160 final,60 regression), visually inspected sample posts and Admin Center search/sidebar. See `NOVA_ACCOUNT_REFLOW_RESULTS.csv`. Default-off build and TypeScript passed. Original checklist counts unchanged; no hosted data, real devices, real accounts or production changes. R$0.

### 25 December — ordinary community navigation and redundant requests
A paired local Chromium fixture (12 fictional posts, 30 tiny image slots, four viewport widths, light/dark) observed 73 initial Auth user requests across eight page loads (9–10 per view). Reused existing in-flight verification (no cached identity and unchanged server authorization) and disabled automatic Next link prefetching only in PostsFeed. Final repeated Chromium: 16 initial Auth requests (2/view, 78.08% fewer); local WPE WebKit: 24 (3/view). Both ran a single initial feed request and a single refresh on sort, one additional Auth verification on sort, zero automatic RSC prefetches, normal comment open/close and navigation to the author profile. Chromium initially requested just 9–11 of 30 lazy image slots, matching baseline, and all four images on the last post loaded on scroll in both engines. No overflow. 240 directed checks + 62 existing community functional assertions = 302 passed; TypeScript and default-off build passed. Tiny transparent PNGs represent geometry and request counts only, not media quality. No actual service traffic, capacity claim, role or database changes. Raw observations: `NOVA_COMMUNITY_FEED_PERFORMANCE_RESULTS.csv`. Existing checklist counts unchanged.

### 25 December — Discovery and Explore normal card navigation
The paired local Chromium test (12 fictional works/authors, 390 and 1366 px, light/dark) found 84 initial Auth requests across eight views and 120 cumulatively after scrolling to the last work. Automatic Next route prefetch accounted for 68 initial and 104 cumulative requests. Disable automatic prefetch in shared WorkCard author links and the two Discovery navigation links only; purposeful clicks remain unchanged. Chromium final: 16 initial/cumulative Auth requests (80.95% fewer initially and 86.67% fewer after scroll), zero automatic route prefetch. WPE WebKit final 24 initial/cumulative. One search/feed request per view; twelve visible work cards, no document overflow, click through to actual author and work URLs verified. 144 checks across the two engines, 15 search, 27 discovery lifecycle, 6 shelf-off and 90 shelf-on/cover regressions = 282 passed. Builds with covers/shelves on and default off restored, TypeScript passed. No new security mechanism, provider call or production change; local fixture click verifies route transition, not actual hosted content/latency. Raw results `NOVA_WORK_CARD_NAVIGATION_RESULTS.csv`. Original checklist counts unchanged.

### 25 December — local general performance check and stable library shell
Two runs of 20 normal cold/warm navigation observations across five anonymous pages, 390/1366 px, all HTTP 200, zero external requests and zero observed CLS. Newly measured redundant header mounts in Library caused 20 public-settings reads across eight guest/account states vs 8 after correction; in four signed-in states cumulative after a normal save 20→4. Header stays mounted while keyed private content loads/refreshes; existing authorization remains unchanged. Chromium/WPE 104 targeted assertions, 45 lifecycle +39 settings regressions = 188 passed. Guest Library mock cold requests 4→2, 351.6→318.4 KiB. Latest cold median transfer 335.51 KiB vs initial 441.77 KiB, warm 5.30 vs 19.58 KiB; finite lab samples not field speed or RAM guarantee. TypeScript/build default-off OK, original checklist unchanged. See `NOVA_PERFORMANCE_LAB.md`.
