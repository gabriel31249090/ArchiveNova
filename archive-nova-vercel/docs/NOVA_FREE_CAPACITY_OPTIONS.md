# Nova Queue / Edges — cotas gratuitas e decisão de infraestrutura

Verificação das páginas oficiais em 24/12/2026. Cotas mensais não são promessa de capacidade simultânea. Sem novas contratações ou cadastro de cartão.

| Serviço | Limites gratuitos relevantes | Decisão |
|---|---|---|
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | 1 milhão de invocações e requisições CDN, 4 h de CPU ativa, 360 GB-h de memória provisionada, 100 GB transferência rápida e 10 GB origem; logs de runtime 1 h. | Manter. Medir CPU/latência por jornada; não ultrapassar cotas nem habilitar produto cobrado. |
| [Supabase Free](https://supabase.com/pricing) | 50 mil usuários ativos mensais, 500 MB banco, CPU compartilhada e 500 MB RAM, 5 GB egress e 5 GB egress cacheado, 1 GB arquivos, dois projetos ativos, pausa por inatividade. | Manter produção + QA; não criar terceiro projeto nem contratar compute. |
| [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/plans/) | Gratuito, até 20 widgets, dez hostnames por widget, desafios ilimitados. | Boa opção para fila/abuso, sem bloquear leitura. Precisa configuração de sitekey/secret, teste do widget e validação servidor. Não exigir desafio em navegação pública. |
| [Upstash Redis](https://upstash.com/docs/redis/overall/billing) | 1 banco, 250 MB, 500 mil comandos/mês, 10 GB banda, limite anunciado de 10 mil comandos/s. | Não provisionar agora. A fila já usa a atomicidade PostgreSQL, e o limitador local reduz chamadas repetitivas. Redis seria cache/limitador adicional, e não fonte de verdade exclusiva. Reavaliar se medições mostrarem gargalo distribuído. |
| [Cloudflare DNS/CDN](https://developers.cloudflare.com/dns/proxy-status/) | Proxy de registros A/AAAA/CNAME em zona DNS controlada pelo titular. | O endereço atual `archivenova.vercel.app` pertence ao domínio da plataforma, não há zona DNS própria para proxificar. Usar CDN e firewall nativos da Vercel enquanto não houver domínio próprio autorizado. Turnstile pode funcionar independentemente. |

## Estimativas ilustrativas da fila

Com 3.000 visitantes na espera e um poll médio de 12 s, manter todos por 5 minutos produziria aproximadamente 75.000 polls; em 10 minutos, 150.000. O valor real diminui à medida que vagas são liberadas e varia com tempo de cadastro e recargas. Adicionar 3.000 cadastros/logins, chamadas de leitura, tráfego habitual e retries ao orçamento. 150.000 requisições a 50 ms de CPU ativa por requisição equivaleriam a 2,08 h de CPU; a 100 ms, 4,17 h, acima da cota mensal de 4 h, sem contar outros recursos. Essas durações são hipóteses, não benchmarks reais. Vagas máximas 300 no banco foram testadas em fixture, mas 300 cadastros reais simultâneos ainda não foram certificados.

## Medir antes da publicação

- Requisições reais por jornada, duração p50/p95, CPU ativa por chamada, erros, tráfego e utilização de banco. Começar pequeno e escalar no ambiente controlado; sem carga agressiva contra provedores. Definir abortos e teto conservador.
- Verificar Auth rate limits (IP compartilhado inclusive login/refresh) em configuração autorizada; a cota de usuários ativos não é o limite de concorrência de Auth.
- Não instalar serviços novos só para aumentar a lista de tecnologias. Não criar conta/cartão Upstash nem habilitar plano paga. Reavaliar ao atingir 50–70% da capacidade confirmada ou se o banco continuar gargalo depois da otimização.
- Monitorar cotas no dashboard e alertas nativos, sem registrar credenciais/payloads. O excedente da Vercel Hobby pode pausar recursos; a gratuidade por si só não garante disponibilidade.
