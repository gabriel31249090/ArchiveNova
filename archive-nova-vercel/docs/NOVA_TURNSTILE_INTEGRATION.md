# Nova Edges — verificação seletiva de cadastro

A página de leitura nunca carrega o script Turnstile. O widget aparece no formulário de cadastro apenas quando a API responde `challenge_required`. O visitante pode concluir a verificação e reenviar o formulário; somente o token de verificação vai na solicitação da fila, sem senha ou e-mail. Token fica apenas em memória, é descartado depois do uso ou erro, e não é persistido. Expiração ou falha pede nova verificação. O desafio deve ser resolvido pelo visitante, não pelo assistente.

A API exige token curto, segredo server-side e hostname configurado; valida o resultado de Siteverify, ação `nova_queue`, hostname exato, timeout e falha fechada. A fila não cria ticket quando a verificação é exigida e ainda não validada. O limite de identidade continua ativo. O modo atual é um mecanismo de emergência para novos cadastros (flag `NOVA_QUEUE_REQUIRE_CHALLENGE=true`), não um detector automático de risco individual. A configuração global e chaves reais ainda não foram ativadas. Navegação/login existentes continuam livres do widget; proteção do endpoint Auth hospedado precisa de avaliação separada.

- [Turnstile Free](https://developers.cloudflare.com/turnstile/plans/) permite usar o widget sem contratar DNS/CDN, com hostname específico e desafio ilimitado no plano gratuito.
- Definir `NEXT_PUBLIC_NOVA_TURNSTILE_SITE_KEY` somente com sitekey apropriada e `TURNSTILE_SECRET_KEY` exclusivamente servidor; hostname de QA separado da produção. Nunca expor o segredo ao browser ou reusar segredo produtivo em QA.
- A proteção de preview bloqueia flag de desafio obrigatória até aprovar o E2E hospedado; nenhuma alteração foi feita nas configurações do site ativo.

## Evidências

18 verificações de Chromium em desktop/mobile com script **integralmente fictício** interceptado (nenhuma chamada à Cloudflare e nenhum CAPTCHA real resolvido), incluindo ausência de script em página antes do desafio, token único, retomada da fila e ausência de senha/token no armazenamento. 41 verificações da função Siteverify com fetch fictício (hostname/ação, repetição expirada, resposta negativa, erro de rede, segredo ausente). 13 verificações HTTP do endpoint com flag ativada e segredo ausente confirmam 403 sem emitir cookie de admissão ou consultar fila; navegação local permanece 200. 36 regressões do fluxo de retomada e 15 checks do guard de preview. TypeScript/build passaram.

Pendente configuração gratuita real autorizada, teste com chave QA e widget real pelo titular, risco seletivo e limites do Auth hospedado. Não contabilizar como proteção total contra bots.

### Resposta visual do desafio — 25/12
O widget normal de 300 px fazia o modal de 282 px transbordar horizontalmente. A interface local agora escolhe o tamanho suportado pelo provedor de acordo com a largura disponível (compacto quando estreito), usa o tema efetivo do site e direciona o foco à etapa dedicada. Dados preenchidos ficam recolhidos e editáveis apenas em memória; validação nativa revela campos inválidos, sem novo poll. A espera remove a instância visual; expiração, falha, redimensionamento, troca de modo e cancelamento são testados com fixture integralmente fictícia. 432 verificações com widget simulado e 20 sem chave; 14 axe views sem violações automáticas e 14 incompletas. Referência oficial: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/. Nenhum CAPTCHA real, segredo ou serviço externo foi usado; integração real gratuita continua pendente.
