# Ausstellungsradar – Daten

Öffentliche Ausstellungsdaten für Frankfurt, täglich aus kultur-frankfurt.de, museumsufer.de und frankfurtexperience.art erzeugt.
Feed: `https://ausstellungsradar.de/exhibitions.json`

- `pipeline/` – Scraper (drei Quellen → `site/exhibitions.json`)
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

## Quellen
| Kürzel | Quelle | Inhalt |
|---|---|---|
| `kf` | kultur-frankfurt.de (Rubrik Kunst) | Museen, Galerien, Kunsträume |
| `mu` | museumsufer.de (laufende Ausstellungen und Vorschau) | alle Museumsufer-Häuser samt Öffnungszeiten |
| `gf` | frankfurtexperience.art (`/kalender?format=json`) | Galerien |

Die Reihenfolge ist die Rangfolge (`SOURCES` in `pipeline/src/main.ts`). Steht eine Ausstellung in mehreren Quellen, führt `dedupe.ts` die Einträge zusammen: Inhalt aus der ersten Quelle, fehlendes Bild oder fehlender Text aus den anderen. Eine einmal veröffentlichte ID bleibt, auch wenn später eine ranghöhere Quelle dieselbe Ausstellung nennt – sonst gingen Merker und Erinnerungen in den Apps verloren.

Fällt eine Quelle aus (Fehler oder plötzlich keine Einträge), bleiben ihre Einträge vom Vortag stehen, die anderen Quellen laufen weiter und `daily.sh` zeigt eine Mitteilung „Quelle ausgefallen“.

Ausstellungen ohne Enddatum („ab …“, „bis Anfang 2027“, Dauerausstellungen) werden übersprungen.

## Overrides
Der Lauf gibt Warnungen wie `Typ unbekannt für Ort "X" (x-id)` aus. Dann in `data/overrides.json` unter `venues.<id>` ergänzen:
`{ "type": "G" | "M" | "A", "street": "...", "zip": "...", "city": "...", "lat": 50.1, "lng": 8.6, "name": "..." }`.
Wenn zwei IDs denselben Ort meinen: `"aliases": { "<id-falsch>": "<id-richtig>" }`.
Unterscheiden sich zwei Schreibweisen nur durch „Galerie“, „GmbH“ oder „e. V.“ („Jacky Strenz“ / „Jacky Strenz Galerie“), finden sie von selbst zusammen.
Die Warnung `… steht unter zwei Orts-IDs` nennt ein Paar, für das ein Alias fehlt.

Öffnungszeiten: `hours` aus overrides, sonst OpenStreetMap (`osm`), sonst die Angabe von museumsufer.de. Nennt das Museumsufer mehrere Häuser oder Zusätze in einer Angabe, bleibt die Zeit leer – dann hier nachtragen.

Koordinaten: © OpenStreetMap-Mitwirkende (Nominatim).
