#!/bin/bash
# Gera assets/telas/*.png e *.webp a partir de telas.html. Precisa do Google Chrome e do cwebp.
# Uso: bash apps/site/fonte-telas/gerar.sh
set -euo pipefail
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PERFIL="$(mktemp -d)"
# As outras telas são capturas reais do app: veja capturas.sh.
for t in desejo-lojas provador-look-em-voce; do
  "$CHROME" --headless=new --hide-scrollbars --user-data-dir="$PERFIL" --allow-file-access-from-files \
    --force-device-scale-factor=2 --window-size=390,844 --virtual-time-budget=5000 \
    --screenshot="$PWD/../assets/telas/$t.png" "file://$PWD/telas.html?t=$t" 2>/dev/null
  cwebp -quiet -q 82 "../assets/telas/$t.png" -o "../assets/telas/$t.webp"
  echo "$t"
done

# Imagem que aparece ao compartilhar o link (1200×630).
"$CHROME" --headless=new --hide-scrollbars --user-data-dir="$PERFIL" --allow-file-access-from-files \
  --window-size=1200,630 --virtual-time-budget=5000 \
  --screenshot="$PWD/../assets/img/compartilhar.png" "file://$PWD/compartilhar.html" 2>/dev/null
echo "compartilhar"
