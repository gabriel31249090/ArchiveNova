# Nova Legal — aceite versionado (em QA)

- O cadastro mantém a versão e o horário aceitos em `app_metadata` gerado pelo servidor; o usuário não pode alterá-los por `user_metadata`.
- A nova API privada valida a sessão com GoTrue, exige origem do site, corpo JSON pequeno e aceite explícito da versão atual. IDs, horários e versões diferentes fornecidos pelo cliente não são aceitos.
- Histórico privado por usuário e versão, sem sobrescrever horário original. O acesso SQL é exclusivo do papel de serviço; a exclusão da conta remove os registros relacionados. O tratamento de eventual retenção legal ainda precisa ser definido.
- A versão deve ser aprovada, configurada no servidor e no banco, e corresponder ao documento imutável efetivamente mostrado. O componente de aceite apresenta somente uma demonstração desabilitada na minuta. Nenhum aceite da minuta é válido.
- Desativado por padrão: `NOVA_LEGAL_REACCEPT_ENABLED` não configurado e `nova_legal.settings.enabled=false`. A flag `NOVA_LEGAL_DRAFT_PREVIEW=true` também impede a API de aceitar termos. Não ativar em produção antes da aprovação jurídica, identidade do controlador, revisão dos documentos e validação de toda a jornada.
- Pendente: conectar o componente ao documento final, notificar contas existentes sem bloquear leitura pública, definir políticas de retenção, testar no Auth hospedado isolado e aprovar a estratégia de aplicação de regras nas ações autenticadas.

## Verificações
- 33 migrações locais nativas, em ordem individual e em lote; 16 verificações de aceite por rodada, transações revertidas.
- 78 verificações totais com GoTrue real v2.200.0 local, rotas Next e PostgreSQL (inclui 15 novas de aceite). O gateway PostgREST é um adaptador local; não representa teste do Auth hospedado.
- TypeScript e build passaram; 14 verificações Chromium da minuta em 390 e 1280 px, inclusive checkbox e botão desabilitados.
- A implantação isolada Vercel do commit anterior b598069... respondeu HTTP 200 em `/api/qa-status` com banco QA conectado; cadastro e recuperação desligados. Nenhuma mudança em produção.
