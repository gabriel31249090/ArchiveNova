# Nova Edges — checklist de testes defensivos (24/12/2026)

Anexo de verificação das 155 tarefas existentes: estes 25 cenários detalham Nova Edges e os testes de qualidade/carga, sem duplicar o contador geral.

**Escopo:** somente sistemas do Archive Nova autorizados pelo proprietário, instâncias locais descartáveis e projeto QA isolado. Usar contas e conteúdo fictícios. Não executar ataques distribuídos reais, tráfego de alto volume na Vercel/Supabase hospedado, exploração de sistemas terceiros, acesso a dados de produção, ou payloads destrutivos. Simular saturação local com limites explícitos e parada à primeira instabilidade. Nunca anunciar defesa “100%” sem validação do cenário. O objetivo é reproduzir falhas, corrigi-las e preservar a disponibilidade de visitantes reais.

Legenda: [L] verificações locais passaram (escopo declarado); [H] verificação limitada no QA hospedado também passou; [~] parcial; [ ] pendente.

| # | Cenário | Estado | Critério de aprovação |
|---|---|---|---|
| 1 | SQL injection em busca, perfis e parâmetros de API | ~ | Valores tratados como dados; nenhum acesso indevido, alteração ou SQL bruto. Testes nativos iniciais aprovados; restantes endpoints pendentes. |
| 2 | XSS armazenado em histórias, capítulos, colaboração e prévias | L | 69 verificações de sanitização e superfícies, 17 no leitor/offline. Conteúdo permitido preservado; outros campos ainda requerem auditoria. |
| 3 | XSS refletido e DOM em URLs, busca e metadados | ~ | Conteúdo não interpretado como código em nenhum contexto. |
| 4 | CSRF em cadastro, importação, recuperação e mutações | L | Origem externa rejeitada, cookies protegidos; ampliar para todas as mutações. |
| 5 | IDOR/BOLA de obras privadas, rascunhos, capítulos e preferências | L | Conta fictícia B não lê nem altera registros de A; permissões de A preservadas (22 testes combinados). |
| 6 | Escalada de privilégios e apropriação de função administrativa | H | RLS e RPC negam chamadas não autorizadas; cadastro nunca gera ADMIN. |
| 7 | Contornar fila de cadastro diretamente no Auth | L | GoTrue real local rejeita cadastro direto/forjado e aceita apenas reserva vinculada ao UUID privado. Migração v3 aplicada no QA; fluxo GoTrue hospedado ainda pendente. |
| 8 | Reutilização de reserva, token ou cookie | L | Reserva de uso único; cookie adulterado e tentativa repetida rejeitados. |
| 9 | Força bruta e credential stuffing | ~ | GoTrue local com configuração de fixture: 31 solicitações até 429, login válido separado permitido; regras hospedadas e mitigação de abuso distribuído pendentes. |
| 10 | Enumeração de usuários e e-mails | ~ | Mensagens genéricas para login e recuperação; 9 testes unitários e 18 no Chromium. Comparação de conta fictícia existente/inexistente retornou a mesma classificação. Restante da superfície pendente. |
| 11 | Sessão forjada, expirada ou revogada | ~ | Token inválido rejeitado, sessão nova isolada; verificar revogação e JWT residual no ambiente hospedado. |
| 12 | Vazamento de cache/SSR e PWA | L | Sessão e exportações privadas nunca cacheadas pelo app; refresh com no-store; CDN hospedada e offline completo pendentes. |
| 13 | Redirecionamento para domínio externo e callback adulterado | L | Destino relativo seguro; parâmetros de credencial removidos; tipos OTP validados. |
| 14 | Upload malicioso, arquivo corrompido e ZIP/DOCX de expansão excessiva | L | Limites de bytes, entradas e expansão; parser e erros protegidos. Storage/políticas hospedadas pendentes. |
| 15 | Path traversal, links locais e formatos de documento | L | Não ler caminhos externos do documento, rejeitar entradas inseguras; ampliar Storage e exportação. |
| 16 | SSRF em imagens, links, importadores e integrações | ~ | Nenhuma busca de URL arbitrária para rede interna; auditar cada rota que acessa recursos externos. |
| 17 | Sobrecarga/DoS local controlado, corpos grandes e conexões limitadas | ~ | Serviço responde com 413/429/503, sem travar ou perder dados. Não gerar DDoS real. |
| 18 | Limitação distribuída e disputa de requisições simultâneas | H | Contagem atômica; duas transações não superam o limite; 17 testes locais + QA. |
| 19 | 3.000 solicitações sintéticas na fila | L | 300 reservas máximas, sem perda/duplicação; 6.175 verificações locais. Não prova capacidade real de Auth nem de Vercel. |
| 20 | Falha do backend, reserva abandonada e repetição | H | Liberação segura, expiração, não duplicar cadastro, estimativa só com amostra; testar falhas real hospedadas. |
| 21 | Bots, Turnstile e automação abusiva | ~ | Desafio seletivo, rate limiting e proteção contra replay; não exigir CAPTCHA na navegação normal. |
| 22 | Segurança do armazenamento, RLS e URLs públicas | ~ | Novo bucket privado para mídias de posts, vínculo com visibilidade, RLS local e predicado real QA testados; migração de links antigos e Storage/Auth hospedados pendentes. Revisão de 157 políticas QA e 167 originais em andamento. |
| 23 | Dependências vulneráveis, segredos e configuração | ~ | npm audit completo sem alertas conhecidos após atualização de quatro dependências; 251 regressões passaram, prévia isolada 200. Revisão de segredos e demais configurações pendente. |
| 24 | Proteção etária e acesso a conteúdo restrito | ~ | Regra server-side inicial sem autodeclaração, revisão de todos os caminhos e política de proteção; guardião ainda desligado. |
| 25 | Recuperação de conta, link expirado/reutilizado e abuso de SMTP | L | GoTrue real local e SMTP sink: troca de senha correta, link reutilizado recusado, sessão encerrada; provedor real pendente. |

