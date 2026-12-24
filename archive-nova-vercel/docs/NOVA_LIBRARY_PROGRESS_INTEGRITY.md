# Nova Edges / Reader Pro — integridade do histórico e do progresso

Testado em PostgreSQL descartável com perfis fictícios. Não aplicado ao QA
hospedado ou à produção.

## Defeitos reproduzidos
- Finalizar 98% do primeiro capítulo de uma obra com vários capítulos marcava
  a obra como concluída na biblioteca.
- Histórico e progresso continuavam oferecendo o identificador do último
  capítulo depois que ele virava rascunho; o RPC de progresso também devolvia
  posição de uma obra tornada privada.
- O título privado já estava protegido pela revisão anterior da view de obras.
  Não confundimos a exposição do ponteiro com vazamento de título.

## Correções
- O histórico e a biblioteca usam políticas de visibilidade atuais; os RPCs de
  leitura passam a executar com direitos do leitor, mantendo proteção contra
  dados de terceiros. Uma obra indisponível é ocultada, sem apagar o histórico
  nem a nota pessoal armazenada.
- Apenas os RPCs existentes podem gravar o histórico; capítulos inéditos e
  de outra obra não podem virar destino de progresso. A troca de capítulo
  zera a posição antiga; reabrir o mesmo mantém o ponto salvo.
- A conclusão automática exige o fim do último capítulo publicado de uma obra
  marcada como completa. Obras em andamento não viram concluídas automaticamente.
  Favoritos e estados manuais existentes são preservados; dados antigos não
  são reclassificados silenciosamente.
- Valores numéricos inválidos são descartados sem modificar a posição.
- O percentual recebido e exibido continua representando o capítulo atual,
  não uma estimativa de toda a obra. O restante da experiência de retomada
  e troca rápida de capítulo precisa de testes de navegador e integração real.

## Validação
53 migrações passam em sequência e em lote, 67 tabelas públicas,
160 políticas públicas, nenhuma tabela pública sem RLS. Fixture local reproduz
os defeitos; regressão verifica conclusão, próxima página, favoritos, rascunho,
valor inválido, leitura direta, histórico oculto, preservação de saves e obra
em andamento. Dados fictícios revertidos. Aplicar ao QA somente após autorização,
testar o fluxo real e garantir rollback. Não modificar produção nesta etapa.
