# Nova Edges — auditoria das dependências (24/12/2026)

Auditoria npm da árvore instalada na branch de desenvolvimento: três pacotes de produção sinalizados (um crítico, um alto, um moderado); isso indica versões afetadas, não prova exploração. A branch main ainda tinha as versões antigas na leitura do manifesto. Prioridade: validar hotfix independente antes de liberar mudanças de infraestrutura e cadastro.

| Dependência | Antes | Depois |
|---|---:|---:|
| Next.js | 16.3.4 | 16.5.3 |
| Mammoth | 1.10.0 | 1.13.1 |
| sanitize-html | 2.17.7 | 2.19.0 |
| @types/sanitize-html (desenvolvimento) | 2.16.1 | 2.16.2 |

O lockfile registra as dependências transitivas. A segunda auditoria completa, incluindo desenvolvimento, retornou zero avisos conhecidos. Isso não prova ausência de falhas desconhecidas. A rota de imagens sociais existente utiliza Edge ImageResponse, e algumas condições de avisos específicos não foram demonstradas no app. Nenhuma exploração do site ativo foi tentada.

Referências: [Next.js advisory 1](https://github.com/advisories/GHSA-vcvr-r3jv-pc5j), [Next.js advisory 2](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [Mammoth](https://github.com/advisories/GHSA-fp33-4hh4-xjj5), [sanitize-html](https://github.com/advisories/GHSA-8g6g-w2rq-xcmc). Dependências de desenvolvimento também passaram na auditoria após atualização dos tipos.

## Testes isolados após atualização
- TypeScript e builds completos com URLs de fixture diferentes: passaram.
- XSS em HTML e renderização: 69 verificações.
- GoTrue real local + Next + PostgreSQL + SMTP local: 78 verificações.
- Cache de sessão e exportação privada: 35 verificações HTTP.
- Sobrecarga local limitada: 15 verificações, 114 solicitações, máximo 8 simultâneas; 0 chamadas redundantes ao banco na rodada de 40 polls repetidos.
- Importação real de documentos sintéticos: 23 verificações HTTP.
- Leitor offline e privacidade: 17 verificações no navegador.
- Minuta legal em 390 e 1280 px: 14 verificações no navegador.

Total de verificações acima: 251 (algumas são regressões, não funções independentes). Ambiente local Node 24; runtime de produção previsto Node 22 deve ser compilado e validado na Vercel antes da implantação. Nenhuma alteração em produção, sem custo contratado.
