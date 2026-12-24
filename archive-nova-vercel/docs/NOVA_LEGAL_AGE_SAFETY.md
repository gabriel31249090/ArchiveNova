# Nova Legal — proteção por faixa etária (rascunho técnico, 24/12/2026)

**Não publicado.** Avaliação preliminar de produto e engenharia, não parecer jurídico ou certificação de conformidade. O lançamento precisa de revisão por responsável legal e definição do controlador. Não contratar serviços pagos.

## Risco atual

O Archive Nova reúne leitura, publicação de obras, conteúdo comunitário, colaboração e recomendações. A preferência `hide_explicit` não é uma autorização de acesso a conteúdo adulto. Ela pode ser alterada pelo leitor e não controla todos os endpoints. As classificações editoriais não comprovam a faixa etária de uma conta. O site não deve depender de uma caixa “sou maior de 18” para liberar material proibido a menores.

## Requisitos de engenharia antes de liberar conteúdo restrito

1. Classificar riscos por funcionalidade (leitura, obras não classificadas, posts, imagens, comentários, convites de colaboração, mensagens, recomendações e anúncios). Diferenciar classificação editorial e restrição de acesso.
2. A experiência pública e de idade desconhecida deve excluir material restrito por padrão. Manter as obras já existentes e seus metadados privados intactos; não excluir conteúdo ou contas. Para obras restritas, bloquear também previews, OG, sitemaps, resultados de busca, feeds, detalhes, capítulos, exportações e links diretos. Definir critérios editoriais conservadores para conteúdo não classificado ou cuja classificação seja duvidosa.
3. O filtro deve ser aplicado por código e políticas de acesso no servidor/banco. Não confiar em CSS, preferências do cliente, claims editáveis, ou parâmetros da URL. Revisar RLS e todas as funções SECURITY DEFINER que retornam material, inclusive rotas de mídia e cache offline. Limpar snapshots previamente armazenados que não atendam à nova política.
4. Verificação de idade com nível de confiabilidade compatível com o risco. Não armazenar documentos, imagens faciais ou CPF como solução improvisada. Preferir atestado confiável de faixa etária, expiração e revogação, minimização de dados e recurso. Nenhum fornecedor gratuito foi confirmado. Enquanto não houver mecanismo confiável, não liberar conteúdo que exige comprovação de maioridade.
5. Verificar aplicabilidade das regras para funcionalidades de rede social, incluindo vinculação ao responsável legal, supervisão, proteção contra contatos prejudiciais e configurações protetivas por padrão. Não criar aprovação humana universal para cadastro; requisitos legais específicos de contas e funcionalidades devem ser tratados separadamente.
6. Não direcionar publicidade comercial a menores por perfilamento. Não usar dados de verificação de idade para publicidade. Revisar recomendações, contatos e descoberta de usuários, oferecendo transparência e segurança adequadas.
7. Implementar denúncia de conteúdo acessível, triagem, remoção quando necessária, notificação fundamentada, recurso, proteção contra abuso e fluxo de encaminhamento às autoridades competentes. Não coletar material ilegal de forma desnecessária.
8. Revisar aceites e avisos de privacidade por versão, exclusão de conta, prazos de retenção, segurança do contato de recuperação e linguagem acessível. Aceitar termos contratuais não substitui base legal adequada para cada tratamento.
9. Testes isolados com faixas etárias e conteúdo fictícios: visitante, idade desconhecida, adolescente, adulto verificado, evidência expirada/revogada, respectivos controles parentais, URL direta, API/Storage, busca, cache, troca de perfil, bloqueio/denúncia e regressão de navegação/edição segura. Nenhum documento real de usuário em QA.

## Fontes oficiais verificadas

- [Lei 15.211/2025 — ECA Digital](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm), especialmente arts. 9, 22–30.
- [Decreto 12.880/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12880.htm).
- [LGPD, art. 14 e princípios de tratamento](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).
- [ANPD — guia sobre mecanismos de aferição etária, dezembro de 2026](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes): orienta abordagem baseada em risco e informa cronograma de adaptação até 17 de março de 2027. Não significa dispensa das obrigações vigentes.
- [ANPD — escopo, orientações e cronograma ECA Digital](https://www.gov.br/anpd/pt-br/assuntos/eca-digital).

**Bloqueios:** confirmar controlador e contato público; avaliar enquadramento do produto com orientação jurídica; definir solução gratuita confiável ou manter conteúdo de acesso restrito bloqueado. Não anunciar conformidade antes de revisão e testes.

## Primeira etapa técnica (não ativada)

A migração `20261224035900_nova_public_age_guard_stage.sql` cria uma configuração privada, desativada por padrão. Quando ativada no ambiente isolado, visitantes e contas sem verificação recebem apenas obras GENERAL/TEEN de outros autores; preserva acesso do autor às próprias obras para gestão, sem apagar registros. Não existe liberação de conteúdo restrito por autodeclaração ou por role administrativa. A proteção cobre a função central de leitura, a view de cartões (inclusive quando utilizada por funções privilegiadas), perfil público/obra destacada/estatísticas e sitemap de taxonomia. O teste utiliza rótulos de classificação e texto fictício inofensivo, sem conteúdo adulto. 22 verificações nativas passaram em duas execuções; processamento de conteúdo comunitário, clássicos, outros RPCs, uploads, caches locais, adequação editorial e revisão jurídica ainda são bloqueios para ativação. Não confundir esta etapa com verificação etária ou conformidade.
