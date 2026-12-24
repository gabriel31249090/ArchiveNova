# Nova Experience — proposta
Atualização 24/12/2026, 16h04 (MT); referência da checklist original: 6332b8e78483e16ea7abb5ca4a5aa2fa8f683813.
62 tarefas propostas; não fazem parte da contagem de 155. Marcas [x] abaixo significam implementação/documentação testada localmente, não lançamento. Consulte NOVA_APPEARANCE_QA.md para evidências. Produção preservada, sem contratação de serviços.
## Direção visual: Biblioteca Astral
Manter rosa Nova, tipografia literária e superfícies de papel; atmosfera cósmica discreta, 3D pontual no hero com fallback, tema e efeitos opcionais. Evitar reimplementar o site ou colocar WebGL no leitor.
## Fundação do visual (P0)
- [ ] N01 Mapear componentes, tokens, tipos de tela e variantes existentes antes de alterar.
- [x] N02 Criar DESIGN.md com identidade Archive Nova: serifas literárias, rosa Nova, superfícies de papel, atmosfera cósmica.
- [ ] N03 Padronizar cores semânticas, espaçamento, raios, bordas, sombras e estados de foco.
- [ ] N04 Padronizar ícones e tamanhos de toque, sem adicionar rótulos supérfluos.
- [ ] N05 Otimizar hierarquia da página inicial: leitura, escrita e explorar primeiro. (Atalhos por seção, rodapé e contato testados localmente; polimento geral pendente.)
- [ ] N06 Criar padrões consistentes de cartões de obra, capítulo, perfil, fandom e coleção.
- [ ] N07 Melhorar navegação mobile, mantendo ações importantes visíveis.
- [ ] N08 Padronizar vazios, carregamento, mensagens de erro e confirmação.
## NovaFX • ambientação e profundidade (P0–P1)
- [x] N09 Prototipar nova home Biblioteca Astral com identidade atual, sem alterar produção.
- [x] N10 Desenhar fundo cósmico discreto com CSS, estrelas estáticas e profundidade.
- [x] N11 Adicionar capa/livro orbital com perspectiva CSS e sombras consistentes. (Integrado e testado localmente; alternância para a prévia existente.)
- [ ] N12 Criar versão opcional de um livro ou constelação 3D real com Three/Fiber.
- [ ] N13 Carregar 3D sob demanda apenas na home/experiência visual; evitar WebGL nas páginas de leitura.
- [ ] N14 Fallback estático para celulares fracos, economia de dados e WebGL indisponível.
- [x] N15 Oferecer opção desligar animações e efeitos, respeitando prefers-reduced-motion.
- [ ] N16 Criar transições de navegação sutis sem atrasar ações. (Tilt do logo e ícones em hover testado; transições de rotas pendentes.)
- [ ] N17 Preparar espaço de banners responsivos; arte e posição definidas com Gabriel.
- [ ] N18 Medir LCP, INP, CLS e tamanho de bundle antes e depois dos efeitos.
## Nova Personalize • temas e preferências (P0–P1)
- [x] N19 Preservar claro e escuro atuais e adicionar tema automático do sistema.
- [x] N20 Criar tema Astral (azul-noite), com contraste verificado.
- [x] N21 Criar tema Papel/Âmbar para leitura confortável.
- [x] N22 Criar tema Aurora (verde-azulado).
- [x] N23 Criar tema Alto Contraste, sem depender apenas de cor.
- [x] N24 Adicionar seleção de tema com prévia instantânea e opção restaurar padrão.
- [ ] N25 Permitir escolha de cor de destaque de uma paleta segura; validar contraste.
- [ ] N26 Oferecer fundos aprovados (textura papel, estrelas, aurora, liso). (Original, estrelas, papel e liso implementados e testados; revisão visual final pendente.)
- [ ] N27 Controle da intensidade do fundo e efeitos, sem alterar texto. (Modos de efeitos testados; controle de intensidade do fundo pendente.)
- [ ] N28 Personalizar densidade de cards: compacto, normal, confortável.
- [ ] N29 Permitir tamanhos e fontes de UI, independentes da fonte do leitor.
- [ ] N30 Salvar configurações localmente e depois sincronizar preferências permitidas por conta. (Local validado; conta não implementada.)
- [ ] N31 Permitir escolher layout de estante e ordenar obras na biblioteca.
- [ ] N32 Permitir organizar módulos da home/autores sem esconder acesso essencial.
- [ ] N33 Aprimorar personalização de perfil, molduras, banner e avatar com permissões de visibilidade.
- [ ] N34 Criar prévia e restauração antes de alterar perfil ou tema.
## Ferramentas do leitor e do escritor (P1)
- [ ] N35 Criar marcações e anotações privadas de leitura com localização no capítulo.
- [ ] N36 Permitir marcadores em diferentes pontos de um capítulo.
- [ ] N37 Estatísticas pessoais de leitura e metas opcionais, sem expor histórico.
- [ ] N38 Adicionar busca dentro da obra durante a leitura, respeitando o acesso.
- [ ] N39 Melhorar modo de leitura confortável: largura do texto e espaçamento.
- [ ] N40 Verificar exportação de estilos avançados, tabelas e imagens em aplicativos reais.
- [ ] N41 Implementar importação de imagens PDF com limites e fallback de texto.
- [ ] N42 Projetar acesso offline explícito a imagens públicas, com expiração e sem bypass.
- [ ] N43 Criar quadro de cenas independentes de capítulos, com ordem e sinopses.
- [ ] N44 Criar linha do tempo narrativa com ligações a personagens e lugares.
- [ ] N45 Adicionar glossário, dicionário de nomes e consistência de termos sem uso de IA paga.
- [ ] N46 Criar biblioteca de mídia do autor: reutilizar, identificar referência e remover só arquivos sem uso.
## Comunidade e descoberta (P2)
- [ ] N47 Coleções temáticas personalizadas e curadoria manual, sem ranking secreto.
- [ ] N48 Reordenar prateleiras de leitura e favoritos com controles acessíveis.
- [ ] N49 Filtros salvos e pesquisa por preferências, com opção de limpar.
- [ ] N50 Painel de atividade de escritores e leitores com controle de privacidade.
- [ ] N51 Personalizar notificações por fandom, obra, autor e tipo de evento.
- [ ] N52 Melhorar estados de colaboração: tarefa, sugestão, revisão e conclusão.
- [ ] N53 Adicionar links profundos para coleções, seções públicas e filtros compartilháveis.
- [ ] N54 Melhorar experiências de descoberta em telas pequenas sem alertas incessantes.
## Validação Nova Experience (P0)
- [ ] N55 Criar ramo/guardas da experiência visual sem ligar funcionalidades no site público.
- [ ] N56 Registrar screenshots antes/depois nas páginas de home, explorar, leitor, writer e perfil.
- [ ] N57 Testar todos os temas com contraste, navegação por teclado e leitor de tela.
- [ ] N58 Testar 320/360/390/430/768/1366 px com conteúdo longo e estados sem dados.
- [ ] N59 Validar 3D ligado/desligado e comportamento em modo de economia, sem bloquear conteúdo.
- [ ] N60 Verificar armazenamento das preferências e reset, inclusive conta trocada e sessão expirada.
- [ ] N61 Rodar regressões existentes, consumo de memória e critérios de performance no QA gratuito.
- [ ] N62 Revisar identidade, aprovar banners com Gabriel, concluir verificação antes de publicação.
## Repositórios avaliados
Leitura de referências, sem instalação de scripts/hooks de terceiros. Verificar licenças e dependências antes de usar em runtime.
- 01. [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) — Referência de skills: Primeira escolha: revisão React/Next, Web Interface Guidelines e custos. Ler orientações, não executar deploy automático.
- 02. [anthropics/skills](https://github.com/anthropics/skills) — Referência de skill: Tipografia, direção artística e identidade autoral. Consultar termos do skill; usar como referência.
- 03. [openai/plugins](https://github.com/openai/plugins) — Catálogo de plugins: Exemplos oficiais de Codex para design systems e fluxo de desenvolvimento; não instalar plugin desnecessário.
- 04. [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) — Referência de skills: Padrões web atuais, navegação acessível, CSS moderno e compatibilidade.
- 05. [pbakaus/impeccable](https://github.com/pbakaus/impeccable) — Referência de design: Crítica visual e polimento. Extrair boas práticas de layout, ritmo e contraste.
- 06. [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) — Referência de skills: Engenharia de interface e testes; aplicar avaliação de componentes existentes.
- 07. [emilkowalski/skills](https://github.com/emilkowalski/skills) — Referência de skills: Microinterações, animações com propósito, feedback de toque e estados.
- 08. [vercel/components.build](https://github.com/vercel/components.build) — Especificação: Construção de componentes composáveis e acessíveis, preservando design próprio.
- 09. [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) — Referência de skill: Direção de arte e revisão responsiva; ler instruções, não instalar hooks/scripts externos.
- 10. [shadcn-ui/ui](https://github.com/shadcn-ui/ui) — Componentes: Padrões de componentes com código adaptável. Não migrar o projeto inteiro para Tailwind.
- 11. [mrdoob/three.js](https://github.com/mrdoob/three.js) — 3D: Motor 3D para livro/orbitais da home; usar só quando o benchmark aprovar.
- 12. [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) — 3D React: Renderizador React para Three.js, compatível com arquitetura atual apenas após confirmar versões.
- 13. [pmndrs/drei](https://github.com/pmndrs/drei) — 3D React: Helpers de cena e câmera; adicionar unidades específicas apenas se necessárias.
- 14. [motiondivision/motion](https://github.com/motiondivision/motion) — Animações: Transições sutis e feedback; priorizar CSS se for suficiente.
- 15. [pacocoursey/next-themes](https://github.com/pacocoursey/next-themes) — Temas: Referência para preferência de sistema e persistência; aproveitar atual SiteTheme inicialmente.
- 16. [radix-ui/primitives](https://github.com/radix-ui/primitives) — UI acessível: Dialog, popover, menu e controles de foco; avaliar elementos que hoje têm bugs.
- 17. [adobe/react-spectrum](https://github.com/adobe/react-spectrum) — UI acessível: React Aria para navegação, teclado e componentes acessíveis; referência/alternativa, não duplicar Radix.
- 18. [lucide-icons/lucide](https://github.com/lucide-icons/lucide) — Ícones: Ícones SVG consistentes para ações existentes; respeitar licenças de ícones individuais.
- 19. [clauderic/dnd-kit](https://github.com/clauderic/dnd-kit) — Personalização: Arraste de módulos/listas com alternativa por teclado; usar se necessário após checar versão.
- 20. [dequelabs/axe-core](https://github.com/dequelabs/axe-core) — QA: Axe-core já usado no projeto; manter auditoria contínua e revisão manual.
## Implementação
Usar diretrizes lidas de Vercel, Impeccable, Modern Web Guidance, Emil e Addy; não copiar ou instalar cega e integralmente. A primeira fase se concentra em tokens, temas, identidade e mobile; o 3D fica opcional, com benchmark. Manter o checklist original em paralelo (155 itens) e registrar evidências separadas. Não ativar em produção antes de teste e rollback.

## Ampliação solicitada em 24/12
Três novas paletas, fundo da landing, seção de contato/ajuda, diretório e microinterações CSS disponíveis localmente. Ver docs/NOVA_APPEARANCE_QA.md. As novas propostas de mídia particular/pública, apoio, patrocínio e vitrine com capítulo de amostra estão em docs/NOVA_MEDIA_AND_SUSTAINABILITY.md; não contam como concluídas.

Checklist de expansão posterior: docs/NOVA_EXPERIENCE_EXPANSION_CHECKLIST.md (43 itens, incluindo estante, eventos raros, mídia, monetização e otimização final).
