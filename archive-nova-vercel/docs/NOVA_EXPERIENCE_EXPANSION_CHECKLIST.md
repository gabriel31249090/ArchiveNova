# Nova Experience — expansão de Gabriel (24/12)
Legenda: [x] implementado e testado na bancada; [~] parcial; [ ] pendente. Separado das 155 tarefas originais e das 62 propostas anteriores. Não implica prontidão para produção.

## A. Identidade e interação
- [x] A01 Landing com atmosfera de fundo, informações reais e navegação por áreas.
- [x] A02 Contato de privacidade e denúncias, NovaCare, FAQ, apoio e publicidade; diretório com links reais.
- [x] A03 Oito paletas, claro/escuro/sistema, configurações e restauração.
- [x] A04 Tilt leve no logo e ícones do menu; alternativa sem movimento.
- [x] A05 Livro CSS 3D na landing, três livros menores, estrelas e anéis; ilustração aprovada por Gabriel.
- [~] A06 Polir a página principal (/home) e outras abas, mantendo a identidade, conteúdo e controles reais. (Home visitante/membro, Feed, notificações e preferências, gestão de bloqueios e colaboração compactadas no celular; métricas reais ou traços em falha, 404 com mascote e espaçamento; restantes abas pendentes.)
- [x] A07 Eventos raros e discretos: estrela cadente, gato espiando e brilho de livro nos espaços decorativos da landing/home; três variantes SVG e, se o mascote estiver habilitado, aparições animadas em landing, home, estantes e perfis; verificadas em Chromium local (flags desligadas por padrão).
- [x] A08 Controle gratuito de surpresas por conta no navegador; opt-out separado, pausa, movimento reduzido, contraste elevado, economia de dados e intervalo mínimo de 20 minutos; sem áudio ou envio de dados pessoais. O mascote usa uma única pequena imagem WebP por evento, sob demanda.
- [~] A09 As melhorias não podem deslocar controles, bloquear cliques ou movimentar conteúdo durante a leitura. (Surpresas testadas sem alteração de geometria e sem captura de cliques; leitor com visita opcional confinada à margem superior, opt-in separado, e editor sem visitas. Barra de leitura termina no capítulo, painel de obras relacionadas não carrega no foco/offline e não encobre controles. Auditoria das outras superfícies e dispositivos físicos pendente.)
- [x] A10 Remover seletor de prévia e alternar objetos literários 3D a cada cinco segundos, com pausa e fallback estático.
- [x] A11 Aumentar profundidade do modelo dos livros, folhas e objetos da landing através de faces 3D adicionais, iluminação e sombras, sem adicionar engine pesado.

- [~] A12 Profundidade suave nos botões principais e ícones importantes; evitar excesso de contornos, sombras e movimento. (Primeira camada CSS; auditoria ampla pendente.)
- [~] A13 Simplificar UI, agrupando ações avançadas e mantendo acesso por teclado e toque. (Biblioteca primeiro; restantes abas pendentes.)
- [x] A14 Pesquisar referências de interfaces 3D e bibliotecas digitais (Stripe Press, Letturia, Complete Shelf, Spline, Linear, Apple).
- [x] A15 Cenas contextuais do mascote: reverência na landing, comemoração ou descanso sem livro na home, retirada do livro junto ao manto, leitura com páginas apontadas ao mascote e cochilo na biblioteca; apresentação de páginas ao visitante no perfil de autor, busca do caminho no 404; cabeça feliz na home, galeria com reprodução voluntária; 15 cenas a 30 FPS, cauda articulada, revisão de encaixe do capuz; visita sentada na letra N da marca e em faixa livre de publicidade real, caminhada opcional na margem do leitor. Revisão: encaixe contínuo dos tornozelos/corpo e matrizes reiniciadas a cada quadro, mascote ampliado para 44–56 px de caixa, sem sobrepor textos. V8.1: estudo do KayKit e oito clipes (caminhada, sentado, idle, aceno, reverência, salto, comemoração e corrida circular) refeitos em uma malha conectada com 21 juntas, braços com pesos completos e movimento secundário de cauda/manto; 15 clipes contextuais e GLB interativo migrados, escrita com contato da caneta, consulta segurando a prancheta, 21 juntas, morfos da capa e 63 testes do visualizador local.
- [x] A16 Figurinhas Nova nos comentários dos posts: seis expressões da única estrela facial (coração, lágrima, brilho, pensamento, surpresa e monocelha), nove figurinhas de corpo inteiro, 30 FPS, modos estático e animado, seis emojis Nova inline e seletor de Unicode comum, catálogo interno seguro, sem mídia remota nem autoplay; testes em bancada, QA hospedado permanece em E05.
- [x] A17 Mais objetos e movimento: papel, caneta, prancheta com rastro de tinta, consulta de anotações e corridinha em círculo; galeria sob demanda e aparições contextuais.
- [~] A18 Mascote no SAC e auxílio à descoberta: respostas por FAQ público e caminhos verificados, busca real mediante clique e chamado humano; bancada aprovada. IA generativa treinada, hospedagem e capacidade não avaliadas; nenhuma contratação.

