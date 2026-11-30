#!/bin/bash
# Tavern teszt megnyitása a Macen (az asztali „Tavern teszt” mappa ikonjai: Admin, Weboldal, és az iPhone-os nézetek;
# a Windowson: teszt-megnyitas.cmd, iphone-elonezet.cmd). Ha a tesztkörnyezet nem fut, külön Terminál-ablakban
# elindítja (az „1. Indítás”-sal azonos; annak bezárásakor leáll), megvárja, majd megnyitja.
# Paraméterek: az oldal útja (/admin vagy /), és --iphone: telefonként (scripts/iphone-elonezet.mjs).
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PORT=3100
P="${1:-/admin}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null 2>&1 || { N=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$N" ] && export PATH="$N:$PATH"; }
cd "$REPO" || exit 1

if ! lsof -ti "tcp:$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  osascript -e "tell application \"Terminal\" to do script \"exec '$REPO/scripts/teszt-inditas.sh' --no-open\"" -e 'tell application "Terminal" to activate' >/dev/null
  for _ in $(seq 1 240); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "http://localhost:$PORT/admin")" != "000" ] && break
    sleep 1
  done
fi
if [ "$2" = "--iphone" ]; then
  exec node scripts/iphone-elonezet.mjs "$P"
else
  open "http://localhost:$PORT$P"
fi
