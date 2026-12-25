# Nova Edges — mídia de posts e preferências de notificações

## Problema constatado

O esquema existente usa `post-media` público. A opção Seguidores protege o registro do post, mas as imagens enviadas pelo formulário recebem links públicos independentes da visibilidade. Não chamar isso de privado. Mesmo sem RLS para leitura do post, um link previamente conhecido pode continuar acessível. Os dados existentes não foram alterados. O editor legado passa a mostrar um aviso quando imagens forem adicionadas a um post para seguidores.

## Correção incremental em QA

- Bucket novo `post-media-private`, privado, limite original de 10 MiB por arquivo, formatos JPEG, PNG, WebP, GIF. Apenas conta ativa envia para sua própria pasta UUID; sem sobrescrita por UPDATE. O proprietário pode excluir sua própria mídia.
- Referências internas com UUID do autor e do arquivo, verificadas também em trigger. Um usuário não pode vincular a mídia privada de outro a uma publicação pública que ele controla.
- A leitura por terceiros exige referência publicada e passa pela mesma função `can_read_post` que governa a visibilidade, seguidores, bloqueios e status da conta. Post removido perde a autorização de leitura de terceiros. O proprietário continua podendo acessar seu próprio arquivo.
- API usa a sessão atual e a política RLS do Storage, sem chave privilegiada. Retorna 404 genérico se não autorizado e redireciona apenas para a origem e o caminho esperados do próprio Supabase, com URL assinada de 30 segundos. A resposta de redirecionamento é privada, `no-store`, `no-referrer`; uploads novos usam cache-control 0. Uma URL assinada pode ser compartilhada durante sua validade, portanto não prometer revogação instantânea de um link já emitido.
- Mantém compatibilidade com URLs antigas; a flag de upload novo `NEXT_PUBLIC_NOVA_PRIVATE_POST_MEDIA` fica desligada por padrão e o preview protegido não pode habilitá-la inadvertidamente. A migração de imagens antigas e validação hospedada com Auth e Storage reais ainda são necessárias. A validação de MIME no cliente e no bucket não é uma inspeção completa do conteúdo dos arquivos; planejar validação binária server-side, quotas e limpeza de órfãos. Não anunciar resolução completa de privacidade ou segurança de uploads.

## Falha de notificações encontrada durante o teste

A migration de reconciliação substituiu a função de preferências por código que acessava `work_updates` e `beta_reader`, colunas inexistentes no esquema QA. Resultado: tentativa legítima de seguir outro usuário falhava dentro do trigger de notificação, mesmo para uma categoria diferente. Correção usa as colunas reais `chapters` e `collaborations`, preservando as preferências atuais e as notificações de convites beta. Nenhum dado de produção foi consultado para confirmar comportamento de usuários ativos.

## Verificação

- 36 migrations em PostgreSQL nativo, individual e em lote; 11 testes do predicado de mídia e 6 de preferências por rodada. A mesma bateria de 17 checks passou no banco QA hospedado, sem arquivos reais; rollback confirmado (0 usuários, posts, notificações e objetos), bucket novo privado.
- 11 verificações de RLS em tabela Storage **simulada localmente**, incluindo pasta alheia, nome inválido, atualização, acesso de seguidores e objeto removido. Não representa transferência real de arquivo ao serviço hospedado.
- 24 verificações de URL e formatos, 13 HTTP do caminho de mídia com Storage fictício, 16 Chromium (upload fictício, referência interna no post de seguidores, visualização desktop/mobile), 29 de cache, 35 regressões HTTP de sessão e 8 de URL no perfil. TypeScript e build passaram. Teste detectou cabeçalho global que sobrescrevia `no-referrer`; a rota ganhou exceção explícita antes de passar.
- Pendente: upload/download reais no QA protegido com contas sintéticas, migração de antigos links de posts de seguidores, novos limites de uploads, validação de conteúdo, remoção de órfãos e política de idade para mídias. Sem implantação em produção.
