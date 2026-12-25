# Nova Edges — integridade de seguidores, bloqueios e alertas

Status: implementado na branch de desenvolvimento; testado somente em PostgreSQL
local descartável. QA hospedado e produção não alterados.

## Correções
- A aplicação já usa os RPCs de seguir/deixar de seguir, bloquear/desbloquear
  e marcar alertas como lidos. As três tabelas passam a permitir apenas leitura
  própria aos clientes; mutações continuam pelos RPCs existentes.
- Seguir exige perfil ativo e ausência de bloqueio em ambas as direções.
  Seguir e bloquear serializam operações para o mesmo par de usuários, evitando
  que uma corrida recrie o vínculo após o bloqueio.
- Limite inicial de 30 novos acompanhamentos por minuto por autor da ação;
  deixar de seguir não consome cota. O bloqueio continua disponível.
- Repetir seguir/deixar de seguir não gera mais de um alerta ao mesmo destinatário
  em 24 horas. O histórico existente e a marcação de leitura são preservados.
- Bloqueio remove acompanhamentos nas duas direções, como no RPC original.

## Evidências locais
- Dois defeitos anteriores reproduzidos com dois perfis fictícios
  na reprodução, sem usar contas reais: bypass do bloqueio por escrita direta
  e criação de alerta pelo cliente.
- 51 migrações passam em execução sequencial e agrupada, 67 tabelas públicas,
  157 políticas públicas e nenhuma tabela pública sem RLS.
- Fixture verifica seguir, deixar de seguir, bloquear, desbloquear, autorização
  nas duas direções, alertas genuínos, marcação própria e proteção de alertas,
  limites e ausência de spam. Todas as mudanças são revertidas.
- Em cada modo de migração foram executadas 10 corridas reais entre duas sessões
  SQL com pares invertidos: nenhum acompanhamento coexistiu com bloqueio.
- A interface não foi alterada; o cliente continua usando os mesmos RPCs.
  O teste local não substitui testes de navegador com Auth/PostgREST hospedado.

## Implantação e reversão
Antes de aplicar novo SQL, verifique em leitura apenas se há vínculos antigos
incompatíveis com bloqueios. A migração aborta se encontrar algum; não apaga
dados históricos silenciosamente. A revisão deve ocorrer antes da implantação.
Aplicar primeiro ao QA gratuito após autorização, testar com fixture sintética
em transação e validar as telas de perfil/alertas. Preservar backup e grants
anteriores para rollback; reverter somente por migração revisada, pois restaurar
os grants antigos reabre as falhas. Nenhuma alteração na produção nesta etapa.

Referência: https://supabase.com/docs/guides/api/securing-your-api
