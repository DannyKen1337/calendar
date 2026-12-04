#!/bin/bash
# Az asztali „Tavern teszt” mappa elkészítése a Macen (újrafuttatható: a saját ikonjait lecseréli, mást nem töröl). Benne kis alkalmazások:
# „1. Indítás” (Terminál-ablakban a szerver; bezárásakor leáll), „Admin”, „Weboldal” (ha kell, elindítják, majd a
# böngészőben nyitják), „Admin – iPhone”, „Weboldal – iPhone” (ugyanez telefonként), „Tesztek állása” (a futó tesztek haladása). Az ikonok: scripts/ikonok/*.png
# (node scripts/ikonok/keszit.mjs). A Windowson ugyanez: teszt-inditas.cmd, teszt-megnyitas.cmd, iphone-elonezet.cmd.
REPO="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/Desktop/Tavern teszt"
IK="$REPO/scripts/ikonok"
mkdir -p "$DEST"

app() { # név, AppleScript, ikon
  rm -rf "$DEST/$1.app"
  osacompile -o "$DEST/$1.app" -e "$2" >/dev/null || exit 1
  osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSWorkspace.sharedWorkspace.setIconForFileOptions(\$.NSImage.alloc.initWithContentsOfFile('$IK/$3.png'), '$DEST/$1.app', 0)" >/dev/null
}
open_cmd() { echo "do shell script quoted form of \"$REPO/scripts/teszt-megnyitas.sh\" & \" $1 > /dev/null 2>&1 &\""; }

app "1. Indítás" "tell application \"Terminal\"
  do script \"exec \" & quoted form of \"$REPO/scripts/teszt-inditas.sh\"
  activate
end tell" indito
app "Admin" "$(open_cmd /admin)" admin
app "Weboldal" "$(open_cmd /)" weboldal
app "Admin – iPhone" "$(open_cmd '/admin --iphone')" admin-iphone
app "Weboldal – iPhone" "$(open_cmd '/ --iphone')" weboldal-iphone
app "Tesztek állása" "tell application \"Terminal\"
  do script \"exec \" & quoted form of \"$REPO/scripts/teszt-folyamat.sh\"
  activate
end tell" tesztek
osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSWorkspace.sharedWorkspace.setIconForFileOptions(\$.NSImage.alloc.initWithContentsOfFile('$IK/mappa.png'), '$DEST', 0)" >/dev/null
echo "Kész: $DEST"
