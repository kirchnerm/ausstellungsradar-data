#!/bin/bash
# Installiert deploy/ausstellungsradar.caddy auf dem Server, prüft die Gesamtkonfiguration und lädt Caddy neu.
# Bei ungültiger Konfiguration wird das Fragment wieder entfernt bzw. die vorherige Version wiederhergestellt.
set -euo pipefail
HOST="${RADAR_SSH_HOST:-kirchner@89.167.99.230}"
cd "$(dirname "$0")"
scp -q ausstellungsradar.caddy "$HOST:/tmp/ausstellungsradar.caddy"
ssh -o BatchMode=yes "$HOST" 'set -e
  F=/etc/caddy/conf.d/ausstellungsradar.caddy
  [ -f $F ] && sudo cp $F /tmp/ausstellungsradar.caddy.prev || rm -f /tmp/ausstellungsradar.caddy.prev
  sudo install -m 644 /tmp/ausstellungsradar.caddy $F
  if ! sudo caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
    echo "Caddy-Konfiguration ungültig, setze zurück" >&2
    if [ -f /tmp/ausstellungsradar.caddy.prev ]; then sudo install -m 644 /tmp/ausstellungsradar.caddy.prev $F; else sudo rm -f $F; fi
    exit 1
  fi
  sudo systemctl reload caddy
  echo "Caddy neu geladen."'
