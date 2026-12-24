# Nova Legal — solicitação de exclusão e inventário de dados

**Etapa inicial implementada, desativada por padrão.** A interface permite que uma conta autenticada solicite análise de exclusão, confirme a intenção, consulte o estado e cancele antes da análise. Nenhuma conta, obra, dado ou sessão é removida ao fazer a solicitação. O processo final de exclusão não está disponível até a revisão jurídica, inventário e verificação de identidade.

## Inventário da estrutura QA

A inspeção de metadados do PostgreSQL encontrou 72 relações diretas com `auth.users` e `public.profiles`: 51 CASCADE, 19 SET NULL, 2 RESTRICT. O bloqueio de `public.works.creator_id` protege obras e a restrição de `nova_security.protected_admins.profile_id` protege o administrador principal; apagar Auth de forma direta pode falhar ou eliminar registros sem análise. Nunca remover essas restrições para forçar exclusão.

- Dados de conta: identidade, sessões, autenticação, preferências de perfil, pseudônimos e aceite legal.
- Conteúdo: obras, capítulos e versões, rascunhos, comentários, coleções, séries e avaliações de colaboração; exportar obras antes de considerar as consequências sobre coautores.
- Dados sociais: posts, comentários, interações, bloqueios, assinaturas, favoritos, histórico e notificações.
- Operação e segurança: denúncias, NovaCare, logs de auditoria, rate limits e moderação; decidir retenção e pseudonimização conforme a finalidade legal, sem conservar indefinidamente por padrão.
- Storage QA: `avatars` (5 MiB de limite), `post-media` (10 MiB), `work-covers` (8 MiB); os três buckets são públicos. Revisar objetos vinculados à conta, URLs cacheadas, permissões e remoção via API Storage antes de excluir o Auth. Arquivos externos por URL não são controlados pelo Archive Nova.
- Dados locais no navegador, caches e backups também exigem tratamento separado. O exportador existente oferece arquivos por obra, não um pacote completo de dados pessoais.

## Fluxo implementado

- `/settings/privacy` e link de perfil só existem com flag `NOVA_PRIVACY_REQUESTS_ENABLED=true` no servidor.
- API exige sessão verificada, pedido da própria origem, JSON limitado e confirmação explícita; nenhuma identidade de conta é aceita do corpo da requisição.
- SQL em schema privado, RLS e grants mínimos. Estado vem do servidor e registros repetidos não criam múltiplas solicitações. Lista administrativa restrita a ADMIN; moderadores e leitores não têm acesso. Não há API de exclusão efetiva ou processamento automático.
- A migração deixa `deletion_requests_enabled=false`; prévia Vercel isolada também falha no build se a flag de privacidade ou reaceite for habilitada prematuramente.

## Evidência

34 migrações em PostgreSQL nativo sequencial e em lote; 19 verificações SQL por rodada, sem retenção de fixtures. 155 verificações cumulativas em GoTrue real local + Next + PostgreSQL, incluindo 12 novas verificações de solicitação de exclusão. 17 verificações Chromium para tela responsiva e confirmação/cancelamento, usando API fictícia. TypeScript e build passaram. As 19 verificações SQL também passaram no banco QA hospedado; contagem final de usuários e solicitações igual a zero, flag desativada. Sem alteração de produção.

## Pendente antes de lançamento

1. Confirmar controlador e canal de privacidade que possa ser utilizado sem login, inclusive para contas suspensas.
2. Definir prazos, identidade do titular e procedimento para exportar todos os dados, não apenas obras; decidir destino de conteúdo coautorado e registros obrigatórios.
3. Criar painel administrativo para responder ao pedido, auditoria de transições, cancelamento durante análise, procedimento de exclusão/anônimização com prévia e autorização do titular.
4. Implementar job idempotente e seguro para Storage, conteúdo, Auth, caches e backups com recuperação em caso de falha; ensaiar exclusivamente com contas fictícias e revisão jurídica.
5. Testar Auth hospedado em QA e aprovar antes de ativar flags. Não executar exclusão real, nem prometer eliminação completa nesta etapa.
