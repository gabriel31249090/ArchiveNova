# Nova Queue — painel e pausa de emergência

O painel `/admin/queue` exibe somente métricas agregadas: fila de espera, vagas reservadas, cadastros em processamento, conclusões nos últimos cinco minutos, execuções antigas e vagas disponíveis. A leitura exige identidade ADMIN ativa na função SQL e a UI mantém a proteção existente. Não mostra senhas, e-mails, IDs de visitantes, tokens, endereços de rede ou conteúdo pessoal. Atualização manual evita consultas constantes.

O administrador pode reduzir/restabelecer o teto entre 1 e 300 e pausar a alocação de **novas** vagas. Alterações exigem confirmação na interface e são registradas em audit log. A operação não sabe ligar/desligar a proteção do Auth (flag de rollout separada). Uma pausa conserva a posição de quem continua aguardando, não cancela registros já em processamento nem revoga admissões existentes. Redução de capacidade não expulsa pessoas que já receberam uma vaga; novas admissões aguardam drenagem até o novo limite. Visitantes podem continuar navegando sem fila. O 300 é teto de configuração, não benchmark de capacidade real.

## Verificações

- 40 migrations em PostgreSQL nativo, em ordem e agrupadas; 20 verificações de ADMIN/MODERATOR, auditoria, limite de capacidade, pausa, retomada FIFO, métricas e redução com vagas vivas. Mesmas verificações passaram no banco QA hospedado, rollback confirmou 0 usuários,0 tickets,0 linhas de auditoria, gate=false, pausa=false, capacidade=300.
- 19 verificações de interface simulada desktop/mobile incluindo limite inválido, confirmação, aplicação sem mudar gate e recusa de moderador, com backend fictício. 62 verificações HTTP da fila e 36 Chromium do formulário também passaram, incluindo indicação de pausa para visitantes. TypeScript e build passaram.
- A ativação automática por sobrecarga, redução dinâmica automática e alertas de produção continuam pendentes: precisam de medições, limiares, histerese e autorização para ação operacional. Não configurar automação de alteração de capacidade em produção antes do teste Auth hospedado e revisão do rollout.

Sem alterações na produção, sem contratação externa.

### Painel preenchido e estados de falha — 25/12
Dados fictícios com 3.000 na espera e capacidade efetiva de 128 permitiram verificar a apresentação, sem inferir capacidade ou usuários reais. O painel ganhou cartões agregados formatados, duas colunas no celular, checkbox acessível e estados claros de proteção/admissão. Após falha de consulta, resposta inválida ou alteração sem confirmação, a última amostra é preservada e os controles ficam bloqueados até atualização bem-sucedida. A confirmação informa limite e pausa exatos. 78 verificações por Chromium/WPE WebKit (156), oito axe de painel sem violações automáticas e 16 observações incompletas. Regressão administrativa anterior: 21. Nenhuma ação ou mudança de configuração real.
