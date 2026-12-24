# Nova Edges — ferramentas abertas de auditoria

Todas as ferramentas devem ser executadas contra código autorizado ou ambientes locais/QA com dados fictícios. Proibido direcionar varreduras ativas ou tráfego de ataque para o site de produção e serviços de terceiros. Não contratar serviços pagos, não realizar tentativas com listas de senhas ou credenciais reais.

| Repositório oficial | Uso previsto | Status |
|---|---|---|
| [Semgrep](https://github.com/semgrep/semgrep) + [rules](https://github.com/semgrep/semgrep-rules) | Análise estática de TypeScript/React | Executado localmente, sem telemetria |
| [OWASP ASVS](https://github.com/OWASP/ASVS) | Requisitos de verificação e critérios de aceite | Referência para checklist |
| [OWASP WSTG](https://github.com/OWASP/wstg) | Metodologia de testes; escopo de autenticação, sessão e autorização | Referência para checklist |
| [ZAP](https://github.com/zaproxy/zaproxy) | Inspeção passiva e verificação de cabeçalhos em ambiente isolado | Pendente; sem varredura ativa em produção |
| [k6](https://github.com/grafana/k6) | Carga sintética limitada e métricas de latência | Executado localmente com 40 consultas públicas (sem tráfego externo) |
| [OSV Scanner](https://github.com/google/osv-scanner) | Segunda opinião das vulnerabilidades em lockfiles | Executado: 257 pacotes no lockfile, zero avisos conhecidos |

## Semgrep — primeira rodada

Versão 1.190.0; conjunto de regras `bcee624f7732fd29d7fea9a3256a4aa9d3a9bbe3`. Apenas arquivos-fonte da aplicação, sem upload de código, métricas desativadas. 39 regras, 182 alvos, cerca de 99,9% de linhas analisadas, sete alertas de HTML em template strings. Nove arquivos TSX tiveram trechos parcialmente interpretados, por isso a cobertura não é integral.

Seis alertas são construções de HTML no importador, com escape de texto de entrada e sanitização na saída; um é a construção de HTML de texto puro no editor, com escape explícito. Nenhum dos sete demonstrou execução de script, mas a revisão acrescentou bloqueio explícito do mapa de estilos DOCX embutido e de acesso a arquivos externos, e ampliou testes de texto puro e Markdown. Importação: 31 verificações HTTP passaram. Não marcar alertas automaticamente como vulnerabilidades ou ignorá-los sem verificação.

## Proteção de login

O cliente usa diretamente Supabase Auth. Limites no frontend ou no proxy da Vercel não protegem o endpoint de Auth contra acesso direto. A proteção base deve existir no provedor; a [documentação de rate limits](https://supabase.com/docs/guides/auth/rate-limits) identifica o limite do endpoint de token por IP, incluindo tentativas de senha incorreta. O [hook de verificação de senha](https://supabase.com/docs/guides/auth/auth-hooks) exige plano Team/Enterprise e não será contratado. O CAPTCHA integrado pode proteger Auth, mas deve ser validado sem obrigar visitantes anônimos a resolver desafios.

Teste controlado de GoTrue real v2.200.0 local, com limite artificial baixo, cabeçalho de identidade configurado **somente no fixture** e uma única senha previamente conhecida como inválida. 31 requisições de fixture até o HTTP 429; outro cliente sintético com credencial correta entrou normalmente. Conta inexistente e senha incorreta retornaram mesma classificação de erro. Não constitui medição do limite hospedado e não simula credential stuffing real. O conjunto completo com signup, recuperação, aceite e rate limit totalizou 143 verificações. O frontend foi ajustado para mensagens genéricas sem ecoar detalhes do provedor; 9 verificações unitárias e 18 em Chromium desktop/mobile passaram.

Pendente: ler configuração de Auth hospedada em QA por via autorizada, revisar proteção contra automação em conjunto com Turnstile, MFA opcional e evitar bloqueios injustos. Não baixar ferramentas de quebra de senhas; os testes são de controles e limites com credenciais descartáveis.

## Verificações adicionais

- k6 v2.4.0, binário oficial com SHA-256 verificado: 20 iterações, 4 VUs, 40 solicitações fixadas em loopback, 40/40 corretas, 0 erros, p95 18,19 ms local. Teste funcional pequeno, não mede capacidade real da hospedagem.
- OSV Scanner v2.8.1, binário oficial com SHA-256 verificado: 257 pacotes extraídos do lockfile, resultado sem vulnerabilidades conhecidas; auditoria independente do npm audit.
