# Nova Edges — segurança das propostas de publicidade

Status: código de desenvolvimento testado com PostgreSQL e navegador locais
isolados. Não ativa campanha, não envia email, não altera dados de produção.

## Correções
- Antes, a inserção direta permitia escolher o estado da própria proposta,
  enviar URL com esquema ativo e observações acima do limite da interface.
  Agora o RPC exige usuário ativo, intake aberto, texto limitado, contato em
  formato de e-mail e URL http(s) pública sem credenciais. Nenhum link é
  visitado pelo servidor. O estado inicial é controlado pelo banco.
- Propostas abertas idênticas retornam o mesmo identificador. Até seis novas
  propostas por conta em 24 horas; tentativas idênticas não consomem outra vaga.
  A decisão transacional é serializada, sem alteração de dados históricos.
- Estado administrativo por RPC autenticado exclusivo de admin e auditado,
  com dropdown no painel existente. Aprovar uma proposta não ativa campanha,
  não aprova uma conta de usuário e não envia mensagem externa.
- Formulário preserva os dados se houver erro, mostra limite/fechamento,
  evita envio duplo, valida link e limpa dados administrativos na troca
  de conta. Links inválidos históricos não são clicáveis.
- Em 1366 px o cabeçalho administrativo ultrapassava o documento (1499 px).
  O menu responsivo agora agrupa as abas autenticadas em telas de notebook;
  no celular, menu com rolagem e todos os destinos acessíveis.

## Testes locais
- Defeito anterior reproduzido com conta/solicitação fictícia em transação revertida.
- 55 migrações sequenciais e agrupadas; 67 tabelas públicas, 160 políticas
  públicas e nenhuma tabela pública sem RLS. Oito sessões simultâneas
  por modo submetendo a mesma proposta resultaram em uma proposta e um
  registro de cota.
- 45 verificações de navegador em 320/390/1366 px com leitor e administrador
  simulados, incluindo duplo envio, status, limite, menu, URL inválida, fechamento
  e ausência de overflow. Regressões adicionais: 39 biblioteca/preferências
  e 38 métricas/banners. TypeScript e build aprovados.
- Testes em navegador com Auth/PostgREST hospedado e fixture autorizada
  ficam pendentes. A migração deve preceder o cliente atualizado; preservar
  backup e rollback. O usuário ainda definirá os banners definitivos.
