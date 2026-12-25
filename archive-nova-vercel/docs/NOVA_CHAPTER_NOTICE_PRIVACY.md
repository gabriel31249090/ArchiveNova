# Nova Edges — privacidade dos avisos de capítulos

Implementação e teste em banco PostgreSQL local isolado, sem contas reais.
Antes, uma assinatura antiga ou inválida podia receber título de obra/capítulo
mesmo depois de a obra se tornar privada. O feed de notificações usa privilégios
elevados e não reavaliava a visibilidade atual.

## Correções
- Assinaturas novas entram somente pelo RPC já utilizado pelo leitor.
- O gatilho de publicação seleciona apenas leitores ativos, obras acessíveis,
  capítulos publicados, classificação permitida quando a guarda etária está
  ativa, e ausência de bloqueio nos dois sentidos. A seleção de destinatários
  é feita em uma consulta, sem chamadas individuais da aplicação.
- Avisos antigos permanecem armazenados, mas ficam invisíveis no feed e na
  leitura direta assim que a obra/capítulo deixa de atender aos critérios.
  O contador de não lidos e as operações de marcação seguem a mesma regra.
- Convites de colaboração e outros tipos não são alterados por esta migração.
- Índices atendem a seleção de assinantes por obra e a leitura dos alertas.
  O identificador de capítulo é validado antes de conversão; registros antigos
  malformados não causam erros de leitura.

## Testes
- Defeito original reproduzido com perfis fictícios e transação revertida.
- Testes de assinatura válida, assinatura direta proibida, publicação pública,
  obra privada, histórico, contagem de não lidos, marcação, convite, retirada
  de publicação, bloqueio, guarda etária e payload inválido.
- 52 migrações testadas individualmente e em lote; 67 tabelas públicas,
  157 políticas públicas e nenhuma tabela pública sem RLS. TypeScript passou.
- Nenhuma afirmação de desempenho real hospedado. Testar pelo PostgREST/Auth
  no QA gratuito com dados sintéticos antes de liberar na produção.

## Implantação
Aplicar após as migrações sociais anteriores no QA aprovado e executar o
fixture em transação revertida. Não remover histórico. Backup, teste de interface
e rollback revisado são necessários antes de produção.
