# Nova Queue — rampa local de concorrência

24/12/2026: seis bancos PostgreSQL 17.12 descartáveis separados, com 32 conexões do pool, autenticador reduzido (tabela de teste), nove migrações da fila até o controlador adaptativo desativado. Sem chamadas HTTP/Supabase reais, sem dados de usuários. Cada nível começa do zero. Capacidade configurada de 300; os testes verificam FIFO inicial, cap observado, integridade de cada lote, claims concorrentes, replay, liberação, expiração e preservação de uma conta fictícia preexistente.

| Solicitações sintéticas | Admitidas inicialmente | Aguardando | Lotes | Pico ativo observado | p50 inicial (ms) | p95 inicial (ms) | Tempo total (ms) | Verificações |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 100 | 0 | 1 | 100 | 120 | 153 | 225 | 225 |
| 300 | 300 | 0 | 1 | 300 | 150 | 216 | 350 | 625 |
| 500 | 300 | 200 | 2 | 300 | 196 | 283 | 592 | 1043 |
| 1000 | 300 | 700 | 4 | 300 | 281 | 467 | 1105 | 2079 |
| 2000 | 300 | 1700 | 7 | 300 | 541 | 1079 | 2607 | 4133 |
| 3000 | 300 | 2700 | 10 | 300 | 796 | 1865 | 4498 | 6187 |


Nenhuma verificação falhou. O último lote pode ser menor que 300. A espera de polling é acelerada com timestamps locais; o tempo total NÃO é o tempo de cadastro de uma pessoa e as solicitações são operações SQL enfileiradas sobre 32 conexões, não 3.000 usuários HTTP simultâneos. Os testes de 100/300/500/1.000/2.000/3.000 cadastros permanecem parciais até exercitar Auth real e limites hospedados de forma autorizada; os 3.000 logins e navegação durante cadastro em massa também não estão comprovados.

Reprodução local:
```sh
for n in 100 300 500 1000 2000 3000; do
  npm --prefix scripts/nova-native-qa run test:concurrency -- "$n" || exit 1
done
```
O runner aceita exclusivamente esses seis tamanhos, usa loopback e encerra cada cluster. Nenhum site externo é alvo.

## Integração com o motor Auth real, local

Depois da rampa SQL, rodamos o GoTrue oficial v2.200.0 com todas as migrações da aplicação e Next compilado no loopback. O gateway RPC é um adaptador de teste local, não PostgREST hospedado. O fixture adicional `--signup-ramp` cria 100 contas descartáveis, em 13 lotes com até oito cadastros ativos, cada uma com senha aleatória, aceite atual e login imediato. Não envia e-mails externos. A cada lote, duas leituras HTTP públicas são iniciadas em paralelo, verificando resposta 200 e ausência de cookies da fila.

Resultado: 100 cadastros, 100 logins, pico amostrado de oito reservas, 26 leituras de / e /explore, p95 do cadastro 145 ms, login 90 ms, leitura pública 45 ms, total local 3.115 ms. 694 verificações adicionais passaram; 849 verificações incluindo todo o fluxo anterior de Auth/recovery/legal. Nenhuma conta real, credencial de produção ou servidor externo. O limite de oito foi deliberado para medir integração sem sobrecarregar o ambiente; não foi um teste de 100 cadastros simultâneos nem uma prova de capacidade hospedada. A leitura HTTP não cobre interações reais de navegador ou o carregamento de todos os recursos em paralelo.

Com Next já compilado para a origem de teste local:
```sh
GOTRUE_QA_BINARY=/caminho/para/auth node scripts/nova-native-qa/gotrue-real.mjs --signup-ramp
```
