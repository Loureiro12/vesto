#!/bin/bash
# Leva as capturas reais do app (simulador) para assets/telas/*.png e *.webp.
# As capturas vêm de e2e/maestro/telas-site.yaml, com a conta de demonstração.
# Uso: bash apps/site/fonte-telas/capturas.sh <pasta com as capturas do Maestro>
# Precisa do sips (macOS) e do cwebp.
# "provador-look-em-voce" e "desejo-lojas" continuam vindo de telas.html (gerar.sh):
# o provador precisa de uma prévia gerada e a busca em lojas, de resultados reais.
set -euo pipefail
ORIGEM="${1:?Informe a pasta com as capturas}"
cd "$(dirname "$0")"
copiar() {
  local destino="../assets/telas/$2.png"
  # Largura do site (780) e corte central na altura (1688), a proporção 390x844.
  sips -s format png --resampleWidth 780 "$ORIGEM/$1.png" --out "$destino" >/dev/null
  sips -c 1688 780 "$destino" >/dev/null
  cwebp -quiet -q 82 "$destino" -o "../assets/telas/$2.webp"
  echo "$2"
}
copiar 1-inicio inicio
copiar 2-guarda-roupa guarda-roupa
copiar 3-look look
copiar 4-looks meus-looks
copiar 5-desejo desejo
copiar 6-evolucao evolucao
copiar 7-dna dna
copiar 8-criar-look criar-look
