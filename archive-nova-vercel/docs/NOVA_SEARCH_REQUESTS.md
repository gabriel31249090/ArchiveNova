# Nova Edges — consultas redundantes e concorrência da busca

A rota de exploração atual iniciava uma busca vazia antes de ler parâmetros da URL. A rota de login/cadastro, que usa a interface anterior de exploração, também carregava a lista de destaques invisível a cada alteração de busca ou página. Em ambas, uma resposta antiga e lenta conseguia substituir resultados de uma busca mais recente.

Otimização: aguardar os filtros iniciais da URL e a identidade inicial na exploração atual; cancelar requisições de resultados/sugestões superadas; não carregar destaques fora da tela inicial na interface anterior; separar efeitos de biblioteca/histórico e resultados; limpar resultados, favoritos, histórico e buscas salvas quando a identidade muda, ignorando retornos obsoletos. Não colocamos dados da sessão em cache compartilhado. O cancelamento evita aplicação da resposta antiga, mas nem sempre impede execução de SQL já iniciada no servidor.

## Medição antes/depois
Mesma compilação/configuração sintética, Chromium e mock local de PostgREST, sequência de abertura, busca antiga artificialmente atrasada, nova busca e avanço de página. O código anterior foi restaurado temporariamente de seu commit exato, observado e substituído pela versão corrigida.

| Rota | Requests iniciais antes → depois | Requests de busca totais antes → depois | Resposta antiga visível antes → depois |
|---|---:|---:|---|
| Exploração na rota de entrada/cadastro | 2 → 1 | 8 → 4 | Sim → não |
| Exploração atual com query na URL | 2 → 1 | 5 → 4 | Sim → não |

Redução de 50% e 20% das chamadas de busca nas sequências testadas; outras rotas e consumo real de banda ainda não medidos. 15 verificações Chromium pós-correção (7/8) e 36 regressões do cadastro/fila; compilação e TypeScript passaram. Nenhuma requisição à produção ou conta real.