### Fontes de referência

- [OWASP Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/) — metodologia para autenticação, autorização, sessões, validação e segurança de API.
- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) — critérios de verificação de controles.
- [Vercel Firewall e DDoS](https://vercel.com/docs/vercel-firewall/ddos-mitigation) — proteção base da plataforma e modo de emergência. Não testar com tráfego de ataque real.
- [Vercel WAF: preços e limites](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing) — verificar recursos gratuitos e proibir configuração que gere cobrança.

A cobertura deve ser recalculada após cada rodada; L/H significam evidência parcial de um cenário, nunca garantia universal de segurança.

### Rodada de sobrecarga controlada (localhost)

114 requisições em pequenos lotes (máximo 8 simultâneas), com teto de 160 e parada em erro 5xx. Antes da correção, 40 polls repetidos foram recusados, mas todos atingiram o banco. Após o throttle oportunista por processo, as mesmas 40 solicitações receberam 429 sem chamada ao banco. O limitador distribuído da base continua sendo a autoridade em todos os processos. Também foram recusadas 24 requisições de origem externa, 16 corpos inválidos, corpo acima do limite e 27 novas identidades após cota sintética previamente preenchida. A navegação local permaneceu 200 e o limite de três reservas do fixture foi preservado. P95 local 32 ms antes/62 ms depois (amostra pequena; não demonstra melhoria de latência). Não houve ataque distribuído real, teste de carga hospedado nem medição de capacidade da Vercel.

### Vercel e proteção gratuita

A configuração ativa do projeto Archive Nova está usando firewall padrão (sem regras customizadas). A documentação Vercel informa mitigação DDoS e regras customizadas gratuitas nos planos; Hobby permite 3 regras customizadas e uma regra de rate limit com 1 milhão de requisições permitidas incluídas, com preço sob demanda publicado além das condições do plano. Não ativar recurso cobrado. Avaliar modo de emergência seletivo e regras gratuitas somente após teste/consentimento quando necessário. Não colocar desafio em toda a navegação, nem desligar proteções para testar tráfego malicioso real.

A branch de segurança tem 12 variáveis de ambiente exclusivamente Preview/branch, apontando para banco QA, com credenciais privilegiadas indisponíveis e flags de cadastro/recuperação desligadas. Guard de build falha antes de publicar a branch caso a URL do banco ou flags não correspondam a essa configuração isolada. Produção e demais branches não recebem essas regras de build.

### Ferramentas abertas e verificações adicionais

Ver [Nova Security Toolkit](NOVA_SECURITY_TOOLKIT.md): Semgrep 1.190.0 com 39 regras, 182 arquivos, sete alertas de template HTML revisados e nove avisos de análise parcial. 31 verificações HTTP de importação e 143 verificações GoTrue real local, incluindo limitação de login controlada. Nenhum teste ativo contra produção.

### Mídias privadas e notificações

Ver [Nova Private Post Media](NOVA_PRIVATE_POST_MEDIA.md): nova área de armazenamento privada com referências e autorização explícitas, preservando compatibilidade enquanto os links antigos aguardam migração. Durante a verificação, uma inconsistência no trigger de notificações que travava seguidores foi reproduzida e corrigida em QA. 17 verificações SQL hospedadas com rollback, 11 de RLS no fixture local, 13 HTTP e 16 de browser. Sem envio de arquivos reais nem ativação na produção.

### Unused image optimizer and SSRF surface (25 Dec UTC, local only)
- Reviewed application/server image imports and network call sites. There are no next/image consumers; artwork uses existing pre-encoded raster assets or authorized Storage API routes, and Open Graph rendering uses text rather than external image fetches. Turnstile has a fixed verification host. This is an application-level inventory, not exhaustive parser/provider SSRF certification.
- Reproduced unused Next Image optimizer on a local public mascot WebP: the generic endpoint returned a 64×64 JPEG and a shared public cache header. Enabled global images.unoptimized to close the unneeded runtime transform rather than adding another external service. Existing explicit cover/profile normalizers, static WebPs, OG images and private permission checks are unchanged.
- 16 compiled HTTP assertions passed: optimizer returns 404 for public media and the two private media route forms; direct static WebPs remain valid and landing returns 200; disabled private cover returns 404/no-store. No external targets or real user images requested. See [Next.js Image component configuration](https://nextjs.org/docs/app/api-reference/components/image#unoptimized). Hosted CDN validation and remaining SSRF review still pending.

### Public collection/series/shelf owner privacy (25 Dec UTC, local)
- In the old synthetic fixture, a signed-in blocked viewer could still read all three public parent list records and the corresponding security-definer read RPC metadata; a third party's readable work membership also remained exposed inside the blocked owner’s collection/shelf. Public profile series/collection counts included inaccessible draft/private associations. Reproduced before changing the schema, then rolled back.
- Migration 20261225020416 aligns all three parent SELECT policies and their read RPCs with the existing two-way profile block and active-owner rule. Deliberate anonymous public/unlisted access and owner read/manage access are preserved; the existing per-work visibility filter and list order remain. Child memberships inherit the parent gate. Public profile series/collection counts now count only work IDs currently readable by the viewer. Anonymous readers do not gain private metadata. No change to list write permissions or the separate staff moderation workflow.
- Native PostgreSQL: 73 migrations, 69 public tables with RLS, 162 policies; before/after fictional fixtures passed for the two block directions, inactive list owners, direct parent/child access, RPC projection, public visibility, owner behavior and counts. Existing membership/password/queue/other regressions still passed. Local-only; hosted QA and rollback review remain. Disable any new shelf UI separately; the access correction itself does not depend on a UI flag.

## 2026-12-25 — shared session navigation regression
- Reproduced two stale identity defects on the compiled prior code: after a simulated logout event, the home still displayed the previous account's private continue-reading title and sidebar name. The sidebar, home and global header now clear viewer-specific state on identity change, abort previous requests and reject responses from an older generation. The header's unread query is explicitly restricted to the current user in addition to RLS.
- Reused only an in-flight verified Auth user lookup, cleared at completion or auth change; no persistent identity cache. Navigation links in the workspace/sidebar and shared header no longer speculatively preload routes, including private routes, on idle. Direct navigation still works.
- Browser fixture: 18 positive assertions (mobile/desktop logout, switch, delayed response, header admin links disappear, direct Auth dedup and click through). Search regressions: 8 modern and 7 legacy assertions. No real accounts. The upstream server/RLS protections and private cache rules remain in force; this is a UI/session lifecycle fix, not evidence of new server-side privileges.

### Profile activity, support, blocks and taxonomy (25 Dec UTC, local)
See [profile activity privacy](NOVA_PROFILE_ACTIVITY_PRIVACY.md). Legacy rollback-only
fixtures reproduced calendar/support privacy flaws and discovery aggregate/related
association leaks even where the individual work cards were already filtered.
77 local source migrations passed, including two-way blocked account isolation,
idempotent desired state and four race assertions. Profile/media/support session
lifecycle tests verify that delayed responses and generated QR data do not survive
an account or route change. The new block manager is feature-flagged off by
default; the privacy corrections require coordinated migrations and UI validation
in hosted free QA before production rollout.

### Recommendation and home resume privacy (25 Dec UTC, local)
See [NOVA_RECOMMENDATION_PRIVACY.md](NOVA_RECOMMENDATION_PRIVACY.md). Recommendation
weighting previously inferred new tags from works that became inaccessible,
home resume linked to withdrawn chapters, and library totals included hidden
works. Private readable work/history gates correct these without deleting
saved records. Existing three feed modes use one public/catalog eligibility rule;
browser state is viewer-aware. Local 78-migration schema and synthetic before/after
checks passed. Hosted migration rollout and real device validation pending.

### Notification viewer lifecycle (25 Dec UTC, local)
The prior notifications page kept the first viewer's private notification text
when another account signed in. The new page uses the same abortable
account/route-scoped payload hook as the feed. Guests do not invoke the protected
RPC; mark-one/all operations check the verified current account and route, then
discard results or navigation from the previous account. Filter changes also
invalidate old requests. Native browser: one before assertion, 20 after at
320/390/1366, including mark-all, unread filter, logout, delayed response and
delayed navigation; 27 feed and 90 taxonomy/list browser regressions passed.
The existing notification SQL authorization is unchanged in this iteration;
additional server-side policy review remains planned. No real notification data,
hosted QA or production changes.

### Social notifications and preference ownership (25 Dec UTC, local)
See [NOVA_NOTIFICATION_PRIVACY.md](NOVA_NOTIFICATION_PRIVACY.md).
Client old preference form could survive a session change and attempted save
with mismatched owner data (fixture denied it; no successful cross-account
write). Database social notification history exposed hidden actors/work titles
through the feed, direct SELECT and counts. New consistency gate and private
owner-bound preference client passed 79 native migrations, 27 preference browser
assertions, 20 notification-center regressions; smaller mobile form reviewed.
No real email, hosted QA or production change.

### Collaboration consent and private draft lifecycle (25 Dec UTC, local)
See [NOVA_COLLABORATION_CONSENT.md](NOVA_COLLABORATION_CONSENT.md). Reproduced
blocked and duplicate invitations, direct acceptance bypass, declined invite
replay and future title leakage; now same-pair lock, sender/pair quotas, explicit
pending consent, idempotent replay, and historical masking. Existing accepted
roles are preserved; no automatic removal of collaborators. UI clears proposals,
draft lists, unsent fields, dialog and delayed writes across account/route.
80 native source migrations, 7 isolated two-connection race assertions; compiled
browser tests on synthetic accounts only. No production/hosted change.
