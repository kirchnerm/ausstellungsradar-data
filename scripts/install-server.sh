#!/bin/bash
# Richtet den täglichen Lauf auf dem Webserver ein (Ubuntu, systemd-Timer, Standard 07:30 Europe/Berlin).
# Läuft auf dem Server im Clone (z. B. ~/ausstellungsradar-data). Voraussetzungen, die das Skript anlegt bzw. prüft:
#   - Node 24 unter ~/.local/node (offizielles Tarball, Prüfsumme wird geprüft)
#   - xvfb + Chromium-Abhängigkeiten (apt, braucht sudo) und Playwright-Chromium
#   - Push-Zugang zu GitHub (Deploy-Key mit Schreibrecht, ~/.ssh/ausstellungsradar_deploy)
#   - Mail bei Fehlern: msmtp über den SMTP-Zugang aus RADAR_SMTP_ENV (Standard /etc/camaleon/mail.env, wie camaleon:
#     SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM); das Passwort wird nach /etc/ausstellungsradar/smtp-password kopiert
# Aufruf: RADAR_MAIL_TO=empfaenger@example.org scripts/install-server.sh [HH:MM]   –   Entfernen: scripts/install-server.sh --uninstall
set -euo pipefail

UNIT=ausstellungsradar-data
REPO="$(cd "$(dirname "$0")/.." && pwd)"
NODE_DIR="$HOME/.local/node"
WEBROOT=/var/www/ausstellungsradar/

if [ "${1:-}" = "--uninstall" ]; then
  sudo systemctl disable --now "$UNIT.timer" 2>/dev/null || true
  sudo rm -f "/etc/systemd/system/$UNIT.service" "/etc/systemd/system/$UNIT.timer" "/etc/systemd/system/$UNIT-failed.service"
  sudo systemctl daemon-reload
  echo "Entfernt (Clone $REPO bleibt liegen)."; exit 0
fi
TIME="${1:-07:30}"
MAIL_TO="${RADAR_MAIL_TO:-hallo@ausstellungsradar.de}"
SMTP_ENV="${RADAR_SMTP_ENV:-/etc/camaleon/mail.env}"
smtp() { sudo sed -n "s/^$1=//p" "$SMTP_ENV" | head -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"; }

# Node 24
if ! "$NODE_DIR/bin/node" -v 2>/dev/null | grep -q '^v24\.'; then
  BASE=https://nodejs.org/dist/latest-v24.x
  TMP="$(mktemp -d)"
  curl -fsS "$BASE/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
  TAR="$(grep -o 'node-v24[^ ]*-linux-x64.tar.xz' "$TMP/SHASUMS256.txt" | head -1)"
  curl -fsS "$BASE/$TAR" -o "$TMP/$TAR"
  (cd "$TMP" && grep " $TAR\$" SHASUMS256.txt | sha256sum -c --quiet -)
  mkdir -p "$NODE_DIR" && tar -xJf "$TMP/$TAR" -C "$NODE_DIR" --strip-components=1
  rm -rf "$TMP"
fi
export PATH="$NODE_DIR/bin:$PATH"
echo "Node $(node -v)"

# Abhängigkeiten, Chromium, xvfb
(cd "$REPO/pipeline" && npm ci --silent && sudo env PATH="$PATH" npx playwright install-deps chromium >/dev/null && npx playwright install chromium --no-shell >/dev/null)
command -v xvfb-run >/dev/null || sudo apt-get install -y -qq xvfb >/dev/null

# Mailversand (msmtp; Port 25 ist beim Hoster gesperrt, deshalb Submission über SMTP_PORT, meist 587)
command -v msmtp >/dev/null || sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq msmtp >/dev/null
sudo test -r "$SMTP_ENV" || { echo "SMTP-Zugang $SMTP_ENV fehlt"; exit 1; }
SMTP_HOST="$(smtp SMTP_HOST)"; SMTP_PORT="$(smtp SMTP_PORT)"; SMTP_USER="$(smtp SMTP_USER)"; SMTP_FROM="$(smtp SMTP_FROM)"
sudo install -d -m 750 -o root -g "$(id -gn)" /etc/ausstellungsradar
smtp SMTP_PASSWORD | sudo install -m 640 -o root -g "$(id -gn)" /dev/stdin /etc/ausstellungsradar/smtp-password
sudo tee /etc/msmtprc >/dev/null <<MSMTP
defaults
auth on
tls on
tls_trust_file /etc/ssl/certs/ca-certificates.crt
syslog LOG_MAIL

account default
host $SMTP_HOST
port ${SMTP_PORT:-587}
from ${SMTP_FROM:-$SMTP_USER}
user $SMTP_USER
passwordeval cat /etc/ausstellungsradar/smtp-password
MSMTP
sudo chown root:"$(id -gn)" /etc/msmtprc && sudo chmod 640 /etc/msmtprc
echo "Mails an $MAIL_TO über $SMTP_HOST ($SMTP_USER)"

# GitHub-Zugang prüfen
git -C "$REPO" ls-remote --quiet origin HEAD >/dev/null || { echo "Kein Zugriff auf $(git -C "$REPO" remote get-url origin) – Deploy-Key fehlt?"; exit 1; }

sudo tee "/etc/systemd/system/$UNIT.service" >/dev/null <<EOF
[Unit]
Description=Ausstellungsradar: täglicher Datenlauf
Wants=network-online.target
After=network-online.target
OnFailure=$UNIT-failed.service

[Service]
Type=oneshot
User=$(id -un)
Environment=PATH=$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin
Environment=RADAR_BROWSER=1
Environment=RADAR_DEPLOY_TARGET=$WEBROOT
Environment=RADAR_MAIL_TO=$MAIL_TO
ExecStart=/bin/bash $REPO/scripts/daily.sh
TimeoutStartSec=1h
EOF
# Bei jedem Abbruch (Fehler, Zeitüberschreitung) das Log dieses Laufs per Mail
sudo tee "/etc/systemd/system/$UNIT-failed.service" >/dev/null <<EOF
[Unit]
Description=Ausstellungsradar: Mail bei fehlgeschlagenem Datenlauf

[Service]
Type=oneshot
Environment=RADAR_MAIL_TO=$MAIL_TO
ExecStart=$REPO/scripts/mail-failure.sh $UNIT
EOF
sudo tee "/etc/systemd/system/$UNIT.timer" >/dev/null <<EOF
[Unit]
Description=Ausstellungsradar: täglicher Datenlauf um $TIME

[Timer]
OnCalendar=*-*-* $TIME:00 Europe/Berlin
Persistent=true
RandomizedDelaySec=2min

[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now "$UNIT.timer"
echo "Eingerichtet: täglich $TIME (Europe/Berlin) aus $REPO"
echo "Log: journalctl -u $UNIT   –   Sofort ausführen: sudo systemctl start $UNIT"
