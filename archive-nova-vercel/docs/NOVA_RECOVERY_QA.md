# Nova Legal — recuperação de conta (prévia isolada)

A recuperação foi implementada como funcionalidade opcional, com flags desligadas por padrão. Ela é separada da criação da conta; não adiciona confirmação obrigatória ao cadastro. O endereço da conta não é tratado como propriedade comprovada só porque o cadastro foi criado por um administrador.

## Fluxo

- A tela de recuperação solicita o e-mail ao Supabase Auth. A resposta visual é genérica, inclusive em caso de falha, para não revelar a existência de contas; há espera de um minuto na interface. O limite do fornecedor continua obrigatório (a espera local não substitui rate limit no servidor).
- O link de recuperação usa token de uso único do Supabase. O callback validado força a rota de alteração de senha, emite prova assinada e temporária em cookie HttpOnly, Secure, SameSite=Strict, vinculada ao usuário e à sessão. A tela e a API validam sessão, prova, origem e tamanho do corpo; nenhum e-mail, senha ou token é registrado nos logs da aplicação.
- Após alterar a senha, a API remove a prova e solicita logout global. A revogação de refresh tokens é distinta da validade residual de JWTs. A API informa se o logout foi confirmado.

## Configuração pendente (somente QA primeiro)

1. Configurar `NOVA_RECOVERY_ENABLED=true`, `NEXT_PUBLIC_NOVA_RECOVERY_ENABLED=true` e um segredo independente `NOVA_RECOVERY_SECRET` (32+ bytes). Nunca enviar o segredo para o cliente ou commit. As flags devem permanecer desligadas até que o e-mail, o fluxo de sessão, a recuperação e os limites sejam validados.
2. Configurar no projeto QA o Site URL e a URL permitida de retorno do ambiente de teste. Não apontar QA para produção.
3. No template de recuperação de senha, usar o formato da documentação oficial Supabase:
   ```
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/update-password
   ```
4. Testar com Mailpit local ou caixa de teste expressamente autorizada. Nunca disparar carga de e-mails reais; verificar expirado, reutilizado, erro de entrega, perda de sessão, tentativa de mudança sem prova e revogação de outras sessões.
5. Configurar entrega transacional própria. O SMTP padrão do Supabase restringe destinatários a integrantes da organização e não é indicado para público em produção. Candidatos gratuitos: [Brevo](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) (300 envios/dia segundo seu plano Free), [Resend](https://resend.com/pricing) (100/dia no plano gratuito, verificar domínio e cota mensal), [Gmail](https://support.google.com/mail/answer/22839) (limites de conta pessoal, inadequado para volume elevado). Não foi contratada nem configurada nenhuma opção; confirmar domínio/remetente, limites, condições e ausência de cobrança antes de usar. Não enviar e-mail para cada cadastro; recuperação só a pedido do usuário.
6. Validar o fluxo de exclusão e alteração de e-mail, política de privacidade e taxa de recuperação antes do lançamento. A prova de sessão é curta; o token de e-mail é consumido pelo provedor. Não declarar proteção absoluta contra revogação imediata de JWT.

## Fontes

- [Supabase: autenticação por senha e recuperação](https://supabase.com/docs/guides/auth/passwords)
- [Supabase: SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase: testes de autenticação](https://supabase.com/docs/guides/auth/testing-auth-flows)

Ensaios locais: 11 verificações de prova, 18 verificações HTTP de alteração e 18 de interface desktop/mobile; regressão do callback 31, build e TypeScript aprovados. Provedor de Auth e e-mails simulados; não há evidência de entrega real, nem mudança na produção.

**Atualização:** integração com GoTrue v2.200.0 real instalado localmente, mesma versão identificada no QA, passou com uma caixa SMTP exclusivamente local. O fluxo real gera o token_hash, valida o link, altera a senha, encerra a sessão e rejeita reaproveitamento. Nenhum e-mail foi enviado externamente. A entrega por um provedor de SMTP público e a validação hospedada continuam pendentes.
