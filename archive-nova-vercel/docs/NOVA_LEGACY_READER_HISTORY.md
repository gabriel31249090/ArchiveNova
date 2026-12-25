# Reader Pro — histórico do leitor legado

Status: branch de desenvolvimento, sessão e backend simulados localmente.
Nenhuma alteração em contas reais ou no site público.

Na rota antiga acessada pelo login, abrir uma obra e trocar de capítulo
resultava em zero gravações de histórico: o builder RPC não era aguardado.
O novo fluxo mantém o modal original e realmente envia os RPCs em ordem.
A leitura do histórico aguarda gravações pendentes; ao reabrir uma obra,
o modal seleciona o último capítulo publicado salvo, quando disponível.
A posição de rolagem detalhada continua no Reader Pro.

A solicitação antiga é cancelada ao abrir outro item ou trocar de conta.
Respostas inválidas não abrem o leitor; a busca dos comentários é cancelada
na troca do capítulo e o modal é limpo quando muda a identidade de sessão.
A atualização do leitor após ações também descarta respostas de uma
solicitação encerrada. O controle de identidade local não substitui RLS/Auth
do servidor; somente evita enviar uma gravação antiga com outra sessão.

## Validação
- Baseline real Chromium: abrir e trocar de capítulo, zero mutações recebidas
  pelo backend fictício.
- 16 verificações após a correção em 390 e 1366 px: ordem de registro,
  histórico após troca rápida, reabertura, resposta inválida, e largura.
- Regressões de login (40 verificações) e busca na rota antiga (7) passaram;
  TypeScript e build aprovados.
- Teste de Auth/PostgREST real hospedado, dispositivos físicos e demais
  ações do leitor legado ficam na auditoria final.
