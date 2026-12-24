# Nova Frame Collection — Archive original e molduras temáticas

Pedido de Gabriel em 24/12 às 17:29: temas de molduras para botões e interface (medieval, vitoriano, cozy, lo-fi, praia), feitos com CSS. Contas recém-criadas iniciam com a aparência padrão Archive.

## Referências consultadas e decisões
- [MDN: CSS backgrounds and borders](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Backgrounds_and_borders) — sombras internas/externas, fundos em camadas e bordas; não usar filtros excessivos ou imagens externas.
- [MDN: border-image](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/border-image) — molduras com cantos e bordas escaláveis; neste caso preferir gradientes e box-shadow com raio consistente e foco visível. Não requer baixar imagens.
- [Pico CSS: CSS variables](https://picocss.com/docs/css-variables) — tokens de raio, borda e sombra separados do conteúdo e da paleta.
- [98.css](https://jdan.github.io/98.css/) — aparência tátil e estados pressionados inspiram volume lo-fi; nenhuma biblioteca copiada ou instalada.
- [Classic CSS repo](https://github.com/incasedev/Classic-CSS) — referência conceitual de variações históricas; estilos próprios escritos, nenhuma dependência externa.

## Implementação
- Seis opções independentes: Archive original (sem sobrescrever CSS existente), Medieval (bronze/rebites), Vitoriano (moldura dupla e cantos assimétricos), Cozy (contornos suaves/costura de painel), Lo-fi (sombra gráfica colorida), Praia (bordas arredondadas e mar). Tokens CSS de sombra, formato, detalhe e contorno; nenhuma imagem, fonte, script ou pacote de terceiros.
- Aparência → Molduras e botões: cartões de prévia real e combinação sugerida opcional com as paletas existentes. Selecionar uma moldura não muda a paleta, fundo, texto, dados do autor ou tema do papel de leitura. Decorações seletivas em botões, ações de leitor, landing, menus e painéis; estados primário, erro, desabilitado e selecionado preservados, foco visível, opção Alto contraste prevalece, forced-colors elimina detalhes decorativos. Sem animação nova.
- O novo campo frame tem whitelist local; JSON legado ou inválido cai para Archive original; reset restaura visual clássico. Após confirmação do cadastro (fluxo direto ou Nova Queue com login confirmado), gravar preferência original da nova conta neste navegador, sem sobrescrever a preferência de visitante/contas anteriores. Sessão ativa escolhe o escopo local; dados existentes sem escopo continuam podendo usar preferências antigas do dispositivo. Sem sincronização remota, nenhuma mudança em autenticação/SQL ou envio de preferências ao servidor. Em navegador novo a aparência sem personalização é sempre Archive original.

## QA e limites
- Testes locais do valor padrão, compatibilidade, validação, dois perfis, visitante separado e preservação de preferências. Testes Chromium com backend sintético, 320/390/1366, tema claro/escuro, estado selecionado, persistência/reload, restauração, foco, forced-colors, combinação e cadastro confirmado em fixture. Não prova sincronização entre dispositivos ou cadastro hospedado.
- Próximo: auditoria em rotas/estados reais no QA gratuito e performance de sessão longa, incluindo qualquer tema opcional. Não publicar esta etapa na produção sem validação.
- Evidência: 19 verificações de preferência/escopo, 218 verificações de interface e cadastro direto com fixture, 12 varreduras axe sem violações, 572 regressões de aparência (17 axe adicionais), 71 regressões de papel de parede, 40 regressões de mensagens e limite de login. Build e TypeScript passaram, sem nova dependência.
- Também compilada a variante Nova Queue com flag apenas local: 77 verificações adicionais e 12 varreduras axe; entrada admitida, aceite dos termos, cadastro e login de fixture seguidos da aparência original. Nenhum cadastro real ou mudança de configuração hospedada. Total 997 verificações (incluindo regressões), 41 varreduras axe.
