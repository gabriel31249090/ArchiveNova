# Consultas públicas: estatísticas e fandoms ativos

## Mudanças

- `platform_stats`: contagem e soma de palavras das obras elegíveis em uma
  agregação, não duas. O cálculo dos fandoms distintos continua separado.
- `active_fandoms`: contagem simples por grupo, pois a chave primária
  (work_id, fandom_id) e as chaves dos joins já garantem unicidade.
- Mesma assinatura, privilégios, filtros, ordenação, paginação/limite,
  formato e semântica dos contadores preexistentes. Nenhum novo índice,
  tabela, cache, dado permanente ou permissão adicionada. Não altera
  regras de moderação/idade ou o acesso a obras.

## Comparação real, PostgreSQL local 17.12

Fixture descartável com 12.000 obras, 80 fandoms e 36.000 associações
(inclui rascunhos, privadas, registradas e apagadas). As funções legadas
vieram da própria definição no banco local antes da nova migração.
9 amostras alternadas por função, depois de aquecimento.

| Consulta | Antes, mediana | Depois, mediana | Plano EXPLAIN ANALYZE |
|---|---:|---:|---|
| platform_stats | 6,73 ms | 6,17 ms | 3→2 scans da tabela works; 1265→932 shared hit blocks |
| active_fandoms | 18,86 ms | 7,94 ms | 2→1 sorts; mesmos 599 shared hit blocks |

57 verificações: igualdade exata das respostas legado/novo, banco vazio,
limites, anônimo/autenticado, fixture completa e alteração de visibilidade,
totais explícitos e permissões. As 46 migrações locais passaram tanto
sequencialmente quanto agrupadas; regressões de autorização e fila passaram.

Reproduzir localmente: `node scripts/nova-native-qa/stats-performance.mjs`.
O banco de teste é criado em diretório temporário com dados sintéticos
e destruído ao final; nenhuma conexão à hospedagem.

O ganho é específico deste fixture e do plano observado. Ainda falta
perfil mais abrangente de busca, recomendações, índices e cotas do
Supabase e validação com dados sintéticos no QA hospedado. Não representa
desempenho de produção nem capacidade de cadastro. A nova migração não
foi aplicada ao QA hospedado nem à produção.
