# Nova Edges — revisão de privilégios de tabelas (QA)

A inspeção de metadados do banco QA verificou as tabelas públicas com RLS e confrontou privilégios de SELECT, INSERT, UPDATE e DELETE com as políticas correspondentes para anon e authenticated. Não leu registros de usuários. Encontrou 63 permissões redundantes: 45 de anon (14 tabelas) e 18 de authenticated (11 tabelas), sem política que autorizasse a ação. Elas eram negadas por RLS antes, portanto não representam 63 vazamentos; revogá-las reduz a superfície e previne regressões de permissões padrão.

- Anon: removeu permissões sem política em dados de leitura privada, rascunhos, histórico de capítulos, preferências, chamados privados, eventos de limite. Manteve SELECT de estantes e itens públicos, obras, capítulos, metadados e perfis conforme as políticas existentes; retirou apenas escritas anon sem política.
- Authenticated: removeu permissões sem política em versões/hits de capítulos, colaboradores, reviews, pedidos, comentários, votos, kudos e relatórios. As ações autorizadas continuam com suas permissões existentes; RPCs SECURITY DEFINER e serviço não tiveram grants alterados por esta etapa.

## Evidência

- 38 migrations aplicadas a schema PostgreSQL nativo, separadamente e em lote. Foram testadas 62 asserções para anon (45 revogadas, dez leituras públicas e sete grupos de acesso autenticado preservados) e 33 para authenticated (18 revogadas, 15 operações que continuam autorizadas), por rodada.
- As mesmas verificações de metadados passaram no QA hospedado. A consulta confirmou zero privilégios de tabela RLS sem política correspondente para os dois papéis. A auditoria não mudou nenhum registro de conteúdo.
- O total QA continua 67 tabelas públicas e 157 políticas, nenhuma tabela pública sem RLS; não confundir com revisão individual completa das 167 políticas de produção. Há políticas/visões/RPCs com acesso público intencional e várias funções privilegiadas ainda a revisar. A presença de política não prova correção, isolamento ou ausência de vazamento; testes de autorização por recurso continuam obrigatórios.
- Nenhuma alteração em produção.
