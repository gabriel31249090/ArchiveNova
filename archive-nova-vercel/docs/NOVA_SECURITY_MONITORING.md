# Nova Edges — sinais operacionais de segurança (prévia)

A fila e o cadastro emitem eventos JSON limitados por categoria no runtime do servidor, sem novas tabelas, serviços, chaves ou custos. Eventos não são registros de pessoas; não aceitam texto ou campos fornecidos por clientes. Não incluem IP, usuário, e-mail, senha, cookies, tokens, identificador de ticket, cabeçalhos ou mensagens do provedor.

## Leitura operacional

No painel da Vercel, filtre os logs do deployment **de QA** por `nova_security`. Antes de qualquer produção, confirme retenção, controle de acesso à equipe e como consultar os logs durante incidentes. O campo `event` identifica uma categoria; `suppressed_since_previous` aproxima o volume suprimido no mesmo processo desde o último registro daquela categoria. O primeiro evento aparece imediatamente; por categoria, um processo escreve no máximo uma linha a cada 60 segundos. O contador é limitado a 1 milhão. Uma falha do destino de logs não interrompe o cadastro.

- Origem rejeitada / solicitação inválida: observar erros de integração e tentativas de uso anômalo sem concluir automaticamente que são ataques.
- Limites de identidade e polling: distinguir excesso de requisições de indisponibilidade.
- Desafio necessário: pode ser uma verificação normal; não identifica um bot.
- Reserva rejeitada: sessão ausente, vencida ou inválida; pode ser uso normal, retry ou abuso.
- Backend indisponível: verificar saúde do Supabase e Vercel, sem ampliar capacidade automaticamente.
- Rejeição por Auth: verificar a saúde do provedor; não contém detalhes, nem diferencia conta existente.

O painel de saúde preexistente também conta registros aceitos pelo rate limiter do banco na última hora. Esse contador **não** representa tentativas bloqueadas. O painel de fila agrega métricas de espera, reservas e processamento, sem dados dos usuários.

## Limites e próximos passos

Os contadores em memória são por instância, não um contador distribuído. Reinícios, isolamento de funções e encerramento sem evento posterior podem perder contagens; o total nos logs é um sinal parcial, nunca uma contagem exata. Não adicionamos escrita no banco a cada bloqueio, para não amplificar sobrecarga. A proteção real é o limitador transacional e os controles do provedor, não o logger. O login via Supabase Auth e a borda de rede não passam necessariamente por estas rotas.

Pendente: monitorar logs hospedados em QA com tráfego sintético autorizado, calibrar critérios de alerta, testar notificações, revisar eventos de Auth no painel do provedor e confirmar retenção. Nenhuma configuração de produção foi alterada.

## Testes isolados

- `node --experimental-strip-types scripts/nova-queue-qa/security-events.mjs`: 14 verificações, incluindo 10 mil eventos sintéticos em memória e saturação do contador, categoria inválida e falha do destino.
- Build completo e TypeScript passaram. `node scripts/nova-queue-qa/api.mjs > /tmp/nova-events.log 2>&1`: 62 verificações da API contra mock local com PGlite; `node scripts/nova-queue-qa/security-events-http.mjs /tmp/nova-events.log`: sete categorias emitidas, esquema fixo, ausência dos valores sensíveis fictícios nos eventos estruturados. Nenhuma requisição ao site público.

### 25/12 02h18 MT — client diagnostic data minimization
Application-owned handled client failures no longer print provider Error objects: 42 sites across 18 UI modules use a fixed, local, rate-bounded operation label, no telemetry. Legacy signup, queued wait, work manager and Writer import public messages now map known states instead of echoing arbitrary provider/parse text. In updated local route test: 89 checks including registration decline and committed-but-failed response, release of exact reservation, blocked reuse, 8 structured event records/categories and no synthetic raw provider marker in the entire app log. See `NOVA_CLIENT_DIAGNOSTICS_PRIVACY.md`. This does not certify provider logs/retention or network response privacy; those remain hosted QA gates.
