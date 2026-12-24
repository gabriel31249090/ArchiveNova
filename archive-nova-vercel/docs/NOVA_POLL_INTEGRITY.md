# Nova Edges — integridade de enquetes

Na inspeção de 157 políticas RLS de 61 tabelas no QA, uma política de voto continha uma comparação sempre verdadeira entre a opção e ela mesma. A opção de outra enquete poderia ser usada em inserção direta. Além disso, a permissão de escrita na tabela de opções permitia ao autor modificar o contador de votos diretamente. Os dois defeitos foram reproduzidos apenas em banco descartável local com dados fictícios; não há evidência de que tenham sido explorados em produção.

O site usa as funções existentes de criação de enquete e votação. A migração preserva essas funções e a interface: impede escrita direta das tabelas por clientes, corrige a política, exige relacionamento composto entre opção e enquete para todos os escritores e mantém o contador do trigger. Repetir o mesmo voto não modifica o total; mudanças de voto são serializadas, limitadas a 60 por minuto por conta e exigem conta ativa e acesso ao post. O valor do limite é inicial, não uma capacidade medida.

A migração para antes de alterar dados se houver votos historicamente conflitantes ou contadores incompatíveis; nenhuma exclusão ou correção de votos antigos é automática. Antes de aplicar em produção, verificar contagem de inconsistências, preparar backup e definir reconciliação com autorização do responsável. O bloqueio de escrita durante DDL também precisa ser programado conforme o volume real. Rollback planejado deve preservar dados e não reabrir os caminhos de escrita inseguros.

**Validação:** reprodução local anterior (2), 22 verificações isoladas de integridade, criação, alteração, repetição, permissão, visibilidade, limite, contadores, FK e isolamento; 42 migrações em ordem e agrupadas, 67 tabelas públicas, 157 políticas, nenhuma tabela pública sem RLS. As mudanças ainda não foram aplicadas ao Supabase hospedado de QA: a ferramenta pediu aprovação, que ficou pendente. Produção intacta.

Fontes técnicas: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e [PostgreSQL 17 constraints](https://www.postgresql.org/docs/17/ddl-constraints.html).
