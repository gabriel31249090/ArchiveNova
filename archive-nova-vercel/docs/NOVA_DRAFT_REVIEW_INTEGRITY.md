# Nova Edges — comentários privados de revisão

Na revisão das políticas RLS, a regra de todos os comandos de comentários de rascunho permitia a um participante aceito alterar o texto/autor de outro comentário, inserir comentário com outra autoria e capítulo de outro rascunho, e apagar comentários. Três reproduções passaram no banco anterior descartável local; nenhuma tentativa foi feita no site real.

A aplicação já usa RPCs para comentar e resolver: a migração mantém leitura para participantes, inclusive Realtime, restringe alterações às funções existentes, associa o capítulo ao rascunho também por FK composta e impede impersonação direta. Quem já podia resolver/reabrir continua podendo, mas não pode substituir o texto/autoria ou excluir comentários pela tabela. O limite inicial de comentários é 12/min por conta e o de mudanças de status é 60/min; uma repetição do mesmo estado não altera timestamp nem consome quota. As funções verificam conta ativa antes de mutar. A migração deve parar se encontrar relacionamentos históricos inconsistentes; nenhum comentário antigo será apagado automaticamente.

Na interface, a revisão limpa manuscrito e feedback quando o retorno de acesso é nulo, erro, rascunho divergente ou sessão mudou. Ao voltar à aba/focar, revalida acesso antes de mostrar dados; respostas antigas não podem restaurar conteúdo depois de uma negação mais nova. A alteração preserva a revisão e a navegação. Não é revogação retroativa de conteúdo que o usuário já leu/copiu, nem garantia de remoção imediata em uma aba que permanece aberta sem nenhum evento de atualização.

**Testes:** 3 reproduções da versão anterior; 21 verificações SQL após correção, em 43 migrações ordenadas e agrupadas (67 tabelas, 157 políticas, nenhuma tabela pública sem RLS); 30 verificações Chromium em 390/1280, mock Auth/RPC local, incluindo corrida de resposta e negação após ação; 155 regressões de GoTrue real local, TypeScript e build.

A migração está escrita e testada localmente; não aplicada em produção ou no QA hospedado. O primeiro pedido de migração anterior (enquetes) aguarda autorização. Rever inconsistências históricas e backup antes de qualquer produção.
