#!/bin/bash
# Richtet den täglichen Lauf als launchd-Agent ein (Standard 07:30; verpasste Läufe holt macOS nach dem Aufwachen nach).
# Der Job läuft in einem eigenen Clone unter ~/.local/share/ausstellungsradar-data: Hintergrundjobs dürfen ohne
# Freigabe nicht auf externe Volumes zugreifen, das Home-Verzeichnis ist dagegen frei zugänglich.
# Aufruf: scripts/install-launchd.sh [STUNDE] [MINUTE]   –   Entfernen: scripts/install-launchd.sh --uninstall
set -euo pipefail

LABEL=de.kirchner.ausstellungsradar-data
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
JOB="${RADAR_JOB_DIR:-$HOME/.local/share/ausstellungsradar-data}"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "--uninstall" ]; then rm -f "$PLIST"; echo "Entfernt (Clone $JOB bleibt liegen)."; exit 0; fi

HOUR="${1:-7}"; MINUTE="${2:-30}"
NODE_DIR="$(dirname "$(command -v node)")"

if [ ! -d "$JOB/.git" ]; then
  mkdir -p "$(dirname "$JOB")"
  git clone --quiet "$(git -C "$SRC" remote get-url origin)" "$JOB"
  git -C "$JOB" config user.name "$(git -C "$SRC" config user.name)"
  git -C "$JOB" config user.email "$(git -C "$SRC" config user.email)"
  # Bilder und Veröffentlichungs-Stempel übernehmen, damit nichts neu geladen/gepusht werden muss
  [ -d "$SRC/site/images" ] && cp -R "$SRC/site/images" "$JOB/site/"
  [ -f "$SRC/.git/published-tree" ] && cp "$SRC/.git/published-tree" "$JOB/.git/"
  echo "Clone angelegt: $JOB"
fi

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$JOB/scripts/daily.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/ausstellungsradar-data.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/ausstellungsradar-data.log</string>
</dict>
</plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
printf 'Eingerichtet: täglich %02d:%02d aus %s\nLog: ~/Library/Logs/ausstellungsradar-data.log\nSofort ausführen: launchctl kickstart gui/%s/%s\n' "$HOUR" "$MINUTE" "$JOB" "$(id -u)" "$LABEL"
