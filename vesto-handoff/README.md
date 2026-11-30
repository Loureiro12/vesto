# Vesto — pacote de handoff

Gerado em 30/11/2026 a partir do canvas de design.

## Conteúdo

- `index.html`: galeria das 34 telas, agrupadas por área. Comece por aqui.
- `telas-png/`: uma imagem por tela, 780 x 1688 px (390 x 844 em 2x).
- `telas-html/`: um HTML estático por tela, com os estilos exatos em `style` inline. Os links entre telas funcionam.
- `tokens.json`: cores, tipografia, espaçamento, raios e tamanhos.
- `fonte-canvas/`: arquivos originais do canvas (`.dc.html` e `canvas.json`). Só abrem dentro do canvas; servem de referência para o estado interativo (classe `Component` no fim de cada arquivo).

## Especificação

O documento "Vesto — Handoff para desenvolvimento" traz tokens, componentes, navegação, especificação tela a tela, regras de negócio, estados, acessibilidade, analytics e pendências:
https://claude.ai/artifact/4hzuqcdQCQ4GbmdRU8G62W

Canvas navegável: https://claude.ai/artifact/GGffWNeerDeXsm4HbA1ATH

## Como ler os HTMLs

- Cada tela é um único elemento raiz de 390 x 844 px. Medidas em px equivalem a pontos no React Native.
- Os HTMLs mostram o estado padrão de cada tela. Seleções, alternâncias e filtros não respondem ao toque aqui; use o canvas para ver a interação.
- As fontes (Inter e Space Grotesk) são carregadas do Google Fonts, então é preciso estar online para vê-las.
- Roupas e pessoas são silhuetas em SVG. No app entram as fotos reais.
- Textos entre colchetes são espaços reservados.
- A tela 27 (Histórico) foi substituída pela 18 (Meus looks) e não deve ser implementada.

## Limitações

- Só o modo claro e o tamanho 390 x 844 foram desenhados.
- Estados de pressionado, desabilitado, foco, erro de campo e carregamento não foram desenhados; o documento descreve o comportamento esperado.
- As logos de Apple e Google não estão incluídas; use os arquivos oficiais.
