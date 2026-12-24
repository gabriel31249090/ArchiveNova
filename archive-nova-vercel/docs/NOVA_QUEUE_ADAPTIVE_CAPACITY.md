# Nova Queue — adaptação de capacidade (desativada, QA)

A fila é sempre o caminho obrigatório quando o gate de cadastro estiver ativo: com vagas disponíveis, o visitante passa imediatamente, sem precisar esperar; quando lota, a espera começa automaticamente. Não alternar a proteção de Auth conforme tráfego de frontend, pois isso abriria uma janela de cadastro direto. A adaptação é do **teto efetivo de vagas**, não do gate de segurança.

O controlador opcional `nova_queue_adaptive_tick` (RPC exclusivamente de serviço) utiliza dados já existentes da fila: latência p95 de conclusões recentes, número de sucessos, execuções antigas, recuperações de vaga e pessoas na espera. Não copia credenciais, IPs, e-mails ou IDs para outro serviço. Limite efetivo é o mínimo do teto manual e recomendação adaptativa. Redução não cancela reservas ou execuções; apenas impede novas alocações até que haja vagas. Pausa administrativa de emergência prevalece.

Hipóteses conservadoras para ensaio: amostras de cinco minutos, pelo menos dez sucessos para interpretar p95, dois sinais seguidos de pressão (execução acima de 90s, recuperação recente ou p95 >= 8s) reduzem teto em 25%; três amostras saudáveis (p95 <= 2s, sem execuções antigas e com espera) aumentam em no máximo 10%, até o teto manual de 300. Intervalo mínimo de 60s por amostra e 3min entre alterações. Não são limiares medidos na hospedagem; calibrar após testes reais. Sem amostra suficiente, manter capacidade. Função não alterna modo de emergência, não ativa gate e não muda capacidade manual.

## Evidência e pendências

- 41 migrations locais nativas em ordem e em lote, 14 verificações da política adaptativa em cada rodada: default off, permissões, intervalo, histerese, redução, preservação de reservas, teto efetivo, pausa prevalecendo, recuperação gradual, limite manual, desligamento. As mesmas 14 passaram no QA hospedado, com rollback (0 tickets, gate off, adaptive off, capacidade 300). Nenhuma medição de produção.
- Painel administrativo mostra teto efetivo e estado da adaptação; 21 verificações UI simuladas. A ativação permanece fora do painel até autorização/testes.
- **Nenhuma tarefa cron instalada nesta etapa.** A função está escrita e testada, mas a operação automática real por sobrecarga e redução em produção depende de configurar um agendamento interno, métricas de Auth/Vercel e limites conhecidos. Não agendar alteração automática da produção até habilitar e validar de forma explícita. Não executar teste agressivo em ambiente externo.
