# Nova Experience — pequenas surpresas (24/12)
 
## Design e escopo
- Três microeventos vetoriais próprios: estrela cadente, gato espiando e brilho de livro. Sem áudio, vídeo, imagens baixadas, bibliotecas adicionais, WebGL, rastreamento ou requisição adicional.
- Apenas na área decorativa da landing e no rodapé interno do cartão de boas-vindas da home. Não há instância em leitor, Writer, busca, biblioteca ou administração. SVGs são ocultos da árvore de acessibilidade e não capturam entrada.
- Uma tentativa por montagem elegível, após doze segundos visíveis; probabilidade de 18% (6% para cada variante), duração máxima de 3,2 s, sem repetição em loop. Cooldown local de 20 minutos (compartilhado entre abas; Web Locks arbitra quando disponível; em navegadores sem esse recurso há apenas a checagem local síncrona, sem garantia de atomicidade entre abas). Se o armazenamento estiver bloqueado, nenhum evento aparece.
- Controle gratuito e independente em Aparência > Movimento e efeitos > Pequenas surpresas. Preferência validada e separada por conta conforme o sistema local de aparência. Pausar a ilustração, reduzir/desligar efeitos, alto contraste, preferência de movimento reduzido do sistema, economia de dados, aba oculta ou saída do viewport cancelam o evento.
- Flag de compilação NEXT_PUBLIC_NOVA_SURPRISES=false, sem mudanças na produção.

## Evidência
- 22 verificações unitárias de distribuição, limites, expiração e entradas inválidas.
- 19 verificações de preferências por conta, restauração e preservação de configuração anterior.
- 54 verificações Chromium local com backend simulado (320, 390 e 1366 px): três variantes, dimensões de layout estáveis, separação do botão da home, sem captura de pointer, remoção após duração, reload respeitando cooldown, supressão com opções e preferências do sistema, ausência em páginas de leitura/escrita e cancelamento ao mudar movimento reduzido durante o evento. Os timers são acelerados exclusivamente no teste; duração original verificada em unidade. Capturas PNG inspecionadas.
- Compilação com recurso habilitado e TypeScript passaram. Teste separado do build com recurso desligado verifica ausência do slot e opção.
- Limitações: não mede CPU/RAM em aparelhos físicos nem garante comportamento idêntico em todos os navegadores. Sem inferência sobre capacidade hospedada. A auditoria E01–E05 continua pendente.

Atualização posterior: a extensão com visitas do mascote está documentada em NOVA_MASCOT_VISITORS_QA.md; as garantias de zero rede se aplicam aos três eventos originais SVG.
