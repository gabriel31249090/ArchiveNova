# Importação de documentos: menor cópia de buffers

O importador já limitava o corpo real (4.400.000 bytes), mas antes
guardava todos os fragmentos, copiava para um segundo buffer e criava
uma Response para o parser nativo. A nova implementação passa
um stream limitado diretamente ao mesmo parser. O leitor cancela ao
ultrapassar o limite, inclusive sem Content-Length ou com valor falso.
O erro 413 é mantido mesmo quando o parser encapsula o erro de stream.
O leitor é liberado em sucesso, cancelamento e erro.

Não muda o formato dos arquivos, limites da API, autenticação,
rate limiting, processamento de PDF/DOCX ou sanitização. O parser
nativo ainda guarda o resultado em memória, portanto não é upload
de tamanho ilimitado.

## Benchmark isolado

Node 24.24.0 local; 3 uploads simultâneos sintéticos de 4 MiB cada,
gerados em fragmentos de 64 KiB, cinco processos independentes por
variante. Mediana das amostras de pico capturadas no processo:

| Medida | Antes | Depois |
|---|---:|---:|
| Incremento de arrayBuffers | 75.498.828 B | 37.749.075 B |
| Incremento RSS | 73.138.176 B | 35.651.584 B |

Aproximadamente 50% menos memória de buffers e 51% menos RSS incremental
neste fixture, não garantia de memória ou custos na Vercel. RSS pode
variar com GC e alocações nativas; o tempo foi variável e não é usado
como promessa de velocidade. Não equivale ao pico total de PDF/DOCX
ou 300 uploads/cadastros simultâneos.

## Verificações

- 25 verificações de proteção (limite exato, fragmentos de um byte,
  falsificação de comprimento, cancelamento, erros de rede e liberação
  do leitor, DOCX inválido).
- 35 verificações HTTP compiladas do importador, incluindo TXT de
  exatamente 4 MiB, 4 MiB + 1 rejeitado, permissões, formato, XSS,
  DOCX/PDF e rate limit.
- 9 verificações por processo de benchmark; compilação e TypeScript passaram.
- Reproduzir com `node --experimental-strip-types --expose-gc scripts/nova-queue-qa/import-memory.mjs`.
  Para a comparação use a versão do módulo do commit anterior como
  argumento opcional de caminho absoluto.

Falta verificar o perfil de memória na hospedagem e a descompressão
de arquivos complexos. Nenhuma mudança no site publicado.