## B. Estante 3D
- [~] B01 Componente reutilizável de estante CSS 3D com capas reais das obras e título acessível. (Capas reais a partir de work_cover_assets, fallback tipográfico e RLS testados localmente; Storage hospedado pendente.)
- [x] B02 Espessura pelo número de palavras ou capítulos reais; limitar visualmente, nunca inventar métricas. Fallback neutro se não houver dados.
- [~] B03 Ao selecionar/focar, o livro se destaca suavemente; opções de teclado e toque; links originais continuam funcionais. (Versão 24/12: lombadas, retirada, prévia com capa/contracapa, toque e teclado em bancada; aparelhos físicos pendentes.)
- [x] B04 Alternar entre estante e lista/cartões: preferência local, lista como fallback de desempenho.
- [x] B05 Aplicar no perfil de autor; apenas obras que o visitante pode ver.
- [~] B06 Aplicar na home, descoberta e vitrine, sem incluir histórias não autorizadas. (Home usa payload existente; descoberta, índices e listas públicas de série/coleção/estante têm visual alternativo 3D com os mesmos resultados autorizados, capas, teclado/toque, bookmark e paginação, em bancada. Vitrine comercial de originais/licenciados e QA hospedado pendentes.)
- [x] B07 Aplicar em favoritos, salvos para ler depois e biblioteca; manter filtros, ordenação, ações e progresso.
- [~] B08 Aplicar na página de obra como visual de capa e possíveis outras obras do autor, sem interferir no leitor. (Capa/contracapa pública verificadas localmente; painel opcional de outras obras publicadas do autor, estante/lista, consulta limitada a oito somente ao abrir, filtros de visibilidade e sessão testados em bancada; QA hospedado pendente.)
- [x] B09 Carregar capas visíveis sob demanda; reservar tamanho, evitar downloads de obras invisíveis e manter responsividade. (Bancada: miniaturas dos cartões ativadas perto do viewport, 18 resultados com consultas iniciais únicas de 1/2/6 obras conforme viewport; estante só consulta ao aproximar, RLS e endpoint protegido; prova hospedada/cotas em E04/E05.)
- [~] B10 Testar com 0, 1, 10 e muitas obras, dados longos, teclado, toque, 320/390/1366 px, sem overflow ou vazamento de conteúdo privado. (0, 1 e 16 obras fictícias, 320/390/1366; validação de papéis reais e dispositivos físicos pendente.)

- [x] B11 Prateleiras com volume e madeira, lombadas lado a lado; retirada e giro para revelar capa/contracapa, retorno e abertura da obra. Teste em bancada; aparência real a validar com Gabriel.
- [~] B12 Organizar por arrastar e setas na biblioteca própria e no próprio perfil, com animação de assentamento. Sincronização por conta em bancada: ordem pública das obras autorizadas no perfil e biblioteca privada, revisão para conflitos, rascunho local e escolha de reconciliação; QA hospedado e dispositivos físicos pendentes.
- [~] B13 Adicionar modelo seguro de capa enviada pelo autor e ordem de estante por conta, com RLS, quotas, validação, rollback e teste de concorrência. (Capas e limites validados localmente; ordem por conta com RLS privada, duas sessões PostgreSQL concorrentes, visibilidade dinâmica/consentimento de curação e fallback testados; QA hospedado, órfãos históricos desconhecidos e retenção pendentes.)

- [x] B14 Biblioteca visual coerente em toda a aba, tema de sala de leitura, madeira/papel, índice de autores das obras favoritas, controles tradicionais preservados.
- [x] B15 Livro aproxima-se e permite rotação manual 360° (slider e arrastar), com capa/contracapa e movimento reduzido.

