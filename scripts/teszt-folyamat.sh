#!/bin/bash
# A futó tesztek haladása (tests/e2e/folyamat.mjs); az asztali „Tavern teszt” mappa „Tesztek állása” ikonja indítja.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null 2>&1 || { N=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$N" ] && export PATH="$N:$PATH"; }
cd "$(dirname "$0")/.." || exit 1
clear
exec node tests/e2e/folyamat.mjs
