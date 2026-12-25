# Nova Legal / Edges — denúncias e moderação

O formulário de denúncias de obras e comentários e a fila de moderadores já existem. A revisão encontrou inconsistências na autorização e na gravação dos relatos: as permissões diretas de tabela não refletiam o contrato do RPC, o RPC não verificava a visibilidade de todos os alvos, e a regra de limite para usuários também afetava a inserção interna do NovaShield. Não há evidência de exploração em produção.

A migração preserva o formato do RPC, os seis motivos oferecidos pela interface e o fluxo de moderação. Exige conta ativa, valida acesso ao conteúdo, separa inserções internas, impede alterações diretas do relato e aplica o limite existente de seis novos relatos por hora por conta. Repetições idênticas enquanto o relato está aberto são idempotentes e não consomem outra vaga; motivos iguais em alvos diferentes não são tratados como duplicação. Para moderadores, decisões continuam no RPC com auditoria, sem alteração de relatos fechados ou criação de eventos de auditoria para alvos inexistentes. Nenhuma denúncia anterior é removida.

Na interface, cancelar um relato limpa o rascunho, novos relatos começam com motivo inicial e detalhes vazios, erros aparecem no próprio formulário, e uma tentativa limitada conserva o texto para correção. O aviso desaconselha o envio de informações pessoais desnecessárias. Membros não autenticados continuam encaminhados ao login; o canal por e-mail previsto no rascunho jurídico ainda precisa de validação operacional e de privacidade.

## Evidência

- PostgreSQL local descartável com usuários e conteúdo fictícios: teste transacional de acesso, motivos, alvo, idempotência, limites, gravação interna, fila, resolução, auditoria e isolamento. Executado duas vezes, com rollback. Teste de gravação interna reproduz a inserção esperada pelo scanner, não simula seu algoritmo.
- Todas as 48 migrações passaram em sequência e agrupadas (67 tabelas públicas, 157 políticas, nenhuma tabela pública sem RLS).
- 24 verificações em Chromium a 390 e 1280 pixels, API simulada localmente, draft cancelado, erro de limite, reenvio e sucesso; captura visual não demonstrou recorte no viewport móvel.
- TypeScript e compilação de produção local aprovados.

Estágio: código na branch de desenvolvimento. Ainda não aplicado ao banco hospedado de QA; faltam teste real de fluxo autenticado e validação do canal público. Não executar a migração em produção sem backup, autorização e teste de regressão. A meta de capacidade da fila de cadastro não é medida por estes testes.
