#!/bin/bash
# Täglicher Lauf: scrapen, Daten nach main pushen, site/ auf den Webserver und nach gh-pages.
# Läuft auf dem Webserver per systemd-Timer (scripts/install-server.sh) oder auf dem Mac per launchd.
# kultur-frankfurt.de und museumsufer.de setzen Rechenzentrums-IPs eine Cloudflare-Prüfung vor; auf dem Server
# laufen diese Abrufe deshalb mit RADAR_BROWSER=1 über Chromium unter xvfb.
# Fällt eine einzelne Quelle aus, läuft der Rest weiter (Einträge vom Vortag bleiben) und es gibt eine Mitteilung.
set -Eeuo pipefail
# Alles steckt in main(), damit bash das Skript komplett liest, bevor git pull es eventuell ändert.

REPO="$(cd "$(dirname "$0")/.." && pwd)"
PAGES_BRANCH=gh-pages
# Webserver (Caddy auf dem camaleon-Server, siehe deploy/ausstellungsradar.caddy)
DEPLOY_TARGET="${RADAR_DEPLOY_TARGET:-kirchner@89.167.99.230:/var/www/ausstellungsradar/}"
STAMP="$REPO/.git/published-tree"

notify() { osascript -e "display notification \"$1\" with title \"Ausstellungsradar-Daten\"" >/dev/null 2>&1 || true; }
# Auf dem Server: Mail (scripts/mail.sh, nur mit RADAR_MAIL_TO). Ein Abbruch meldet dort systemd per OnFailure.
send_mail() { printf '%s\n\n%s\n' "$1" "${2:-}" | "$REPO/scripts/mail.sh" "Ausstellungsradar: $1" || true; }
trap 'notify "Täglicher Lauf fehlgeschlagen – siehe Log"' ERR

main() {
  echo "=== $(date '+%F %T') ==="
  cd "$REPO"

  # 1. Aktuellen Stand holen (z. B. auf GitHub editierte overrides.json)
  git pull --ff-only --quiet

  # 2. Abhängigkeiten nur bei geändertem Lockfile neu installieren
  cd pipeline
  if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    npm ci --silent
    if [ -n "${RADAR_BROWSER:-}" ]; then npx playwright install chromium --no-shell >/dev/null; fi
  fi

  # 3. Scrapen (bricht bei Validierungsfehlern ab → nichts wird veröffentlicht)
  SCRAPE_LOG="$(mktemp)"
  SCRAPE=(npm run --silent scrape)
  if [ -n "${RADAR_BROWSER:-}" ] && [ -z "${DISPLAY:-}" ]; then SCRAPE=(xvfb-run -a "${SCRAPE[@]}"); fi
  "${SCRAPE[@]}" | tee "$SCRAPE_LOG"
  FAILED="$(sed -n 's/^::warning::Quelle \([^ ]*\) fehlgeschlagen.*/\1/p' "$SCRAPE_LOG" | paste -sd, - | sed 's/,/, /g')"
  if [ -n "$FAILED" ]; then
    notify "Quelle ausgefallen: $FAILED – Einträge vom Vortag übernommen."
    send_mail "Quelle ausgefallen: $FAILED" "Die Einträge vom Vortag wurden übernommen.

$(grep '^::' "$SCRAPE_LOG" || true)"
  fi
  rm -f "$SCRAPE_LOG"
  cd "$REPO"

  # 4. Daten-Historie in main
  git add site/exhibitions.json data/venues-cache.json data/hours-cache.json
  if ! git diff --cached --quiet; then
    git commit --quiet -m "data: $(date +%F)"
    git push --quiet
    echo "Daten committet und gepusht."
  fi

  # 5. site/ auf den Webserver (ausstellungsradar.de); --delete entfernt abgelaufene Bilder.
  #    Auf dem Server selbst ist RADAR_DEPLOY_TARGET ein lokaler Pfad (rsync ignoriert dann -e).
  rsync -az --delete --exclude .nojekyll -e "ssh -o BatchMode=yes -o ConnectTimeout=20" site/ "$DEPLOY_TARGET"
  echo "Webserver aktualisiert."

  # 6. site/ zusätzlich als einzelnen Commit nach gh-pages (Ausweichadresse) (ohne Historie, damit Bilder das Repo nicht aufblähen)
  TMP="$(mktemp -d)"
  cleanup() { rm -rf "$TMP"; }
  trap cleanup EXIT
  cp -R site/. "$TMP/"
  touch "$TMP/.nojekyll"
  cd "$TMP"
  git init --quiet -b "$PAGES_BRANCH"
  git add -A
  TREE="$(git write-tree)"
  if [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$TREE" ]; then
    echo "Seite unverändert, nichts zu veröffentlichen."
    exit 0
  fi
  # Identität aus dem Repo übernehmen, sofern gesetzt (sonst nimmt git wie dort den Systemnamen)
  IDENT=()
  NAME="$(git -C "$REPO" config user.name || true)"; MAIL="$(git -C "$REPO" config user.email || true)"
  [ -n "$NAME" ] && IDENT+=(-c "user.name=$NAME")
  [ -n "$MAIL" ] && IDENT+=(-c "user.email=$MAIL")
  git ${IDENT[@]+"${IDENT[@]}"} commit --quiet -m "site: $(date +%F)"
  git -c http.postBuffer=524288000 push --quiet --force "$(git -C "$REPO" remote get-url origin)" "$PAGES_BRANCH:$PAGES_BRANCH"
  echo "$TREE" > "$STAMP"
  echo "Seite veröffentlicht."
}

main "$@"
