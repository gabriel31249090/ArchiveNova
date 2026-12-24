# Nova Queue — acessibilidade e telas pequenas

A primeira verificação falhou porque o modal de cadastro não possuía nome acessível. A inspeção visual em 320×640 também mostrou padding duplicado, pouco espaço útil e topo fora da vista ao focar elementos inferiores. No escuro, o texto branco sobre o botão rosa tinha contraste insuficiente.

Corrigido mantendo tipografia, rosa, cores e layout existentes: título associado ao diálogo, estado ativo anunciado nos botões de entrada/cadastro, indicador de foco de teclado para campos/botões/links, erro anunciado, aceite com rótulo e link separados, redução de padding duplicado, formulário compacto em telas baixas e texto escuro sobre o botão rosa no tema escuro.

Verificação em Chromium headless, dois temas, 320×640, 768×1024 e 1366×768. 108 verificações (nome do diálogo, tab ativo, limites horizontais, campos, foco, contraste do botão >=4,5:1, aceite por teclado, link legal, anúncio de fila, cancelamento e Escape). 36 regressões de cadastro/fila e 14 da página legal. TypeScript e build passaram. Seis capturas locais, inspeção visual de telefone estreito e tablet. API e Supabase simulados localmente, nenhuma conta real.

Não valida Safari, Firefox, navegadores em iOS/Android físicos nem leitores de tela reais. A revisão de acessibilidade de todas as áreas e dos demais componentes/temas continua parcial.
