# Busca SQL: análise e otimização local

A função `search_works` procurava texto em vetores de fandoms e tags
montados e ordenados para cada obra candidata. Em testes locais de texto,
isso era muito mais caro que uma página inicial sem filtro.

## Solução submetida à validação

- Resolver primeiro quais IDs da taxonomia correspondem ao mesmo padrão
  textual (incluindo o comportamento anterior de LIKE/ILIKE).
- Testar existência da associação por IDs e índices existentes, mantendo
  RLS, a view security_invoker e a assinatura da RPC.
- Gerar os vetores finais somente para apresentação pela view existente.
  Não há novos privilégios, cache global, índice ou alteração na conta.
- Preservar a semântica da pesquisa, filtros, ordenação e flags pessoais.

Versão alternativa rejeitada: trocar somente os vetores para JOINs EXISTS
teve igualdade dos resultados, mas perdeu desempenho (título ~706→1123ms,
fandom ~902→1487ms). Essa alternativa não vai ao repositório.

## Comparação local nativa, PostgreSQL 17.12

4.000 obras fictícias, 80 fandoms, 80 tags, 24.000 associações;
3 medições alternadas por variante, mediana. Nenhum dado real.

| Pesquisa | Antes | Depois |
|---|---:|---:|
| Sem filtro | 218,70 ms | 218,11 ms |
| Título | 717,51 ms | 219,25 ms |
| Fandom | 897,61 ms | 228,99 ms |
| Tag | 891,28 ms | 236,48 ms |
| Sem correspondência | 874,91 ms | 220,81 ms |

A redução observada no fixture para consultas de texto é de 69–75%.
Não é medida da latência real do site. Ainda é necessário verificar
taxonomias muito grandes, padrões muito amplos, carga concorrente,
funções de recomendações e ambiente hospedado. A migração mantém o
gate de idade e as políticas; não altera configuração/produção.

Reproduzir: `node scripts/nova-native-qa/search-performance.mjs`.
O banco local é criado e removido pelo próprio teste.

## Repetição com EXPLAIN ANALYZE e verificações adicionais

117 verificações passaram: igualdade integral da resposta entre versões,
anônimo e autenticado, favoritos/kudos pessoais, guarda etária ligada e
desligada, autor suspenso, filtros, wildcard, recorte e ordenação. A função
continua invoker e os grants de execução continuam os mesmos. Todas as
47 migrações locais passaram em execuções sequencial e agrupada, inclusive
22 regressões de SQL/IDOR/RLS por execução.

| Pesquisa | Blocos compartilhados antes | Depois |
|---|---:|---:|
| Sem filtro | 47.593 | 47.585 |
| Título | 157.267 | 47.589 |
| Fandom | 196.827 | 53.826 |
| Tag | 199.349 | 53.912 |
| Sem correspondência | 197.987 | 46.225 |

A segunda execução também repetiu a melhoria de latência de texto;
home não teve alteração material. Blocos compartilhados são acessos
à cache do PostgreSQL, não bytes de tráfego nem economia de cobrança.
O novo SQL está somente na branch, não aplicado ao QA remoto ou produção.
