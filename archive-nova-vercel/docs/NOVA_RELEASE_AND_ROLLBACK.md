# Archive Nova — procedimento de lançamento e rollback

## Estado confirmado em 24/12/2026

- `archivenova.vercel.app` está associado à implantação de produção do commit `5d736e7cfd4176cd9de73c1f0d77099e824d6f61`, também HEAD de `main` na inspeção. Não houve troca de domínio, promoção ou deploy de produção nesta rodada.
- A branch `nova-edges-security` tem implantação protegida e banco QA isolado. Não promover essa prévia: as variáveis são específicas para teste e não devem ser reutilizadas em produção.
- Plano Vercel Hobby permite Instant Rollback apenas para a implantação anterior. Supabase Free não oferece backup automático; o backup lógico deve ser feito e testado pelo proprietário antes de migrações no banco de produção. Os arquivos do Storage requerem cópia separada; um dump do banco não contém os objetos.

Referências oficiais: [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback), [limite Hobby](https://vercel.com/docs/deployments/rollback-production-deployment), [Supabase backups](https://supabase.com/docs/guides/platform/backups), [Free plan](https://supabase.com/kb/faqs/platform/free-plan-backups).

## 1. Pré-requisitos obrigatórios

1. Confirmar ambiente, domínio, SHA, implantação atual, versão de Node e flags; não reutilizar chave de QA em produção ou vice-versa. Registrar apenas identificadores necessários, nunca valores de segredos em GitHub, mensagens, logs ou screenshot.
2. Obter backup lógico consistente da produção por conexão segura autorizada. Seguir o procedimento Supabase de exportar roles, schema e dados; verificar tratamento de Auth e Storage conforme a versão CLI (o dump padrão exclui schemas administrados). Exportar objetos Storage por fluxo autorizado independente. Guardar cópia criptografada em espaço privado do proprietário, não no repositório nem em serviço público; conferir integridade e testar restauração em ambiente separado. Não copiar dados reais para a QA usada em testes de carga. Confirmar retenção e recuperação de credenciais/contas.
3. Guardar lista de migrations aplicadas, funções/grants anteriores que serão alterados, regras de armazenamento e variáveis por ambiente; manter o script de reversão revisado. Jamais restaurar concessões de privilégios inseguras sem análise. Não usar `db reset --remote`, não apagar tabelas nem reverter dados existentes por tentativa.
4. Verificar em QA o Auth real hospedado, cadastro imediato, autenticação, termos aprovados, proteção de menores, limites, recuperação de conta, visibilidade de conteúdo e restauração. Cotas gratuitas e capacidade de 300 simultâneos devem ser medidas, não presumidas. Só então liberar a produção, com aprovação específica se necessária.

## 2. Ordem de publicação

- Hotfix de dependências pequeno e separado tem prioridade; não misturar com as migrations e mudanças de cadastro ainda desativadas. Validar build e fluxo realista na versão exata de produção; depois preparar ramo de prévia com conexão QA explícita e autorização de promoção. Não fazer push em `main` por teste: isso pode acionar produção automaticamente.
- Depois, publicar migrações incrementais compatíveis com a versão em uso, com configurações sensíveis desativadas e verificação pós-migração. Separar alterações de segurança de novos recursos. Proteger o administrador existente por identidade real antes de ativar a mudança de roles.
- Ativar o cadastro em fila somente quando o código cliente, servidor, banco, Turnstile e documento legal aprovado estiverem coerentes. Ensaiar janela de transição: clientes antigos devem receber uma mensagem clara para recarregar, e uma eventual pausa deve afetar apenas criação de conta. Não permitir um caminho alternativo que ignore a fila e não afetar a leitura do site.
- Verificar logs/5xx/429, latência, sessões, Auth, número de vagas, filas, integridade da biblioteca e recursos públicos; comparar a versão publicada à referência validada. Registrar decisão e momento de início.

## 3. Se algo falhar

1. Parar novas ativações; desabilitar somente o recurso defeituoso de forma coordenada pelas flags e configuração privada. Não desabilitar segurança globalmente nem apagar reservas. Se o cadastro estiver falhando, preservar navegação e contas existentes; pausa de novos cadastros é preferível a liberar uma via de bypass sem aprovação.
2. Se for incidente de aplicativo, confirmar a versão anterior imediatamente elegível no dashboard, compatibilidade com banco atual e autorização do rollback. No Hobby só há uma versão anterior; rollback de Vercel não desfaz SQL, Storage, Auth ou mudanças de dados, e recupera o build/ambiente antigo, não variáveis recém-alteradas. Se o build antigo tiver vulnerabilidades conhecidas, limitar exposição e preparar correção adiante em vez de tratar o rollback como solução de segurança.
3. Não executar rollback de banco destrutivo. Para flags, privilégios e funções, preferir correção compatível para a frente, ensaiada na QA. Restaurar backup somente após aprovação explícita, avaliação das escritas recentes, plano de reconciliação e validação em destino isolado; a restauração pode perder dados criados após a cópia.
4. Verificar o domínio efetivo depois de qualquer promoção/rollback; checar que as contas existentes, sessões, obras, arquivos e permissões funcionam, monitorar erros, e registrar o resultado. Reverter uma implantação não significa que a operação de banco foi revertida.

## Situação desta tarefa

Procedimento escrito e inventário da implantação atual confirmado. Nenhum backup contendo dados reais foi obtido: falta conexão de dump autorizada e destino protegido, além de ensaio de restauração completo. Nenhuma ação de promoção ou rollback foi executada. O hotfix de dependências foi criado como commit candidato `c28fe92764109fcfa876c5dc8fe8f96a455da67c` sobre a base exata de produção; nenhum ref foi movido, e `main` continua intacta. Não representa release publicada.

### Hotfix mínimo (candidato, não publicado)

O candidato altera somente o manifesto npm (quatro versões corrigidas), lockfile novo e a rota de imagem social da obra (um texto renderizado como único nó e forma geométrica para o logotipo). A versão original de produção não tinha lockfile. Auditoria npm completa sem avisos conhecidos; TypeScript e build passaram. Em cópia exata do commit de produção, 21 verificações locais com backend fictício passaram: dez páginas HTTP, PNG social válido, importação TXT/HTML/DOCX e rejeição de importação anônima. A branch de segurança com as correções incrementais também passou nas mesmas 21 verificações. A primeira rodada revelou incompatibilidade da imagem social e busca de fonte de decoração; ambas foram resolvidas no candidato. O novo build ainda não foi implantado em Vercel nem testado com o Auth real; preparar prévia isolada específica antes de promover ou atualizar `main`. Não misturar com as 38 migrations QA.

## Ensaio local de backup e restauração lógica

24/12/2026: utilitários oficiais PostgreSQL 17.12 (pacote Debian autenticado pelo APT), executados sem instalação de sistema contra a instância PostgreSQL 17.12 descartável. As 48 migrações criaram o esquema e as fixtures locais de Auth/Storage/Cron. Foram adicionados apenas usuários fictícios, capítulos público/privado, listas e associações, denúncia, registro de aceite e reserva de fila. As flags foram desligadas antes da cópia.

- `pg_dump --format=custom` gerou arquivo de 847.982 bytes; SHA-256 computado; tempo local 98 ms.
- `pg_restore --exit-on-error --single-transaction` restaurou em outro banco vazio da mesma instância local, sem sobrescrever a origem; 233 ms.
- 107 verificações: contagem e digest ordenado dos dados das 79 tabelas do fixture, 168 políticas de todos os esquemas (157 em public), metadados RLS, grants críticos, fila/aceite desligados, visibilidade anônima e do dono, associações das listas, resolução auditada de denúncia restaurada e preservação da denúncia original.
- Três expressões de política de séries/coleções/prateleiras foram decompiladas pelo PostgreSQL com conversões explícitas equivalentes de array varchar para text após restauração. A comparação permite somente essa equivalência específica; os demais predicados e metadados devem coincidir. Os testes revalidam o acesso aos três tipos de lista.
- O arquivo e a instância fictícia foram descartados. Não há dump de produção, arquivos reais do Storage, backup de credenciais, configuração externa do Auth ou simulação do pg_cron real nesta prova.

Reprodução exclusivamente local, usando binários oficiais do cliente PostgreSQL 17:

```sh
NOVA_PG_CLIENT_BIN=/caminho/para/bin node scripts/nova-native-qa/backup-restore.mjs
```

O ensaio reduz o risco operacional, mas não substitui a cópia real autorizada em destino privado, verificação de integridade, restauração isolada do backup real e reconciliação de novos dados após a cópia. A tarefa de backup passa de pendente para parcial. A produção não foi consultada nem alterada para este ensaio.

### Ensaio atualizado — 25/12 01h12 MT
- Aplicadas todas as 81 migrações em PostgreSQL 17 descartável com fixtures de Auth, Storage e cron. Backup lógico via pg_dump oficial para arquivo temporário, restore em banco novo, transação única e erro fatal; sem sobrescrever a origem.
- 93 tabelas, 178 políticas, 356 funções com privilégios efetivos, 98 relações e 10 schemas com grants comparados entre origem e restaurado. Foram incluídos os novos schemas privados de perfil e capas, tombstones de mídia fictícios e denúncia fictícia. Linhas, checksums, RLS, metadados de funções e privilégios anon/authenticated/service_role conferidos; as políticas de mídia privada continuam inacessíveis.
- 1.044.356 bytes, dump 170 ms, restore 275 ms, 128 verificações. Validação alterou somente a cópia restaurada; a origem permaneceu intacta. O arquivo sintético foi removido ao final do ensaio.
- Não inclui bytes reais de Storage, contas/credenciais hospedadas ou backup de produção. Backup real e restauração protegida continuam como gate antes de qualquer migração de produção, sujeitos à autorização e custódia apropriadas; tempo de restauração real depende do tamanho e infraestrutura.

## Hosted release gate checkpoint — 25/12/2026, 15h53 MT

**QA result (not production):** commit `c1e312c898beb699f2bec951fae9a6c34d793c96` is READY in Vercel Preview. The dedicated database was confirmed active and isolated. The owner provided the QA credential through the official Vercel panel; its scope was corrected to Preview on `nova-edges-security`, with no secret revealed or reused in production. A server-side configuration guard restricts its use to the exact QA project and preview branch (58 isolated checks plus Node 22 build and TypeScript passed).

- All 83 ordered source migrations were applied/checked in the isolated QA; the hosted migration ledger has 22 grouped entries. Real browser signup with exclusively synthetic identity, fictional terms, immediate login, and completion/release of one queue reservation passed. Database verification confirmed exactly one matching created account and recorded consent, and zero active reservations for that account.
- Hosted reader: explored a fictitious book, saved it in the bookshelf, gave kudos, marked as reading, posted a fictitious comment, and saved an explicitly public offline copy. The database confirmed the bookmark, kudos, reading state and comment. Physical airplane-mode navigation is still unverified.
- Hosted writer: created a fictitious draft, edited/saved two chapters, reloaded and reopened both, completed the four-stage publish wizard using the existing QA fandom and tag, and read both published chapters. The database confirmed one owned published work with two published chapters. The hosted FAQ search without accents and official help links also worked.

### Production inventory (read-only)

- The owner-triggered production redeployment at 15h41 used the unchanged baseline `5d736e7cfd4176cd9de73c1f0d77099e824d6f61`. No new application code or migration was released. A newly added, unused QA secret setting was moved out of production configuration; the prior production credential remained unchanged. The next production build must be made from `main` with checked production-only variables, not from the QA deployment or its historical build environment.
- GitHub comparison: development is 197 commits ahead, 0 behind at this checkpoint. The production migration ledger has 24 entries, of which 20 match the 83 source migration filenames. **63 source migrations are not recorded in production.** Four historical production-only NovaLink migrations remain in the ledger; do not delete, replay or assume equivalence with grouped QA ledger entries. Review the exact ordered source files against the production schema metadata before any real migration; no blanket replay or automatic schema reset.

### Gates remaining before release

1. Obtain and validate a private owner-controlled production backup including Auth/database and a separate Storage-object backup; rehearse restoration without copying real records to synthetic QA. Confirm the previous eligible deployment and SQL compatibility, including the four historical migrations.
2. Reconcile the 63 pending source files with production metadata and stage compatible migration batches with documented stop/rollback checks. No production writes without separate explicit approval.
3. Finish normal hosted regressions, free-plan capacity evaluation using controlled synthetic local tests and provider quotas; do not assert 300 simultaneous registrations on hosted infrastructure. QA capacity of one was intentionally used for the functional signup fixture. Restore the QA-only test flags to a safe default after functional validation.
4. Review the actual legal documents, responsible contact, age and recovery settings before activating registration changes; payments remain a disabled beta. Complete final mobile/device tests, optional banner/emoji work separately.
5. At release, deploy approved changes from the production branch using the production database/settings, with the unvalidated features disabled; verify the public URL and normal user flows. Confirm separately before changing production.

This is a release-readiness checkpoint, not a production publication or a claim that all checklist items are complete. Additional contracted cost: R$0.

### Compatibility review — 25/12/2026, 16h10 MT (read-only production investigation)

Production schema metadata confirms 71 public tables, 612 public columns, 167 public policies, eight Storage policies and one Auth trigger. This is a different baseline from a newly created empty QA database. Four historic NovaLink migrations are present in the production ledger, but their source files are absent even in the archived NovaLink branches. Preserve the existing ledger and export the historical statements as part of the owner's private backup; do not infer or reconstruct missing statements from names or reset the database.

Separate the 63 pending source migrations into controlled batches: #21–25 queue foundation (disabled); #26 owner/admin identity check; #27–32 auth/permissions; #33–41 Legal/media/queue controls; #42–45 poll/draft/contribution data integrity; #46–53 statistics/search/social/library; #54–62 ads/support/posts/Writer; #63–71 cover/profile/media; #72–83 shelves/appearance/social/discovery/library. Before each batch verify compatibility, existing owner identity, any new foreign-key/check constraints, and rollback/forward-fix approach. On validation failure do not force migration or erase legacy data.

Two confirmed old-app/new-schema compatibility differences need a coordinated transition: the old sponsored-card uses the retired `track_ad_event` RPC (new app sends a server-mediated metrics event); old follower-only posts use public media whereas the new schema requires protected media. Keep the new grants and privacy protections; do not revive obsolete direct writes. A safe temporary bridge can preserve browsing and text posts and suspend these old-media/old-metric behaviors with clear refresh guidance. Validate both app versions on disposable synthetic data before production. Review any stale-upload orphans separately with backup and owner approval, not unconditional deletion. No production rollback candidate was returned by the Vercel read-only eligibility check; confirm the actual immediately preceding eligible deployment before rollout rather than assume eligibility. Database/Storage/Auth restores are separate from a Vercel build rollback.

Status: **NO-GO for full production migration until the private backup/restore, baseline reconciliation and compatibility rehearsals pass.** The protected QA remains functional; free-plan cost R$0. No production data, credentials or schema were changed during this review.

A reviewable bridge candidate is preserved at `docs/release/legacy-client-bridge.patch`. It is **for the exact old production base** `5d736e7cfd4176cd9de73c1f0d77099e824d6f61`, not to be applied to the current branch. It suspends the retired sponsored-card metric RPC without hiding the ad; prevents followers-only public image staging at selection, publish and upload layers and gives clear refresh/remove-image guidance while preserving text, polls and public images. Earlier source blobs were independently matched. SWC compilation and rendered component mock checks passed (46/46, synthetic, no network); full isolated old-app build/browser compatibility and release coordination remain pending. This does not update tabs that already loaded old JavaScript and is not a production rollback. Do not ship until those gates and owner review pass.

Current free-plan constraints checked on 25 December: Supabase Free includes 500 MB DB, shared compute, 500 MB RAM, 50,000 monthly active users and 200 peak Realtime connections; these are distinct from concurrent signup capacity. Vercel Hobby is limited to personal/noncommercial use; do not activate paid books, platform commissions, real ads or other commercial features on this plan. Keep monetization preview-only until a permitted hosting/payment arrangement is separately approved. Vercel's fair-use rules also do not permit unauthorized hosted load testing or penetration testing; continue controlled local synthetic capacity simulations, not saturation tests against hosted infrastructure. Official references: https://supabase.com/pricing ; https://supabase.com/docs/guides/auth/rate-limits ; https://vercel.com/legal/terms ; https://vercel.com/docs/limits/fair-use-guidelines .
