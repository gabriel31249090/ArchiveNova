# Nova Queue — sala de espera de cadastro

## Escopo

A interface mantém a identidade visual existente e usa estados explícitos: verificando disponibilidade, aguardando, pausa administrativa, nova tentativa temporária e criação da conta. Posição e estimativa vêm dos dados retornados pela fila; não existe progresso artificial. O formulário de credenciais permanece em memória, oculto e inativo durante a espera; cancelar devolve o foco ao cadastro e permite navegar. Durante a criação, o fechamento fica indisponível até a resposta. O leitor de tela recebe o texto atualizado, e a posição visual não é anunciada duas vezes.

A mudança é exclusivamente de apresentação do cadastro: mesma API, intervalos, cookies, reserva e operação de cadastro. Nenhuma senha é adicionada ao armazenamento ou enviada nas consultas de posição. Nenhuma alteração é feita no login de contas existentes ou na navegação.

## Evidência local

- TypeScript e build completo com fila habilitada: aprovados.
- Chromium e WebKit Linux: 156 verificações cada, 312 no total. Quatro combinações de largura/tema por motor: 320 claro, 390 escuro, 1366 claro e escuro.
- Casos: posição inicial e atualização, estimativa de espera, pausa, foco, cancelamento, restauração dos campos em memória, admissão e criação única, resposta de erro, navegação após cancelar. Todas as respostas do servidor são fictícias e locais.
- Axe nas oito combinações da sala de espera: nenhuma violação WCAG A/AA automática, oito verificações incompletas que exigem avaliação manual. Não equivale a certificação de acessibilidade.
- Regressões de cadastro em ambos os motores: 36 + 26 + 108 + 116 por motor, total 572 verificações. Incluem retomada, tentativa após indisponibilidade, acessibilidade e mensagens de falha.
- WebKit Linux não equivale a um dispositivo iOS físico nem certifica Safari.

## Limites

A etapa de interface está testada em bancada. O fluxo integral com Auth/Supabase hospedado, capacidade real, testes físicos móveis, configuração de produção e ativação pública continuam pendentes. Nenhum dado real, teste de carga externo, pagamento ou alteração em produção.

Com a fila desabilitada, build aprovado, 330 verificações de navegação pública sem defeito automático e 140 verificações de cadastro legado em cada motor (280 no total). Total desta rodada: 1.494 verificações de interface e regressão local.

### Regressão integrada após navegação e desafio
A compilação local com fila habilitada repetiu 156 sala de espera + 36 UI + 26 retry + 108 acessibilidade + 116 mensagens de cadastro por motor (884 no total). Posição automática e foco, pausa, retomada, erro e cadastro fictício seguem aprovados. A interface completa da fila, incluindo verificação condicional e administração, tem evidências em `NOVA_QUEUE_INTERFACE_FINAL_QA.md`. Hosted Auth, capacidade, configuração real do desafio e publicação continuam separados.