- [x] B16 Nova Cover Studio: criação manual de capa, lombada e contracapa com medidas e prévia 3D, exportação PNG em alta resolução.
- [x] B17 Importar imagens próprias/autorizadas de frente e verso, enquadrar, alertar sobre baixa resolução, ajustar revestimento e tipografia.
- [~] B18 Vincular as capas à obra do autor, armazenar e servir miniaturas seguras com RLS e regras de visibilidade. Atualizar estante e página da obra sem expor rascunhos. (Rota, vínculo, SQL/RLS em bancada e visualização pública anônima testados localmente; Cartões de busca e listas com miniaturas sob demanda testados localmente; Retirada/expiração/limpeza limitada por Storage API de versões conhecidas e uploads interrompidos, RLS e corrida bind-vs-claim testadas em bancada; Manutenção opt-in de donos excluídos testada em bancada; QA hospedado, ativação, órfãos históricos desconhecidos, retenção e cotas globais pendentes.)

- [x] B19 Modo CSS limitado e validado: dimensões, cores, gradientes, padrões, moldura, fonte e alinhamento; importar e exportar sem executar CSS arbitrário.
- [x] B20 Capas estáticas: recusar GIF/vídeo/APNG/WebP animado e arquivos falsos; decodificar e reexportar sem metadados. Validação do upload público é uma etapa separada.

## C. Personalização inspirada no Root
- [x] C01 Papel de parede próprio (foto local), ajuste de opacidade/enquadramento e reset.
- [x] C02 Vídeo curto em loop opcional, mudo, com poster leve e nenhuma reprodução antes da interface.
- [x] C03 Pausar fora da tela/aba e respeitar movimento reduzido e economia de dados; fallback estático.
- [~] C04 GIF no avatar e banner: envio seguro de GIF para WebP animado + poster, interface e perfil público passaram na bancada; QA hospedado pendente.
- [~] C05 Upload de mídia de perfil: autenticação, RLS, validação, limites e lock auditado testados localmente; Denúncia versionada e fila staff testadas localmente, inclusive substituição e restauração; fase 1 da limpeza segura de mídia anteriormente vinculada com tombstone, leases e retry testada localmente; acesso direto às URLs legadas e payloads públicos agora respeitam bloqueios, moderação e substituição por mídia normalizada; configurações próprias usam RPC sem alvo. Fase 2 inclui reserva de 24h de novos uploads, vínculo atômico, limpeza limitada após expiração e proteção contra corrida/resultado ambíguo; Descoberta de donos excluídos e manutenção opt-in de namespaces conhecidos testadas em bancada; QA hospedado, ativação, retenção e órfãos legados desconhecidos pendentes.
- [~] C06 Poster estático e reprodução opt-in no perfil, movimento reduzido, pausa fora da área/aba e economia de dados implementados; Chromium mock aprovado para preferência de movimento. Miniaturas estáticas em cartões de autores da taxonomia testadas em lote; aparelhos e QA hospedado pendentes.
- [x] C07 Quatro novas paletas (Bosque, Café & Canela, Lavanda e Aero Cristal; total 12, todas claro/escuro), cor principal/secundária e gradiente opt-in local por conta, contraste calculado, reset, alto contraste prioritário, sem CSS/URL arbitrários nem transmissão das cores personalizadas; validação em bancada de código, navegador e 4 paletas na cópia manual SQL. QA hospedado da cópia segue em C09/E05.
- [x] C08 Privacidade: fundo privado separado do perfil público e de outras contas no mesmo navegador, inicialização aguardando contexto de sessão, exclusão/substituição por conta, recuperação explícita de mídia antiga sem dono; 29 novos testes e 1.208 regressões locais. Acesso direto ao dispositivo não é criptografado.
- [x] C10 Coleção de molduras independentes em CSS: Archive original, Medieval, Vitoriano, Cozy, Lo-fi, Praia; sugestões de paleta e estado de alto contraste; cinco ornamentos vetoriais nove-fatias, detalhes em botões/cartões/painéis, margem e foco visual testados.
- [x] C11 Cadastro confirmado inicia no Archive original neste navegador; não sobrescrever personalizações dos outros perfis; preferência local por conta.
- [~] C09 Sincronização opcional de preferências entre dispositivos só depois de testar permissões e cotas. (Cópia manual privada, seis valores permitidos, mídia local nunca enviada, CAS, exclusão com tombstone; 54 SQL + 8 concorrência, 119 navegador e 5 flag-off. QA hospedado/cotas reais ainda pendentes.)

