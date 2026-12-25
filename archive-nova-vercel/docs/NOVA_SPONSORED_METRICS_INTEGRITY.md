# Nova Edges — métricas de conteúdo patrocinado

Etapa técnica de manutenção da publicidade nativa existente. Não cria campanha
real, não contrata serviço pago, não inclui banner definitivo da parceria.

## Problemas e correções
A função antiga aceitava incrementos repetidos e campanhas agendadas ainda
inativas; o cliente, por outro lado, não executava suas próprias chamadas
lazy de impressão/clique. O cartão público recebia a linha interna inteira.
O fluxo passa a usar somente a API de mesma origem com corpo limitado,
autorização service-role no banco e retorno opaco. A função antiga perde acesso.
O RPC de seleção pública entrega apenas os campos do cartão; a tela administrativa
continua com acesso completo e sua política de administrador.

A impressão ocorre quando pelo menos metade do cartão entra na área visível com
a aba ativa. Cliques continuam abrindo o destino seguro em nova aba, sem bloquear
a navegação pela métrica. Não adicionamos script externo, cookies ou ID de conta.
Usamos pseudônimos HMAC diários separados da leitura, produzidos no servidor,
sem guardar IP/UA brutos. A origem desconhecida usa um bucket conservador.

- Deduplicação por campanha, tipo de evento e pseudônimo/dia.
- Até 30 tentativas/minuto por bucket de rede, inclusive duplicatas/explorações;
  trava atômica no banco. Limite de proteção, não estimativa de capacidade.
- Só campanhas ativas no intervalo configurado contabilizam.
- Limpeza limitada por chamada; janelas antigas e pseudônimos com mais de um dia
  de calendário são removidos gradualmente. Métricas acumuladas continuam.
- Estes contadores estimados não são medida única de pessoas reais, nem sistema
  faturável/financeiro ou certificação antifraude.

## Validação
- Reproduzida a contagem irrestrita original com campanha sintética futura e
  exposição de campos internos; transações revertidas.
- 54 migrações, sequencial e em lote, 67 tabelas públicas, 160 políticas públicas,
  zero tabelas públicas sem RLS; duas execuções concorrentes de 8 sessões
  sintéticas cada, com exatamente um incremento por grupo.
- 38 verificações HTTP/Chromium em 390 e 1366 px: origem inválida, tamanho,
  tipo de evento, ausência de metadados privados, resposta opaca, impressão
  somente quando visível, clique, deduplicação de rolagem, link inválido.
- Build e TypeScript aprovados. Screenshots mostram apenas conteúdo fictício.
- Aplicar a migração antes de publicar o cliente que usa a nova API, primeiro
  no QA gratuito autorizado. Nenhuma campanha foi ativada; a definição visual
  e posicionamento dos banners finais ainda dependem do acordo com Gabriel.
