# Nova Experience — mídia pessoal e sustentabilidade

Referência visual: [Root](https://www.rootapp.com/), [personalização de temas e perfis](https://www.rootapp.com/blogs/root-v1). Inspirar-se na liberdade de personalização, não copiar identidade ou recursos de voz/chat desnecessários.

## Personalização (etapas propostas, não publicadas)
- [ ] Papel de parede particular: imagem enviada pelo próprio usuário, com prévia, ajuste de enquadramento e opacidade, reset, armazenamento local (IndexedDB), sem URL remota arbitrária.
- [ ] Vídeo local de fundo opcional: limite inicial de 8 MB e 15 segundos, MP4/WebM, sem áudio, poster estático decodificado uma vez, persistência no dispositivo e descarte de URLs de objeto; números são limites de engenharia a validar em QA.
- [ ] Não iniciar download/reprodução no carregamento crítico: poster primeiro, carregar após conteúdo principal, apenas quando visível e quando a pessoa habilitar movimento; fallback para economia de dados, preferência de movimento reduzido, falha do codec e aba em segundo plano.
- [ ] Permitir excluir/substituir mídia imediatamente. Não compartilhar papel de parede privado com visitantes nem transmitir a mídia local ao servidor. Explicar que preferências locais podem ser vistas em um dispositivo compartilhado.
- [ ] Auditar avatar/banner atual: hoje recebe URLs externas; GIF pode ser exibido, mas não há garantia de limite ou pausa, nem upload seguro dedicado. Não prometer que a animação funciona em toda a plataforma.
- [ ] Para mídias públicas de perfil: upload autenticado para bucket dedicado, com isolamento por dono, tamanho/dimensões/tipo e assinatura de arquivo validados, nenhuma mídia SVG/HTML executável, MIME verdadeiro, quotas e limite de taxa, remoção e moderação. Confirmar capacidade/cotas gratuitas antes de hospedar, sem contratar serviços.
- [ ] Gerar versões compactas e poster estático para GIF/vídeo, preferir WebP/AVIF ou vídeo curto quando compatível, nunca animar todos os avatares da busca/feed; avatar estático por padrão em listas, reprodução opcional no perfil.
- [ ] Testar falha de armazenamento, codec, autoplay, redução de movimento, baixa banda, tela pequena, reentrada e ausência de downloads desnecessários; medir LCP/CLS, memória e banda antes/depois. Não usar dados reais como fixtures.
- [ ] Editor de cores/gradientes com teste de contraste, perfis e molduras acessíveis; nenhum bloqueio de escrita/leitura por assinatura.
- [ ] Sincronização de preferências de conta somente após validação de RLS e separação entre preferências privadas e perfil público.

## Receita sem paywall
O Archive Nova já possui /support (configuração de apoio direto ao projeto e aos autores) e /advertise (solicitação de publicidade e administração de campanhas). Nenhum meio de pagamento ou anúncio é ativado por este documento.
1. Prioridade: Nova Patron, contribuição voluntária, distintivo opcional; manter criação, publicação, leitura e personalização básica gratuitas. Verificar responsável e meios de pagamento antes de configurar.
2. Nova Partners: patrocínio de livrarias, editoras ou eventos literários, apenas em posições identificadas, sem comprar ranking orgânico. Começar com contato comercial e revisão manual; publicidade não deve obstruir texto ou editor.
3. Futuro: vitrine de originais/ebooks licenciados, com comissão transparente, autor controla venda e direitos. Não monetizar fanfics de terceiros sem autorização; avaliar contratos, tributos, idade mínima e direitos autorais antes de ofertar.
4. Só considerar anúncios de rede depois de revisar as políticas, segurança de conteúdo gerado pelo usuário, consentimento e regras aplicáveis a menores. Sem anúncios personalizados para menores, pop-ups, intersticiais ou trackers no editor.
5. AdSense: [idade mínima e responsável](https://support.google.com/adsense/answer/14230?hl=pt-BR), [conteúdo gerado pelo usuário](https://support.google.com/adsense/answer/1355699?hl=pt-BR). Aprovação e receita não são garantidas; não criar conta, receber dinheiro, ativar serviço ou realizar contrato até decisão explícita do titular/responsável.
6. Métricas: receita de apoio/patrocínio, custos reais, visitas, retenção, taxa de abandono e cliques identificados; não inventar números. Não retirar funcionalidades existentes.

## Vitrine e prévia de obras — requisitos de Gabriel
- Autor escolhe obra pública gratuita ou obra original licenciada à venda; nunca converter conteúdo existente automaticamente.
- Página pública com sinopse, metadados, primeira parte/capítulo gratuito e indicação clara de preço e acesso. Minisséries e livros usam a mesma regra.
- Compra, verificação de titularidade, direito a reembolso, entrega e permissões são um módulo separado: acesso definitivo controlado no servidor, nunca por CSS/JS ou esconder botão. Não iniciar cobrança nem ativar pagamentos agora; responsabilidade e regras devem ser alinhadas.
- Buy Me a Coffee como referência de experiência (apoio de valor livre); Nova Patron e Nova Partners preservam o acesso básico e a personalização gratuitos. Não é necessário criar conta externa para planejar a interface.

## Auditoria de desempenho final solicitada por Gabriel
Após implementar os recursos e antes de lançar: comparar commit-base e candidato nos mesmos cenários isolados; usar dispositivos/tamanhos equivalentes, cache frio e quente, perfil anônimo e autenticado de QA. Medir memória JS/total dos processos quando disponível, CPU e long tasks ao rolar, tempo de abertura, LCP/CLS/INP (interações reais), quantidade e peso das requisições, cache e banda, queries e payloads. Amostrar home, explorar, leitura longa, Writer com imagens, perfil com mídia e navegação repetida. Verificar que mídias e animações param fora da tela, que não há listeners/timers/URLs de objeto acumulados e que imagens/vídeos não bloqueiam o primeiro conteúdo. Reportar medidas com condições e limites reais, inclusive celular lento/emulação versus aparelho físico. Corrigir regressões, repetir testes e preservar funções ou saves. Nenhuma publicação na main/produção até validação e autorização necessária; commits e previews isolados não são o site público.
