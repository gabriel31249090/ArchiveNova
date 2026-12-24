# Otimização de imagens de comunidade — QA

O feed carregava imediatamente todas as 30 imagens, mesmo fora da tela.
Nesta etapa usamos lazy loading nativo, decodificação assíncrona e espaço reservado
no mosaico. Uma imagem individual permanece inteira na área reservada; os
mosaicos preservam a composição de 2–4 imagens e os links para os originais.
Avatares secundários e anúncios também são adiados; o avatar principal e a
prévia de upload continuam disponíveis imediatamente. Imagens externas nos
elementos alterados não recebem o Referer. O servidor não faz proxy nem busca
imagens arbitrárias; a rota de mídia privada continua a validar autorização.

## Evidência isolada, Chromium real com RPC e imagens fictícias

| Largura | Antes: requisições iniciais | Depois | Redução inicial |
|---|---:|---:|---:|
| 390 px | 30 | 8 | 73% |
| 1280 px | 30 | 6 | 80% |

- 24 verificações de feed individual + 42 de mosaicos (36 imagens totais);
  todas as imagens carregaram após rolar a página; confirmação de ausência de
  Referer nos pedidos da imagem e links originais preservados.
- 36 regressões de cadastro e 16 de publicação de mídia privada (upload real
  simulado por stub, sem serviço remoto); compilação e TypeScript passaram.
- Capturas de mosaicos sintéticos em 390 e 1280 px inspecionadas.

A redução mede pedidos iniciais no fixture, não bytes, CPU, memória, latência
ou economia reais da hospedagem. Não equivale a redimensionamento/compressão
dos uploads, formatos adaptativos ou teste nas plataformas físicas. A tarefa
de imagem permanece parcial até avaliar tamanhos de arquivo e cache, sem
alterar o original do usuário ou comprometer mídia privada.
Nenhuma alteração em produção; custo adicional R$ 0.
