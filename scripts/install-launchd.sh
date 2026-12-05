#!/bin/bash
# Richtet den täglichen Lauf als launchd-Agent ein (Standard 07:30; verpasste Läufe holt macOS nach dem Aufwachen nach).
# Aufruf: scripts/install-launchd.sh [STUNDE] [MINUTE]   –   Entfernen: scripts/install-launchd.sh --uninstall
set -euo pipefail

LABEL=de.kirchner.finissage-data
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "--uninstall" ]; then rm -f "$PLIST"; echo "Entfernt."; exit 0; fi

HOUR="${1:-7}"; MINUTE="${2:-30}"
NODE_DIR="$(dirname "$(command -v node)")"

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$REPO/scripts/daily.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/finissage-data.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/finissage-data.log</string>
</dict>
</plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
printf 'Eingerichtet: täglich %02d:%02d, Log ~/Library/Logs/finissage-data.log\nSofort ausführen: launchctl kickstart gui/%s/%s\n' "$HOUR" "$MINUTE" "$(id -u)" "$LABEL"
