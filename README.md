# Ausstellungsradar – Daten

Öffentliche Ausstellungsdaten für Frankfurt, täglich aus kultur-frankfurt.de erzeugt.
Feed: `https://kirchnerm.github.io/ausstellungsradar-data/exhibitions.json`

- `pipeline/` – Scraper (kultur-frankfurt.de → `site/exhibitions.json`)
- `data/overrides.json` – manuelle Korrekturen für Orte (Typ, Adresse, Koordinaten, Aliasse)
- `data/venues-cache.json` – Geocoding-Cache (wird von der Pipeline gepflegt)
- `site/` – wird als einzelner Commit in den Branch `gh-pages` gepusht und von GitHub Pages ausgeliefert (Bilder nur dort, nicht in `main`)
- `scripts/daily.sh` – täglicher Lauf: scrapen → Daten nach `main` → `site/` per rsync auf den Webserver (ausstellungsradar.de) und nach `gh-pages` (Ausweichadresse)
- `deploy/` – Caddy-Konfiguration für ausstellungsradar.de auf dem camaleon-Server (`deploy/install-caddy.sh`)

## Täglicher Lauf
kultur-frankfurt.de liegt hinter Cloudflare und blockt Rechenzentrums-IPs (GitHub Actions bekommt 403).
Deshalb läuft der Scraper lokal per launchd, in einem eigenen Clone unter `~/.local/share/ausstellungsradar-data`.
Der Grund: Hintergrundjobs dürfen ohne Freigabe nicht auf externe Volumes zugreifen. Der Clone holt sich vor jedem Lauf per `git pull` den aktuellen Stand.

```sh
scripts/install-launchd.sh            # täglich 07:30 (oder: scripts/install-launchd.sh 6 0)
launchctl kickstart gui/$(id -u)/de.kirchner.ausstellungsradar-data   # sofort ausführen
tail -f ~/Library/Logs/ausstellungsradar-data.log
scripts/install-launchd.sh --uninstall
```

Ist der Mac zur geplanten Zeit im Ruhezustand, holt macOS den Lauf nach dem Aufwachen nach. Bei Fehlern erscheint eine Mitteilung.
Die GitHub Action (`ci.yml`) führt nur Tests und Typprüfung aus.

## Overrides
Der Lauf gibt Warnungen wie `Typ unbekannt für Ort "X" (x-id)` aus. Dann in `data/overrides.json` unter `venues.<id>` ergänzen:
`{ "type": "G" | "M" | "A", "street": "...", "zip": "...", "city": "...", "lat": 50.1, "lng": 8.6, "name": "..." }`.
Wenn zwei IDs denselben Ort meinen: `"aliases": { "<id-falsch>": "<id-richtig>" }`.

Koordinaten: © OpenStreetMap-Mitwirkende (Nominatim).
