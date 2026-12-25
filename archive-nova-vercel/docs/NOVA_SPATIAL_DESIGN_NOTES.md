# Direção visual: profundidade seletiva, interface silenciosa
Referências consultadas em 24/12, sem copiar arte ou código:
- [Stripe Press](https://stripe.press/): catálogo com o livro como objeto principal. Manter capas/lombadas e conteúdo em foco.
- [Letturia demo](https://letturia.com/en/shelves/demo): lombadas contíguas e espessura pelo tamanho real; inspeção com toque. A experiência do Nova deve continuar gratuita.
- [Complete Shelf](https://play.mint.gg/complete-shelf): retirada, inspeção, teclado e faces de livro 3D. Usar como referência de comportamento, não copiar as capas.
- [Spline Meridian University](https://spline.design/examples/meridian-university): cenário como visual principal, interface e cartões mínimos. Não instalar ou comprar runtime automaticamente.
- [Linear 2024 UI](https://linear.app/changelog/2024-03-20-new-linear-ui): reduzir competição visual, consistência de navegação, filtros e painéis, hierarquia e densidade.
- [Apple Spatial Layout](https://developer.apple.com/design/human-interface-guidelines/spatial-layout/) / [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons): usar profundidade para separar níveis relevantes, manter texto e controles legíveis, não mover área clicável ou sobrepor ações.

## Decisões
1. 3D para objetos importantes (livros, estante, cenas) e profundidade pequena em botões primários/secundários. Texto, leitor e editor continuam planos e legíveis; ícones secundários não competem com os livros.
2. Biblioteca é um ambiente visual coerente (materiais madeira/papel, ornamentos discretos, claro/escuro e alto contraste), não apenas uma estante no meio da página.
3. Guardar fichas/ações de progresso em área expansível explícita; lista tradicional volta quando a estante é ocultada. Não remover nenhuma ação. Cabeçalho e contadores compactos, estantes mais próximas do primeiro viewport, autores derivados das obras favoritas (não confundir com autores seguidos).
4. Inspeção do livro com aproximação, rotação manual 360° por slider/arraste e capa/contracapa; sem animação obrigatória nem scroll horizontal de página.
5. Inspecionar outras abas uma a uma, agrupar controles de uso raro, preservar funções e rotas, teclado, toque e alto contraste. Fazer comparação antes/depois de densidade, CPU, RAM, rede e acessibilidade em ambiente gratuito.

- A adição de sombras discretas aos ícones/menu foi verificada com auditoria automatizada de 26 estados em 13 rotas públicas/gates (claro 390, escuro 1366), sem violações ou erros de layout detectados. Outros papéis/dispositivos permanecem pendentes.
