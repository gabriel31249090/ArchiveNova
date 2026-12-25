# Nova mascot — estudo de poses e movimento
24/12/2026 | protótipo visual a partir das referências de Gabriel.

## Anatomia estilizada e silhueta
- Capuz angular assimétrico; rosto escuro opaco com estrela magenta.
- Forma compacta (proporção de pelúcia), pernas curtas e pés sustentando o personagem.
- Braços devem nascer dentro do volume do tronco e mangas cobrir a junção; nenhum elemento flutuante.
- Manto aberto, com forro interno, curva suave e bainha arredondada.
- Cauda deve nascer atrás do corpo; ponta em estrela acompanha a curva e não se move como poste rígido.
- Livro é acessório independente com dobradiça e páginas, não parte da anatomia.

## Inspeção em T-pose
1. Frente: leia largura dos ombros, simetria estrutural e união manga/tronco.
2. Lado: verifique inclinação da cabeça, profundidade do capuz e centro de gravidade sobre os pés.
3. Retire o livro da silhueta durante o estudo, mantendo-o no modelo como acessório.
4. Volte às poses naturais: braços próximos ao tronco, mãos integradas às mangas, pés no chão.

## Ações e intenção
- Idle: leve respiração no torso; pequenos ajustes do capuz e atraso na ponta da cauda.
- Em pé: peso sustentado pelas pernas curtas; não movimentar o corpo inteiro para gestos.
- Aceno: movimento principal do ombro/punho, tronco quase estável; evitar atravessar o capuz.
- Leitura: abrir o livro pela lombada, mãos próximas às bordas, cabeça inclinada e cauda em repouso relativo.
- Pulo: antecipação com compressão, impulso, trajetória parabólica, contato e recuperação (coreografia animada, não simulação dinâmica). Pés devem tocar o solo antes de nova ação.
- Cauda: cadeia de cinco ossos com pesos interpolados e fase de movimento defasada; estrela presa ao osso final.

## Referências técnicas
- Blender 4.3 Armature Modifier: https://docs.blender.org/manual/en/4.3/modeling/modifiers/deform/armature.html — deformação de malhas por grupos de vértices.
- Blender Pose Mode: https://docs.blender.org/manual/en/3.5/animation/armatures/posing/introduction.html — diferenciar pose de repouso e posição animada.
- Pixar, Acting with Contact in Ratatouille: https://graphics.pixar.com/library/CartoonCollision/paper.pdf — referência de contato visual, continuidade da forma e interação personagem/objeto; não usar modelos ou animações do filme.

## Critérios para o site e produto físico
- Revisão quadro a quadro nas poses extremas, especialmente braços, capuz, pernas e cauda.
- Exportar clipes editáveis e verificar GLB reimportado. Otimizar a malha do site separadamente, manter arte original de alta qualidade.
- Não rodar animações continuamente em páginas longas. Respeitar movimento reduzido e visibilidade, fallback poster.
- Plushie: forma original, braços e cauda integrados, estrelas bordadas e sem adereços rígidos, capuz costurado. Molde de fabricação, tecidos, segurança e protótipo físico ainda pendentes.
