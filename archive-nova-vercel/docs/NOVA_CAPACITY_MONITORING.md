# Rotina de acompanhamento de capacidade (sem custo adicional)

O operador pode executar `scripts/nova-native-qa/capacity-snapshot.sql`
por uma conexão administrativa autorizada. Somente SELECT: não instala
extensões, não altera configurações, não redefine contadores, não lê
conteúdo de obras nem retorna e-mails, IPs, nomes de arquivos ou senhas.
Os valores de produção e QA são privados e não devem entrar no GitHub.

## Interpretar corretamente

- `pg_database_size` é uma estimativa física do banco. Compare com a
  cota de banco do plano vigente (500 MB no Free na avaliação atual),
  mas confirme o contador de cobrança no painel Supabase.
- `storage.known_size_bytes` é soma de metadados numéricos conhecidos.
  Se object_count excede known_size_objects, o resultado é incompleto.
  Confirme a cota de Storage e egress no painel; a soma não mede CDN.
- `connections_now` é uma fotografia de conexões do PostgreSQL, não
  número de pessoas no site nem a capacidade do pooler.
- Contadores de cache, temporários e deadlocks acumulam desde stats_reset.
  Compare deltas APENAS quando o reset for o mesmo; valores antigos
  isolados não provam incidente. Se houver aumento sustentado, investigar
  planos e categorias de consulta sem despejar SQL privado.
- Opcionalmente executar `capacity-query-categories.sql` se a extensão
  pg_stat_statements já estiver disponível. Dados são cumulativos e
  limitados por retenção/evicção; nomes detectados são classificação
  heurística, não identificação perfeita de todas as consultas.

## Limiares conservadores para a fase de lançamento

| Sinal | Procedimento |
|---|---|
| Banco ou Storage ≥80% da cota disponível | Confirmar no painel e avisar o responsável; não comprar plano |
| Conexões ≥80% do limite observado | Repetir uma leitura; investigar pool, latência e erros |
| Crescimento acelerado de temporários/deadlocks | Comparar períodos equivalentes e observar a taxa; não resetar |
| Fila mantendo reservas altas e p95 subindo | Reduzir admissões somente pelo procedimento aprovado e previamente testado |

A operação não promete capacidade de 3.000 logins. O painel Supabase
continua sendo referência para MAU, egress, armazenamento e quotas
mensais. A API de observabilidade detalhada da Vercel devolveu 402 no
Hobby; não se deve ativar Observability Plus nem contratar serviço.
Usar o painel de Usage do plano atual quando houver acesso e observar
ambiente/intervalo. Até confirmar contadores de faturamento, a tarefa
de monitoramento de limites permanece parcial.

Primeira leitura agregada do QA e produção realizada sem alterações,
com conexão autorizada. Valores operacionais ficam em registro privado.
