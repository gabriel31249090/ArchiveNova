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

## Rampa adicional — 300 cadastros Auth reais locais, rede compartilhada

Na primeira tentativa, o limite de identidade por rede (180 novas identidades/minuto) respondeu HTTP 429, como projetado, e o teste parou. Isso é relevante para visitantes atrás do mesmo roteador/NAT. O limite não foi aumentado, manipulado ou desativado. O runner foi corrigido para verificar ausência de cookies de reserva na resposta 429, conferir Retry-After de 60 segundos e repetir somente as solicitações recusadas depois da espera real. As reservas já recebidas permanecem intactas.

Segunda execução (300 contas fictícias em 38 lotes, no máximo 8 ativos; GoTrue oficial + Next compilado + PostgreSQL descartável): 300 cadastros e logins válidos, pico amostrado de 8, 7 solicitações inicialmente limitadas (todas recuperadas), espera real de 60.010 ms, p95 cadastro 151 ms, login 99 ms, 76 leituras públicas concorrentes (p95 31 ms), total 69.814 ms. 2.097 verificações da rampa, 2.252 incluindo regressões anteriores. Zero e-mails externos, nenhuma falha final. As latências de cadastro/login excluem a espera da fila; o tempo total a inclui. Não se trata de 300 usuários simultâneos nem de um teste do provedor hospedado.

A proteção prevê atraso para redes compartilhadas, não perda da vaga de um usuário que já recebeu cookie. O resultado não estabelece que 300 pessoas no mesmo NAT serão admitidas em um único minuto, nem que os serviços gratuitos suportam 3.000 logins simultâneos.

Reprodução local, sem credenciais reais:
```sh
GOTRUE_QA_BINARY=/caminho/para/auth node scripts/nova-native-qa/gotrue-real.mjs --signup-ramp-300
```

Complemento de interface: 26 verificações adicionais em Chromium (390 e 1280 pixels) usando API simulada e relógio virtual do navegador: aguarda os 60 segundos indicados antes de repetir, recupera posição, não envia senha ao polling, não grava credenciais na sessão, e cancelar impede nova tentativa. As 36 regressões anteriores da interface da fila também passaram. Isso não altera o tempo real do aplicativo.

## Rampa de 3.000 logins positivos — Auth real local

O runner `--login-ramp-3000` cria 300 contas fictícias descartáveis pelo fluxo real de cadastro e, somente depois, executa dez logins válidos por conta em 190 lotes, com até 16 solicitações de login por vez. As senhas aleatórias ficam em memória do fixture, não são registradas nem gravadas na fila. O Auth oficial, o banco e o aplicativo ficam no loopback; nenhuma tentativa é dirigida ao serviço hospedado. O limite de autenticação existente não foi desativado. As contas e as novas sessões são destruídas com o banco descartável.

Resultado: **3.000/3.000 logins válidos**, p95 169 ms, tempo total 32.242 ms, 10 leituras públicas simultâneas aos lotes (p95 22 ms), 9.025 verificações adicionais e 11.277 no runner completo. Identidade de cada usuário, 3.000 sessões novas, número de contas e de tickets inalterado durante os logins e nenhuma mensagem externa foram verificados. Não houve falha final.

A criação prévia das 300 contas também passou novamente (p95 cadastro 146 ms, login imediato 96 ms; sete solicitações da fila inicialmente limitadas e recuperadas após a espera real de um minuto). Os números medem a bancada, não a capacidade de produção; 3.000 solicitações simultâneas ainda não foram testadas. A tarefa de 3.000 logins avança de pendente para parcial, sem aprovação de capacidade de hospedagem.

```sh
GOTRUE_QA_BINARY=/caminho/para/auth node scripts/nova-native-qa/gotrue-real.mjs --login-ramp-3000
```

## Rampa concorrente de login e comportamento sob sobrecarga (24/12, 10h)

Uma rampa adicional de autenticação positiva tentou lotes de 16, 32, 64 e 100
pedidos de login no GoTrue local, com as mesmas 300 contas fictícias e limites
do provedor inalterados. A primeira tentativa atingiu o limite de conexões do
PostgreSQL descartável durante a etapa de 100 pedidos: erro HTTP 500 e log
`too many clients already`. O teste foi interrompido; não é aprovação de 100.
O runner agora registra cada rodada, aguarda os pedidos em curso e interrompe
novos lotes ao detectar falhas, sem tentar novamente automaticamente.

Uma execução separada confirmou **3.000/3.000 logins**, com lotes de 16, 32 e
64 pedidos. Sete rodadas de 300 pedidos ocorreram com lotes de até 64 (2.100
logins nessa etapa). O p95 por rodada de 64 variou de 579–647 ms; p95 global
616 ms, 29.722 ms no total, 10 leituras públicas com p95 41 ms, 9.025
verificações adicionais e 11.277 no runner completo. As 300 contas e 3.000
sessões, identidades, contagem dos tickets e ausência de e-mails externos
foram conferidas. A criação das contas permaneceu limitada a oito por lote
e respeitou a espera real de 60 segundos para sete pedidos inicialmente
limitados.

O limite observado distingue demanda concorrente no cliente de conexões
internas do serviço. O teste não estabelece capacidade na Supabase Free,
não significa 3.000 logins concorrentes, e não altera a configuração real de
autenticação nem coloca usuários existentes em fila.

```sh
GOTRUE_QA_BINARY=/caminho/para/auth node scripts/nova-native-qa/gotrue-real.mjs --login-ramp-64
```

Foi acrescentado um intervalo exclusivamente na interface após erro de
sobrecarga: 10 segundos para erro 5xx/conexão e 60 para resposta de limite
429. O botão reabilita sozinho, sem reenviar a senha, sem registro de
credenciais, sem fila para logins normais. A mensagem é genérica e não
divulga detalhes do provedor. É uma mitigação de cliques/reenvios acidentais,
não um limite distribuído nem substituto para a capacidade do Auth hospedado.
