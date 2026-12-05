# Ausstellungsradar – Daten

Öffentliche Ausstellungsdaten für Frankfurt, täglich aus kultur-frankfurt.de erzeugt.
Feed: `https://kirchnerm.github.io/ausstellungsradar-data/exhibitions.json`

- `pipeline/` – Scraper (kultur-frankfurt.de → `site/exhibitions.json`), täglich per GitHub Action
- `data/overrides.json` – manuelle Korrekturen für Orte (Typ, Adresse, Koordinaten, Aliasse)
- `data/venues-cache.json` – Geocoding-Cache (wird von der Pipeline gepflegt)
- `site/` – veröffentlicht auf GitHub Pages

## Overrides
Die Action gibt Warnungen wie `Typ unbekannt für Ort "X" (x-id)` aus. Dann in `data/overrides.json` unter `venues.<id>` ergänzen:
`{ "type": "G" | "M" | "A", "street": "...", "zip": "...", "city": "...", "lat": 50.1, "lng": 8.6, "name": "..." }`.
Wenn zwei IDs denselben Ort meinen: `"aliases": { "<id-falsch>": "<id-richtig>" }`.

Koordinaten: © OpenStreetMap-Mitwirkende (Nominatim).