## D. Sustentabilidade sem cobrança de escrita/leitura básica
- [~] D01 Apoio direto ao projeto e aos autores: rotas existem; revisar funcionamento e titular/responsável antes de ativar.
- [~] D02 Nova Patron: laboratório opt-in sem dinheiro real, escolha de apoio voluntário ao projeto ou ao autor fictício, valor ilustrativo e reconhecimento opcional sem vantagem. Interface e validação local testadas; titular, integração real, comissão e QA hospedado pendentes.
- [~] D03 Nova Partners: rota de publicidade existe; prévia isolada de patrocínio contextual identificado, sem campanha, anúncios no texto/editor ou rastreadores. Revisão comercial, parceiro real, especificação de banners e QA hospedado pendentes.
- [~] D04 Vitrine de obras originais/licenciadas: exemplos fictícios com capas 3D, gratuito por padrão e simulador da escolha do autor; preço ilustrativo exige confirmação de direitos no simulador. Sem publicação, cobrança, listagem real ou comissões; validação jurídica e backend pendentes.
- [~] D05 Sinopse, preço ilustrativo e leitura de primeiro capítulo fictício na prévia, inclusive obra futura paga; compra explicitamente indisponível. Autorização do conteúdo real pelo servidor e QA hospedado pendentes.
- [ ] D06 Compra/entrega/autorização por servidor e biblioteca de compras; não usar apenas ocultação visual.
- [ ] D07 Revisar titularidade, responsabilidade, direitos autorais, reembolso, proteção de menores e meios de pagamento antes de ativar.
- [~] D08 Princípio gratuito por padrão preservado no laboratório: nenhuma cobrança, paywall, anúncio ativo, dados financeiros ou rastreamento, e nenhum efeito em publicação, ferramentas ou leitura existentes. Política comercial final e QA hospedado pendentes.

## E. Garantia de qualidade e otimização
- [~] E01 Auditoria de cada aba e função, manual e automatizada; prints diferentes, temas, desktop/tablet/celular. (456 telas públicas/gates, 294 autenticadas em rodadas isoladas, 22 estados profundos adicionais; correções de overflow/contraste e fluxo administrativo no celular, inventários CSV e capturas. Falta revisão manual extensa, fixtures com dados completos, dispositivos reais, QA hospedado e regressão após banners.)
- [~] E02 Medir CPU, RAM, LCP, INP, CLS, rede, consultas, bundle e cache em QA isolado; comparar antes/depois. (80 navegações locais antes/depois em cinco rotas, desktop e celular, flags nos dois estados, cache frio/quente. Explorar JS transferido 396→245 KiB no teste local com flags; Auth fictício 26→2 no teste autenticado. Reader Pro: 24 navegações on/off em capítulo longo, 390px com CPU 4x e rede 1,6 Mbps/120ms e desktop, cache frio/quente, CLS 0 e nenhuma consulta relacionada antes do clique; PSS do Chromium e heap medidos, sem alegar INP/CPU real. QA hospedado/aparelho físico e demais rotas pendentes.)
- [~] E03 Corrigir vazamentos de memória, listeners/timers/URLs de objeto; acompanhar navegação longa e repetida. (Wallpaper: 113 asserções nos três tamanhos, 9 ciclos efeitos/vai-e-volta SPA no mesmo documento, URLs de objeto voltam a 0 após excluir mídia; Reader Pro: 48 ciclos estante/lista, zero crescimento de nós/listeners após GC; heap subiu cerca de 0,79 MiB de forma desacelerada, investigar retenção longa. Demais fluxos, timers e QA real pendentes.)
- [~] E04 Otimizar mídia e armazenamento, vídeo não deve atrasar a primeira renderização; testar aparelho lento. (Bancada Chromium 4× CPU/1,6 Mbps: 24 navegações antes/depois; vídeo privado sem tráfego extra, FCP mediano semelhante, leitura do arquivo em JS reduzida de ~1 MB para 12 bytes; 125 checks de mídia/cancelamento. Aparelho físico e Storage hospedado ainda pendentes.)
- [ ] E05 Testar políticas de acesso, cadastro, login, fila, proteção de dados e segurança no QA gratuito.
- [ ] E06 Integrar banners somente após auditoria e definição do Gabriel.
- [ ] E07 Regressão final, rollback, publicação autorizada e monitoramento; sem custos adicionais.

**Visual QA (17:25):** melhorar contraste e legibilidade, prévia 640×960 e modelo maior; capturas PNG separadas em resolução original, observar todas as telas em vez de mosaicos pequenos.

**Expansão de 18:36:** direção de UI e gratuidade em NOVA_VISUAL_AND_SUSTAINABILITY_DIRECTION.md; estudo de mascote em NOVA_MASCOT_POSE_STUDY.md. Não integrar mascote antes de qualidade profissional aprovada pelo Gabriel.

**Estado:** desenvolvimento na branch nova-edges-security; nenhum merge para produção. Guia técnico de mídia/monetização em NOVA_MEDIA_AND_SUSTAINABILITY.md. Checklist original e roadmap permanecem independentes.
