# Nova Queue / Legal — compatibilidade de navegadores

Teste de produção compilada localmente, sem conexão a contas, dados reais ou serviços externos da aplicação. Playwright 1.62.1, Chromium e WebKit 26.5 (WPE headless oficial, Linux). O Firefox 153 foi baixado pelo instalador oficial mas não iniciou: a composição gráfica SWGL falhou ao mapear framebuffer. Não classificamos esse erro do ambiente como defeito do site nem como teste aprovado.

O WebKit atualiza as requisições de recursos para HTTPS quando encontra a diretiva CSP de produção mesmo no loopback; a primeira execução HTTP não carregou os scripts. O teste agora usa um proxy TLS real restrito ao loopback, com certificado fictício descartável apenas para o navegador de testes. O CSP de produção continua intacto. Os testes de interface interceptam APIs e isolam a instalação do service worker, para não misturar uma resposta simulada com uma requisição real do worker. A suite independente de PWA testa o worker de verdade.

Também foi constatado que a leitura síncrona do estilo no WebKit pode encontrar largura de outline zero imediatamente após o foco. A regra específica dos campos de conta garante a indicação de foco mesmo sem a heurística de focus-visible; a verificação aguarda até 250 ms para estabilização visual. Os controles e a identidade visual continuam os mesmos.

- WebKit: 108 verificações de acesso, contraste, posicionamento e teclado em tema claro/escuro (320, 768 e 1366 pixels); 14 verificações da minuta jurídica; 36 verificações de fila em 390 e 1280; 26 de espera, recuperação e cancelamento após 429. Total 184.
- Capturas de tela em tamanhos diferentes, incluindo o formulário escuro de 320 px, a fila de 390 px e a minuta jurídica. Sem recorte horizontal verificado.
- As respostas de cadastro no navegador são simuladas. Os testes reais de Auth/SQL são separados.
- WebKit WPE não equivale a Safari em iOS ou macOS. Firefox, Edge real, Chrome real, dispositivos físicos, leitores de tela e demais páginas continuam pendentes ou parciais.

Reprodução: compile Next com URL e chave fictícias do Supabase e cadastro de QA habilitado. Use a versão de Playwright já fixada em `scripts/nova-queue-qa/package-lock.json`, instalando os navegadores por seu instalador oficial. Por padrão os runners usam Chromium. Selecione `NOVA_QA_BROWSER=webkit` ou `firefox` explicitamente. No Linux, `NOVA_QA_WEBKIT_EXECUTABLE` opcional permite apontar para o wrapper oficial WPE headless; a inicialização requer as bibliotecas da distribuição. Execute os scripts `signup-accessibility.cjs`, `legal.cjs`, `ui.cjs` e `queue-retry-ui.cjs`. Não use este proxy para um serviço hospedado ou dados reais.
