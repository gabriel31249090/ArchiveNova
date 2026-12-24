# Nova Mascot — visitas raras e melhoria do início (24/12)

## Design
O mesmo mascote aprovado pelo Gabriel ganha três microanimações em 3D renderizadas: aceno, leitura e pulo com preparação/aterrissagem. Cabeça, braços, manto, livro e cauda de cinco ossos utilizam o rig existente. Nenhuma reconstrução da geometria. Cada sequência tem 40 quadros realmente distintos, 224 × 224, 2,5 segundos a 16 FPS, alfa e uma reprodução. Não há áudio ou WebGL nas visitas. O visualizador 3D continua separado e sob demanda.

| Arquivo | Tamanho |
| --- | ---: |
| visit-wave.webp | 191.606 B |
| visit-read.webp | 168.258 B |
| visit-jump.webp | 155.096 B |

Os scripts nova-mascot-render-visitors.py e nova-mascot-pack-visitors.py reproduzem os arquivos a partir do modelo editável, sem sobrescrever o original. Cada enquadramento foi inspecionado em vários pontos do movimento. O PNG de captura do navegador não é uma animação artificial.

- Landing: o mascote aparece junto aos livros; os três efeitos SVG originais continuam disponíveis.
- Home: a moldura existente do mascote exibe o aceno, leitura ou pulo; o pequeno slot antigo não concorre pelo mesmo cooldown quando o mascote está habilitado.
- Perfil público de autor e biblioteca: o mascote lê no espaço reservado para a prévia enquanto nenhum livro está escolhido; desaparece imediatamente ao selecionar um livro ou entrar na organização. Não aparece em páginas de leitura/escrita.
- Página não encontrada: imagem estática e rota de retorno, sem movimento automático; contraste, espaço e botão verificados em tela estreita.
- O mesmo controle de surpresas permite desativar as visitas. O temporizador só inicia após 12 segundos de visibilidade, com margem para barras fixas. A probabilidade total permanece 18%; um evento por montagem e cooldown de 20 minutos no navegador. Sem requisições de animação no carregamento inicial, apenas uma imagem para o evento sorteado. A mídia é removida ao sair do viewport, mudar a preferência, esconder a aba, pausar ou encerrar a visita. Sem rastreamento.
- NEXT_PUBLIC_NOVA_SURPRISES e NEXT_PUBLIC_NOVA_MASCOT_PREVIEW devem estar habilitados para visitas; ambos permanecem false por padrão. Os efeitos SVG originais independem da flag do mascote. Sem mudanças na produção.

## Home
Layout mobile com ação primária em linha inteira, duas ações secundárias lado a lado, quatro métricas simétricas (fandoms públicos para visitante; biblioteca individual para membro). Valores indisponíveis são traços em vez de falsos zeros; nenhuma consulta adicional ao backend. A semântica dos dados foi confirmada no contrato SQL existente. Textos mais curtos, todos os botões e links continuam.

## Verificação local
- 97 verificações no Chromium com dados sintéticos e backend simulado: três animações com quadros diferentes em capturas do navegador; quatro superfícies; preferência de movimento; opção off; exatamente um download da mídia por evento; zero modelos GLB; seleção da obra remove mascote; estados visitante, membro, falha, carregamento demorado; quatro métricas, área de toque mínima, 320/390/1366 px; leitor/editor sem o evento.
- 10 verificações de flags desligadas em cinco rotas; builds completos nas duas configurações e TypeScript passaram.
- 34 verificações da política de sorteio/cooldown, 19 de preferências por conta.
- 3 arquivos WebP examinados: cada um tem 40 quadros únicos, 224 × 224, 2500 ms, alfa e loop=1. 54 verificações de regressão clássica SVG passaram com o mascote desligado.
- Capturas nítidas analisadas: landing desktop, home móvel, estante da biblioteca e perfil móvel, página de erro e estados de métricas. Sem uso de dados reais, sem nova dependência, sem custo adicional. A auditoria final, aparelhos físicos e QA hospedado permanecem pendentes. Nova Plushie continua futura, sem venda, preço, estoque ou pagamento ativado.
