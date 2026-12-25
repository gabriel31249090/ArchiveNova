# Reader Pro — retomada de leitura e biblioteca no celular

Status: código de desenvolvimento, teste local com backend e conta fictícios;
nenhuma mudança no site público.

## Problema reproduzido
Abrir uma obra na sessão simulada com posição salva no segundo capítulo
não produzia nenhum RPC de registro após a abertura. As chamadas ao cliente
eram construídas, mas não aguardadas. Também havia risco de calcular a
posição do capítulo novo no momento de desmontar o anterior e de disparar
duas gravações ao clicar na barra de capítulos.

## Correções
- Aguardar as chamadas de histórico/progresso, com ordem de envio por leitor;
  não gravar com uma sessão que mudou. O servidor continua a autorizar.
- Registrar somente depois que a obra, capítulo e posição carregaram;
  reabrir no ponto da sessão e não restaurar a posição de outro capítulo.
- Medir o scroll enquanto aquele capítulo está montado, guardar o snapshot
  e aplicar debounce de 900 ms. Na troca, enviar apenas o snapshot pendente
  e registrar o capítulo novo uma vez, sem medir o DOM errado.
- Manter funcionamento offline sem escrever progresso em rede.
- Biblioteca: distinguir percentual do capítulo de conclusão da obra.
  No celular, quatro cartões de resumo em duas colunas, filtros compactos
  com áreas de toque, links nas cores do tema e navegação superior com
  ícones sem duplicação, preservando os controles.
- O leitor antigo aberto pelo fluxo legado e o rastreamento de anúncios ainda
  precisam de regressão específica; não foram declarados corrigidos aqui.

## Testes
- Baseline: zero mutações de histórico observadas quando deveria gravar uma.
- 65 verificações de navegador Chromium em 320, 390, 430 e 1366 px:
  retomada, mudança de capítulo, posição capturada antes da troca, ordem de
  gravação sob latência artificial, link para capítulo explícito, contagem
  de RPC, biblioteca, rótulo acessível, espaço de toque e ausência de overflow.
- 17 regressões offline após mudança de leitura; cache público preservado,
  conteúdo privado não incluído. TypeScript e build aprovados.
- Oito screenshots de estados com conteúdo sintético; não representam
  dispositivo físico nem teste de Auth/PostgREST hospedado. A próxima rodada
  de QA precisa executar as funções com as migrações aplicadas no QA aprovado.
