#!/bin/bash
# Täglicher Lauf (lokal, per launchd): scrapen, Daten nach main pushen, site/ nach gh-pages veröffentlichen.
# kultur-frankfurt.de blockt Rechenzentrums-IPs (GitHub Actions → 403), deshalb läuft das hier lokal.
set -Eeuo pipefail
# Alles steckt in main(), damit bash das Skript komplett liest, bevor git pull es eventuell ändert.

REPO="$(cd "$(dirname "$0")/.." && pwd)"
PAGES_BRANCH=gh-pages
STAMP="$REPO/.git/published-tree"

notify() { osascript -e "display notification \"$1\" with title \"Ausstellungsradar-Daten\"" >/dev/null 2>&1 || true; }
trap 'notify "Täglicher Lauf fehlgeschlagen – siehe ~/Library/Logs/ausstellungsradar-data.log"' ERR

main() {
  echo "=== $(date '+%F %T') ==="
  cd "$REPO"

  # 1. Aktuellen Stand holen (z. B. auf GitHub editierte overrides.json)
  git pull --ff-only --quiet

  # 2. Abhängigkeiten nur bei geändertem Lockfile neu installieren
  cd pipeline
  if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    npm ci --silent
  fi

  # 3. Scrapen (bricht bei Validierungsfehlern ab → nichts wird veröffentlicht)
  npm run --silent scrape
  cd "$REPO"

  # 4. Daten-Historie in main
  git add site/exhibitions.json data/venues-cache.json
  if ! git diff --cached --quiet; then
    git commit --quiet -m "data: $(date +%F)"
    git push --quiet
    echo "Daten committet und gepusht."
  fi

  # 5. site/ als einzelnen Commit nach gh-pages (ohne Historie, damit Bilder das Repo nicht aufblähen)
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
  git -c user.name="$(git -C "$REPO" config user.name)" -c user.email="$(git -C "$REPO" config user.email)" \
    commit --quiet -m "site: $(date +%F)"
  git -c http.postBuffer=524288000 push --quiet --force "$(git -C "$REPO" remote get-url origin)" "$PAGES_BRANCH:$PAGES_BRANCH"
  echo "$TREE" > "$STAMP"
  echo "Seite veröffentlicht."
}

main "$@"
