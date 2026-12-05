# Ausstellungsradar Neubau – Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ausstellungsradar als native iOS-App neu bauen, die nur eine statische JSON-Datei anzeigt. Diese Datei erzeugt eine tägliche GitHub Action, die kultur-frankfurt.de ausliest.

**Architecture:** Zwei Repos.

**`ausstellungsradar-data` (öffentlich)** mit Scraper, Workflow und Daten:
1. `pipeline/`: ein TypeScript-Scraper. Er liest Listen- und Detailseiten von kultur-frankfurt.de, ordnet den Orten einen Typ zu (Museum / Galerie / Ausstellungsraum) über die Rubrik-Seiten, ermittelt Koordinaten über OSM/Nominatim (mit Cache), verkleinert die Bilder und schreibt `site/exhibitions.json` + `site/images/`.
2. `.github/workflows/scrape.yml`: läuft täglich, committet die JSON (für die Historie) und veröffentlicht `site/` auf GitHub Pages.

**`exhibitionApp` (privat, Bitbucket), Verzeichnis `ios/`:** eine SwiftUI-App (iOS 17+). Die Logik steckt im lokalen Swift-Package `RadarKit` (Modelle, Countdown, Filter, Laden mit ETag). Die App selbst enthält nur die Views: Liste, Detail, Karte (MapKit), Info.

Es gibt keinen eigenen Server, keine Datenbank und kein Login.

**Tech Stack:** Node 22, TypeScript, cheerio, sharp, vitest, tsx · GitHub Actions + GitHub Pages · Swift 6 / SwiftUI, MapKit, EventKitUI, swift-testing · XcodeGen

**Ort der neuen Repos** (neben dem alten `exhibitionApp`, das unverändert bleibt):
- `/Volumes/VielSpeicher/macbook-user/Documents/DEV/ausstellungsradar-data`: öffentlich, auf GitHub Pages veröffentlicht. Pages ist bei öffentlichen Repos kostenlos, und die Historie der Daten ist für alle sichtbar.
- `/Volumes/VielSpeicher/macbook-user/Documents/DEV/exhibitionApp`: das bisherige private Repo, Branch `neubau-ios`. Die alte Cordova-App liegt in `archiv/`, die neue App in `ios/`. Es kennt nur die öffentliche Feed-URL.

Der Plan liegt in beiden Repos unter `docs/plans/`.

---

## Hintergrundwissen (für ausführende Engineers ohne Kontext)

**Quelle:** `https://www.kultur-frankfurt.de/portal/de/startseite/Kunst/7/1277/0/0/1159.aspx`. Das ist ein altes ASP.NET-Portal.
- Listenseite 1: siehe oben. Seite n: `…/Kunst/7/1277/0/mod291-seite{n}/1159.aspx`. Nach der letzten Seite kommt wieder die letzte Seite, nicht 404. Deshalb hören wir auf, sobald eine Seite keine neuen IDs mehr bringt.
- Ein Eintrag ist ein `ul.TL_ul > li` mit `.imgContainer img[src*=ImageID]`, `.textContainer .title`, `.textContainer .teaserText` und `a.moreLink` (relativer Link zur Detailseite, enthält `/<id>/mod291-details`).
- Der Titel kodiert die Daten, z. B. `"Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstlerclub im Nebbienschen Gartenhaus`.
- Die Detailseite hat:
  - den Text in `[id$="_pnlTextContainer"] p`
  - das Bild in `.BilderstreckeItem#Bilderstrecke_Item_<ImageID>`
  - den Bildnachweis in `#dv_imgCopyright<ImageID>`
  - die Adresse in `.AD_addressContainer .AD_column` (Name, Straße, PLZ+Ort, „Telefon …“) und die Website in `.AD_columnWS a`

  Etwa 20 % der Detailseiten haben **keinen** Adressblock.
- Bild in voller Größe: `https://www.kultur-frankfurt.de/Handler/ImageHandler.ashx?ImageID=<id>&MG=True`
- Rubrik-Seiten mit Links auf die Websites der Orte:
  - Museen: `…/Kunst/7/1383/0/0/1159.aspx` → Typ `M`
  - Freie Kunsträume: `…/Kunst/7/2317/0/0/1159.aspx` → Typ `A`

  Für Galerien gibt es keine Liste. Sie werden am Namen erkannt („Galerie“, „Gallery“, „Fine Art“). Den Rest pflegt man in `data/overrides.json`.
- `robots.txt`: `User-agent: *  Allow: /`. Wir rufen höchstens eine Seite pro Sekunde ab und senden einen eigenen User-Agent.

**Geocoding:** Nominatim (`nominatim.openstreetmap.org`). Erlaubt ist höchstens 1 Anfrage pro Sekunde, ein eigener User-Agent ist Pflicht, ebenso der Hinweis „© OpenStreetMap-Mitwirkende“ in der App. Ergebnisse werden in `data/venues-cache.json` gespeichert, sodass jeder Ort nur einmal abgefragt wird.

**Format der veröffentlichten JSON (`site/exhibitions.json`, version 1):**
```json
{
  "version": 1,
  "generatedAt": "2026-12-05T03:15:00.000Z",
  "venues": {
    "stadel-museum": { "id": "stadel-museum", "name": "Städel Museum", "type": "M",
      "street": "Schaumainkai (Museumsufer) 63", "zip": "60596", "city": "Frankfurt am Main",
      "website": "https://www.staedelmuseum.de/", "lat": 50.1033, "lng": 8.6742 }
  },
  "exhibitions": [
    { "id": "kf-100371", "title": "Grande Finale", "start": "2026-11-18", "end": "2026-12-06",
      "venueId": "frankfurter-kunstlerclub-e-v", "teaser": "Werke von Mitgliedern …",
      "paragraphs": ["…"], "image": { "thumb": "images/kf-100371-4309-thumb.jpg",
      "full": "images/kf-100371-4309-full.jpg", "credit": "E.-D. Haberland" },
      "sourceUrl": "https://www.kultur-frankfurt.de/…", "firstSeen": "2026-11-20" }
  ]
}
```
- Bildpfade sind relativ zur JSON-URL. Im Dateinamen steckt die ImageID. Eine Datei ändert sich daher nie, und die App darf sie unbegrenzt cachen.
- `generatedAt` ändert sich nur, wenn sich der Inhalt ändert. So bleibt das ETag gleich, und die App bekommt `304`.

---

## Phase 0 – Repos

### Task 1: Daten-Repo anlegen (öffentlich)

**Files:**
- Create: `ausstellungsradar-data/.gitignore`
- Create: `ausstellungsradar-data/README.md`
- Create: `ausstellungsradar-data/data/overrides.json`
- Create: `ausstellungsradar-data/data/venues-cache.json`

**Step 1: Verzeichnis + git**
```bash
mkdir -p /Volumes/VielSpeicher/macbook-user/Documents/DEV/ausstellungsradar-data/{pipeline,data,site,docs/plans,.github/workflows}
cd /Volumes/VielSpeicher/macbook-user/Documents/DEV/ausstellungsradar-data
git init -b main
cp ../exhibitionApp/docs/plans/2026-12-05-ausstellungsradar-neubau.md docs/plans/
```

**Step 2: `.gitignore`**
```gitignore
node_modules/
site/images/
.DS_Store
```

**Step 3: `data/overrides.json`.** Die vier Einträge stammen aus der Analyse vom 05.12.2026.
```json
{
  "venues": {
    "arte-giani": { "type": "G" },
    "zentralbibliothek": { "type": "A" },
    "deutscher-werkbund-hessen-e-v": { "type": "A" },
    "frankfurter-kunstlerclub-e-v": { "type": "A" }
  },
  "aliases": {}
}
```
`data/venues-cache.json`:
```json
{}
```

**Step 4: `README.md`**
```markdown
# Ausstellungsradar – Daten

Öffentliche Ausstellungsdaten für Frankfurt, täglich aus kultur-frankfurt.de erzeugt.
Feed: `https://<GITHUB_USER>.github.io/ausstellungsradar-data/exhibitions.json`

- `pipeline/` – Scraper (kultur-frankfurt.de → `site/exhibitions.json`), täglich per GitHub Action
- `data/overrides.json` – manuelle Korrekturen für Orte (Typ, Adresse, Koordinaten, Aliasse)
- `data/venues-cache.json` – Geocoding-Cache (wird von der Pipeline gepflegt)
- `site/` – veröffentlicht auf GitHub Pages

## Overrides
Die Action gibt Warnungen wie `Typ unbekannt für Ort "X" (x-id)` aus. Dann in `data/overrides.json` unter `venues.<id>` ergänzen:
`{ "type": "G" | "M" | "A", "street": "...", "zip": "...", "city": "...", "lat": 50.1, "lng": 8.6, "name": "..." }`.
Wenn zwei IDs denselben Ort meinen: `"aliases": { "<id-falsch>": "<id-richtig>" }`.
```

**Step 5: Commit**
```bash
git add -A && git commit -m "chore: init repo"
```

---

## Phase 1 – Pipeline

Alle Befehle in dieser Phase laufen in `ausstellungsradar-data/pipeline`.

### Task 2: Pipeline-Gerüst

**Files:**
- Create: `pipeline/package.json`, `pipeline/tsconfig.json`, `pipeline/src/types.ts`, `pipeline/src/text.ts`
- Test: `pipeline/test/text.test.ts`

**Step 1: Pakete**
```bash
cd pipeline
npm init -y
npm install cheerio sharp
npm install -D typescript tsx vitest @types/node
```
In der erzeugten `package.json` die folgenden Felder setzen. Die Versionen unter `dependencies` lässt du so, wie npm sie eingetragen hat.
```json
{
  "name": "ausstellungsradar-pipeline",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "scrape": "tsx src/main.ts"
  }
}
```

**Step 2: `tsconfig.json`**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

**Step 3: `src/types.ts`**
```ts
export type VenueType = 'M' | 'G' | 'A';

export interface ListItem {
  sourceId: string;
  rawTitle: string;
  teaser: string;
  detailUrl: string;
  imageId?: string;
}

export interface ParsedTitle {
  title: string;
  start: string; // YYYY-MM-DD
  end: string;
  venueName: string;
}

export interface Address {
  name: string;
  street?: string;
  zip?: string;
  city?: string;
  phone?: string;
  website?: string;
}

export interface DetailData {
  paragraphs: string[];
  address?: Address;
  imageId?: string;
  imageCredit?: string;
}

export interface Venue {
  id: string;
  name: string;
  type: VenueType;
  street?: string;
  zip?: string;
  city?: string;
  phone?: string;
  website?: string;
  lat?: number;
  lng?: number;
}

export interface ExhibitionImage {
  thumb: string;
  full: string;
  credit?: string;
}

export interface Exhibition {
  id: string;
  title: string;
  start: string;
  end: string;
  venueId: string;
  teaser: string;
  paragraphs: string[];
  image?: ExhibitionImage;
  sourceUrl: string;
  firstSeen: string;
}

export interface Feed {
  version: 1;
  generatedAt: string;
  venues: Record<string, Venue>;
  exhibitions: Exhibition[];
}

export interface Overrides {
  venues?: Record<string, Partial<Venue>>;
  aliases?: Record<string, string>;
}

export interface LatLng { lat: number; lng: number }
export type VenueCache = Record<string, LatLng | { failed: string }>;

export interface CategoryLink { url: string; name: string; type: VenueType }
```

**Step 4: Test zuerst schreiben, `test/text.test.ts`**
```ts
import { describe, it, expect } from 'vitest';
import { clean, normName, slug } from '../src/text';

describe('text helpers', () => {
  it('clean removes soft hyphens and collapses whitespace', () => {
    expect(clean('  Künstler­club \n\t im  Haus ')).toBe('Künstlerclub im Haus');
  });
  it('normName strips diacritics and punctuation', () => {
    expect(normName('Frankfurter Künstlerclub e.V.')).toBe('frankfurter kunstlerclub e v');
    expect(normName('Weißfrauenkirche')).toBe('weissfrauenkirche');
  });
  it('slug joins with dashes', () => {
    expect(slug('Städel Museum')).toBe('stadel-museum');
    expect(slug('Frankfurter Künstlerclub e.V.')).toBe('frankfurter-kunstlerclub-e-v');
  });
});
```

**Step 5: Test laufen lassen, er muss fehlschlagen**
Run: `npx vitest run test/text.test.ts`
Expected: FAIL (`Failed to resolve import "../src/text"`)

**Step 6: `src/text.ts`**
```ts
export const clean = (s: string): string =>
  s.replace(/­/g, '').replace(/\s+/g, ' ').trim();

export const normName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const slug = (s: string): string => normName(s).replace(/ /g, '-');
```

**Step 7: Test muss bestehen**
Run: `npx vitest run test/text.test.ts && npm run typecheck`
Expected: 3 passed, typecheck ohne Fehler

**Step 8: Commit**
```bash
git add -A && git commit -m "feat(pipeline): scaffold, types, text helpers"
```

---

### Task 3: Titel parsen

**Files:**
- Create: `pipeline/src/parseTitle.ts`
- Test: `pipeline/test/parseTitle.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { parseTitle } from '../src/parseTitle';

describe('parseTitle', () => {
  it('parses title with year only at the end', () => {
    expect(parseTitle('"Eva Weingärtner: the way in is the way out" vom 26. November bis 5. Dezember 2026 im Ausstellungsraum Becker'))
      .toEqual({ title: 'Eva Weingärtner: the way in is the way out', start: '2026-11-26', end: '2026-12-05', venueName: 'Ausstellungsraum Becker' });
  });

  it('parses both years', () => {
    expect(parseTitle('"Bühne frei für Athena. Das Parthenon Puzzle" vom 18. November 2026 bis 25. Juli 2027 im Liebieghaus'))
      .toEqual({ title: 'Bühne frei für Athena. Das Parthenon Puzzle', start: '2026-11-18', end: '2027-07-25', venueName: 'Liebieghaus' });
  });

  it('infers previous year when start month is after end month', () => {
    expect(parseTitle('"Winter" vom 20. Dezember bis 10. Januar 2027 in der FILIALE')?.start).toBe('2026-12-20');
  });

  it('accepts "von" instead of "vom"', () => {
    expect(parseTitle('"Maria Magdalena Sin. Pray. Love." von 17. September 2026 bis 17. Januar 2027 im Städel Museum'))
      .toEqual({ title: 'Maria Magdalena Sin. Pray. Love.', start: '2026-09-17', end: '2027-01-17', venueName: 'Städel Museum' });
  });

  it('handles missing start month', () => {
    expect(parseTitle('"Kurz" vom 3. bis 5. Dezember 2026 in der FILIALE')?.start).toBe('2026-12-03');
  });

  it('handles März', () => {
    expect(parseTitle('"Frühling" vom 1. März bis 30. April 2027 im Portikus')?.start).toBe('2027-03-01');
  });

  it('keeps venue text after a "vom" prefix', () => {
    expect(parseTitle('"Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstlerclub im Nebbienschen Gartenhaus')?.venueName)
      .toBe('Frankfurter Künstlerclub im Nebbienschen Gartenhaus');
  });

  it('parses titles without quotes', () => {
    expect(parseTitle('Marianne Mispelaëre - From One Hand to Another vom 4. September bis 6. Dezember 2026 im basis')?.title)
      .toBe('Marianne Mispelaëre - From One Hand to Another');
  });

  it('returns null for entries without a date range', () => {
    expect(parseTitle('Veranstaltungskalender')).toBeNull();
    expect(parseTitle('Mehrere Ausstellungen ab 22. Oktober 2026 im ATELIERFRANKFURT')).toBeNull();
  });
});
```

**Step 2: Test muss fehlschlagen**
Run: `npx vitest run test/parseTitle.test.ts`
Expected: FAIL (import nicht auflösbar)

**Step 3: `src/parseTitle.ts`**
```ts
import type { ParsedTitle } from './types';

const MONTHS: Record<string, number> = {
  januar: 1, februar: 2, 'märz': 3, maerz: 3, april: 4, mai: 5, juni: 6,
  juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

const L = 'A-Za-zÄÖÜäöüß';
const RE = new RegExp(
  '^\\s*["„“]?(.+?)["“”]?\\s+vo[mn]\\s+' +
  '(\\d{1,2})\\.\\s*(?:([' + L + ']+)\\s*)?(\\d{4})?\\s*' +
  'bis\\s+(\\d{1,2})\\.\\s*([' + L + ']+)\\s*(\\d{4})\\s+' +
  '(?:(?:in der|in dem|im|in|bei|an der|am|auf der|auf dem|vom|von der|von|der|die|das)\\s+)?' +
  '(.+?)\\s*$'
);

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function parseTitle(raw: string): ParsedTitle | null {
  const m = RE.exec(raw);
  if (!m) return null;
  const [, title, fromDay, fromMonthName, fromYearStr, toDay, toMonthName, toYearStr, venueName] = m;

  const toMonth = MONTHS[toMonthName.toLowerCase()];
  if (!toMonth) return null;
  let fromMonth = toMonth;
  if (fromMonthName) {
    const fm = MONTHS[fromMonthName.toLowerCase()];
    if (!fm) return null;
    fromMonth = fm;
  }
  const toYear = Number(toYearStr);
  const fromYear = fromYearStr ? Number(fromYearStr) : fromMonth > toMonth ? toYear - 1 : toYear;

  return {
    title: title.trim(),
    start: iso(fromYear, fromMonth, Number(fromDay)),
    end: iso(toYear, toMonth, Number(toDay)),
    venueName: venueName.trim(),
  };
}
```

**Step 4: Test muss bestehen**
Run: `npx vitest run test/parseTitle.test.ts`
Expected: 9 passed

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): parse exhibition titles"
```

---

### Task 4: Listenseite parsen

**Files:**
- Create: `pipeline/src/parseList.ts`
- Test: `pipeline/test/parseList.test.ts`

**Step 1: Test schreiben.** Das Fixture ist ein gekürzter Ausschnitt des echten Markups.
```ts
import { describe, it, expect } from 'vitest';
import { parseList, listPageUrl, KF_BASE } from '../src/parseList';

const PAGE_URL = `${KF_BASE}/Kunst/7/1277/0/0/1159.aspx`;
const HTML = `<html><body><ul class="TL_ul">
<li>
  <div class="floatLeft imgContainer"><a href="https://www.journal-kalender.de/">x</a></div>
  <div class="floatLeft textContainer">
    <div class="title">Veranstaltungskalender</div>
    <div class="teaserText"><p>Für die Suche nach Veranstaltungen …</p></div>
    <a class="moreLink" href="https://www.journal-kalender.de/">mehr</a>
  </div>
</li>
<li>
  <div class="floatLeft imgContainer">
    <a href="../../../../../../../../Handler/ImageHandler.ashx?ImageID=4309&amp;MG=True">
      <img src="../../../../../../../../Handler/ImageHandler.ashx?ImageID=4309&amp;MG=True&amp;Width=80&amp;Height=56" /></a>
  </div>
  <div class="floatLeft textContainer">
    <div class="title">
      "Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstler&shy;club im Nebbienschen Gartenhaus
    </div>
    <div class="teaserText"><p>Werke von Mitgliedern des Frankfurter Künstlerclubs</p></div>
    <a class="moreLink" href="../../../../../22GrandeFinale22/7/1277/100371/mod291-details1/1159.aspx">mehr</a>
  </div>
</li>
</ul></body></html>`;

describe('parseList', () => {
  it('extracts detail entries and skips external links', () => {
    expect(parseList(HTML, PAGE_URL)).toEqual([{
      sourceId: '100371',
      rawTitle: '"Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstlerclub im Nebbienschen Gartenhaus',
      teaser: 'Werke von Mitgliedern des Frankfurter Künstlerclubs',
      detailUrl: 'https://www.kultur-frankfurt.de/portal/de/startseite/22GrandeFinale22/7/1277/100371/mod291-details1/1159.aspx',
      imageId: '4309',
    }]);
  });
});

describe('listPageUrl', () => {
  it('builds page urls', () => {
    expect(listPageUrl(1)).toBe(`${KF_BASE}/Kunst/7/1277/0/0/1159.aspx`);
    expect(listPageUrl(3)).toBe(`${KF_BASE}/Kunst/7/1277/0/mod291-seite3/1159.aspx`);
  });
});
```

**Step 2: Test muss fehlschlagen**
Run: `npx vitest run test/parseList.test.ts` → FAIL

**Step 3: `src/parseList.ts`**
```ts
import * as cheerio from 'cheerio';
import { clean } from './text';
import type { ListItem } from './types';

export const KF_BASE = 'https://www.kultur-frankfurt.de/portal/de/startseite';

export const listPageUrl = (n: number): string =>
  n === 1 ? `${KF_BASE}/Kunst/7/1277/0/0/1159.aspx` : `${KF_BASE}/Kunst/7/1277/0/mod291-seite${n}/1159.aspx`;

export function parseList(html: string, pageUrl: string): ListItem[] {
  const $ = cheerio.load(html);
  const items: ListItem[] = [];
  $('ul.TL_ul > li').each((_, li) => {
    const el = $(li);
    const href = el.find('a.moreLink').attr('href');
    if (!href) return;
    const detailUrl = new URL(href, pageUrl).href;
    const id = detailUrl.match(/\/(\d+)\/mod291-details/)?.[1];
    if (!id) return;
    const imgSrc = el.find('.imgContainer img').attr('src');
    const imageId = imgSrc ? new URL(imgSrc, pageUrl).searchParams.get('ImageID') ?? undefined : undefined;
    items.push({
      sourceId: id,
      rawTitle: clean(el.find('.textContainer .title').text()),
      teaser: clean(el.find('.textContainer .teaserText').text()),
      detailUrl,
      imageId,
    });
  });
  return items;
}
```

**Step 4: Test muss bestehen**
Run: `npx vitest run test/parseList.test.ts` → 2 passed

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): parse list pages"
```

---

### Task 5: Detailseite parsen

**Files:**
- Create: `pipeline/src/parseDetail.ts`
- Test: `pipeline/test/parseDetail.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { parseDetail } from '../src/parseDetail';

const WITH_ADDRESS = `<div id="HauptInhalt">
<div class="BilderstreckeItem" id="Bilderstrecke_Item_4309"><img src="x" /></div>
<div id="dv_imgCopyright4309" class="invisible">
    E.-D. Haberland
</div>
<div id="ctl00_phMainContainer_ctl00_ctl00_ctl00_ctl00_rptContent_ctl01_ctl00_pnlTextContainer">
  <p>
    <p>Werke von Mitgliedern des Frankfurter K&uuml;nstlerclubs</p>
    <p>&Ouml;ffnungszeiten: Mi-So von 12 - 17 Uhr</p>
    <p>&nbsp;</p>
  </p>
</div>
<div class="AD_addressContainer">
  <div class="AD_column">Frankfurter Künstlerclub e.V.</div>
  <div class="AD_column">Bockenheimer Anlage 5</div>
  <div class="AD_column">60322 Frankfurt am Main</div>
  <div class="AD_column">Telefon +49 (0) 69 281794<br/></div>
  <div class="AD_columnWS bigBtn"><a href='https://www.frankfurter-kuenstlerclub.de/' target='_blank'>Zur Webseite</a></div>
</div>
</div>`;

describe('parseDetail', () => {
  it('extracts paragraphs, address, image and credit', () => {
    expect(parseDetail(WITH_ADDRESS)).toEqual({
      paragraphs: ['Werke von Mitgliedern des Frankfurter Künstlerclubs', 'Öffnungszeiten: Mi-So von 12 - 17 Uhr'],
      address: {
        name: 'Frankfurter Künstlerclub e.V.',
        street: 'Bockenheimer Anlage 5',
        zip: '60322',
        city: 'Frankfurt am Main',
        phone: '+49 (0) 69 281794',
        website: 'https://www.frankfurter-kuenstlerclub.de/',
      },
      imageId: '4309',
      imageCredit: 'E.-D. Haberland',
    });
  });

  it('returns no address when the block is missing', () => {
    const d = parseDetail('<div id="x_pnlTextContainer"><p>Nur Text</p></div>');
    expect(d.address).toBeUndefined();
    expect(d.paragraphs).toEqual(['Nur Text']);
    expect(d.imageId).toBeUndefined();
  });
});
```

**Step 2: Test muss fehlschlagen** → `npx vitest run test/parseDetail.test.ts` → FAIL

**Step 3: `src/parseDetail.ts`**
```ts
import * as cheerio from 'cheerio';
import { clean } from './text';
import type { Address, DetailData } from './types';

export function parseDetail(html: string): DetailData {
  const $ = cheerio.load(html);

  const paragraphs = $('[id$="_pnlTextContainer"] p')
    .map((_, p) => clean($(p).text()))
    .get()
    .filter((t) => t.length > 0);

  const cols = $('.AD_addressContainer .AD_column')
    .map((_, c) => clean($(c).text()))
    .get()
    .filter(Boolean);
  const website = $('.AD_addressContainer .AD_columnWS a').attr('href')?.trim();

  let address: Address | undefined;
  if (cols.length > 0) {
    const [name, ...rest] = cols;
    const zipLine = rest.find((l) => /^\d{5}\s/.test(l));
    const phoneLine = rest.find((l) => /^Telefon/i.test(l));
    const street = rest.find((l) => l !== zipLine && l !== phoneLine);
    address = {
      name,
      street,
      zip: zipLine?.slice(0, 5),
      city: zipLine?.slice(6).trim(),
      phone: phoneLine?.replace(/^Telefon\s*/i, ''),
      website,
    };
  }

  const imageId = $('.BilderstreckeItem').first().attr('id')?.match(/(\d+)$/)?.[1];
  const imageCredit = imageId ? clean($(`#dv_imgCopyright${imageId}`).text()) || undefined : undefined;

  return { paragraphs, address, imageId, imageCredit };
}
```
Hinweis: Das verschachtelte `<p><p>` schließt der HTML-Parser automatisch. Dadurch entsteht ein leeres äußeres `p`, das der `filter` entfernt.

**Step 4: Test muss bestehen** → 2 passed

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): parse detail pages"
```

---

### Task 6: Rubriken lesen und Typ bestimmen

**Files:**
- Create: `pipeline/src/parseCategories.ts`, `pipeline/src/classify.ts`
- Test: `pipeline/test/classify.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { parseCategoryLinks } from '../src/parseCategories';
import { CategoryIndex, classify } from '../src/classify';

const MUSEUMS = `<div id="HauptInhalt">
  <a href="https://www.staedelmuseum.de/de/">Städel Museum</a>
  <a href="https://www.mmk.art/de/visit/tower">TOWER MMK</a>
  <a href="https://www.mmk.art/de/visit/zollamt">ZOLLAMT MMK</a>
  <a href="javascript:__doPostBack('x','')">Zurück</a>
</div><a href="https://frankfurt.de">Logo</a>`;

const SPACES = `<div id="HauptInhalt">
  <a href="https://basis-frankfurt.de/">basis e.V.</a>
  <a href="https://kfw-stiftung.de/villa-102">Villa 102 der KfW Stiftung</a>
  <a href="https://www.instagram.com/marsfrankfurt/?hl=de">MARS</a>
</div>`;

describe('parseCategoryLinks', () => {
  it('only takes external links inside the main content', () => {
    const links = parseCategoryLinks(MUSEUMS, 'M');
    expect(links.map((l) => l.name)).toEqual(['Städel Museum', 'TOWER MMK', 'ZOLLAMT MMK']);
    expect(links.every((l) => l.type === 'M')).toBe(true);
  });
});

describe('classify', () => {
  const index = new CategoryIndex([...parseCategoryLinks(MUSEUMS, 'M'), ...parseCategoryLinks(SPACES, 'A')]);

  it('matches by host', () => {
    expect(classify('Städel Museum', 'https://staedelmuseum.de/', index)).toBe('M');
    expect(classify('basis e.V.', 'https://www.basis-frankfurt.de', index)).toBe('A');
  });
  it('matches shared hosts when all links agree', () => {
    expect(classify('TOWER MMK', 'https://www.mmk.art/', index)).toBe('M');
  });
  it('matches by name when there is no website', () => {
    expect(classify('Villa 102 der KfW Stiftung', undefined, index)).toBe('A');
  });
  it('ignores generic hosts like instagram', () => {
    expect(classify('Some Gallery', 'https://www.instagram.com/somegallery/', index)).toBe('G');
  });
  it('falls back to gallery by name', () => {
    expect(classify('Galerie Leuenroth', 'https://galerieleuenroth.de/', index)).toBe('G');
    expect(classify('Bernhard Knaus Fine Art GmbH', 'https://bernhardknaus.com', index)).toBe('G');
  });
  it('returns undefined when unknown', () => {
    expect(classify('Zentralbibliothek', undefined, index)).toBeUndefined();
  });
});
```

**Step 2: Test muss fehlschlagen** → FAIL

**Step 3: `src/parseCategories.ts`**
```ts
import * as cheerio from 'cheerio';
import { clean } from './text';
import { KF_BASE } from './parseList';
import type { CategoryLink, VenueType } from './types';

export const CATEGORY_PAGES: { url: string; type: VenueType }[] = [
  { url: `${KF_BASE}/Kunst/7/1383/0/0/1159.aspx`, type: 'M' }, // Kunstmuseen, Kunsthallen
  { url: `${KF_BASE}/Kunst/7/2317/0/0/1159.aspx`, type: 'A' }, // Freie Kunsträume
];

export function parseCategoryLinks(html: string, type: VenueType): CategoryLink[] {
  const $ = cheerio.load(html);
  return $('#HauptInhalt a[href^="http"]')
    .map((_, a) => ({ url: ($(a).attr('href') ?? '').trim(), name: clean($(a).text()), type }))
    .get()
    .filter((l) => l.name.length > 0);
}
```

**Step 4: `src/classify.ts`**
```ts
import { normName } from './text';
import type { CategoryLink, VenueType } from './types';

const GENERIC_HOSTS = new Set(['instagram.com', 'facebook.com', 'linktr.ee']);
const GALLERY_RE = /galerie|gallery|fine art/i;

export function urlKeys(u: string): { host: string; full: string } | null {
  try {
    const x = new URL(u.trim());
    const host = x.hostname.toLowerCase().replace(/^www\./, '');
    return { host, full: host + x.pathname.replace(/\/+$/, '').toLowerCase() };
  } catch {
    return null;
  }
}

export class CategoryIndex {
  private byFull = new Map<string, VenueType>();
  private byHost = new Map<string, VenueType | null>(); // null = mehrdeutig
  private byName = new Map<string, VenueType>();

  constructor(links: CategoryLink[]) {
    for (const l of links) {
      const k = urlKeys(l.url);
      if (k) {
        this.byFull.set(k.full, l.type);
        if (!GENERIC_HOSTS.has(k.host)) {
          const prev = this.byHost.get(k.host);
          this.byHost.set(k.host, prev === undefined || prev === l.type ? l.type : null);
        }
      }
      this.byName.set(normName(l.name), l.type);
    }
  }

  lookup(name: string, website?: string): VenueType | undefined {
    const k = website ? urlKeys(website) : null;
    if (k) {
      const full = this.byFull.get(k.full);
      if (full) return full;
      const host = this.byHost.get(k.host);
      if (host) return host;
    }
    return this.byName.get(normName(name));
  }
}

export function classify(name: string, website: string | undefined, index: CategoryIndex): VenueType | undefined {
  return index.lookup(name, website) ?? (GALLERY_RE.test(name) ? 'G' : undefined);
}
```

**Step 5: Test muss bestehen** → 7 passed

**Step 6: Commit**
```bash
git add -A && git commit -m "feat(pipeline): classify venues via category pages"
```

---

### Task 7: Orte auflösen (Overrides, Aliasse, Zusammenführen)

**Files:**
- Create: `pipeline/src/venues.ts`
- Test: `pipeline/test/venues.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { resolveVenue, mergeVenue } from '../src/venues';
import { CategoryIndex } from '../src/classify';

const index = new CategoryIndex([{ url: 'https://www.staedelmuseum.de/', name: 'Städel Museum', type: 'M' }]);

describe('resolveVenue', () => {
  it('builds a venue from the address block', () => {
    const { venue, warnings } = resolveVenue({
      address: { name: 'Städel Museum', street: 'Schaumainkai 63', zip: '60596', city: 'Frankfurt am Main', website: 'https://staedelmuseum.de' },
      titleVenueName: 'Städel',
      index,
      overrides: {},
    });
    expect(venue).toMatchObject({ id: 'stadel-museum', name: 'Städel Museum', type: 'M', zip: '60596' });
    expect(warnings).toEqual([]);
  });

  it('falls back to the title venue name and warns when type unknown', () => {
    const { venue, warnings } = resolveVenue({ titleVenueName: 'Zentralbibliothek', index, overrides: {} });
    expect(venue).toMatchObject({ id: 'zentralbibliothek', type: 'A' });
    expect(warnings[0]).toContain('Typ unbekannt');
  });

  it('applies overrides and aliases', () => {
    const { venue, warnings } = resolveVenue({
      titleVenueName: 'Ausstellungsraum Becker',
      index,
      overrides: {
        aliases: { 'ausstellungsraum-becker': 'becker' },
        venues: { becker: { name: 'Ausstellungsraum Becker', type: 'A', lat: 50.1, lng: 8.7 } },
      },
    });
    expect(venue).toMatchObject({ id: 'becker', type: 'A', lat: 50.1, lng: 8.7 });
    expect(warnings).toEqual([]);
  });
});

describe('mergeVenue', () => {
  it('keeps existing values and fills gaps', () => {
    expect(mergeVenue({ id: 'x', name: 'X', type: 'G' }, { id: 'x', name: 'X 2', type: 'G', street: 'S 1' }))
      .toEqual({ id: 'x', name: 'X', type: 'G', street: 'S 1' });
  });
});
```

**Step 2: Test muss fehlschlagen** → FAIL

**Step 3: `src/venues.ts`** (der Teil für die Koordinaten kommt in Task 8)
```ts
import { classify, type CategoryIndex } from './classify';
import { slug } from './text';
import type { Address, Overrides, Venue } from './types';

const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export function resolveVenue(input: {
  address?: Address;
  titleVenueName: string;
  index: CategoryIndex;
  overrides: Overrides;
}): { venue: Venue; warnings: string[] } {
  const a = input.address;
  const name = a?.name ?? input.titleVenueName;
  const rawId = slug(name);
  const id = input.overrides.aliases?.[rawId] ?? rawId;
  const ov = input.overrides.venues?.[id] ?? {};
  const type = ov.type ?? classify(name, a?.website, input.index);

  const warnings: string[] = [];
  if (!type) {
    warnings.push(`Typ unbekannt für Ort "${name}" (${id}) – Standard "A". Bitte in data/overrides.json ergänzen.`);
  }

  const venue: Venue = {
    ...(defined({ name, street: a?.street, zip: a?.zip, city: a?.city, phone: a?.phone, website: a?.website }) as Omit<Venue, 'id' | 'type'>),
    ...defined(ov),
    id,
    type: type ?? 'A',
  };
  return { venue, warnings };
}

/** `existing` gewinnt, `incoming` füllt nur Lücken. */
export function mergeVenue(existing: Venue, incoming: Venue): Venue {
  return { ...defined(incoming), ...defined(existing) } as Venue;
}
```

**Step 4: Test muss bestehen** → 4 passed

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): resolve venues with overrides and aliases"
```

---

### Task 8: HTTP-Zugriff mit Pausen + Geocoding mit Cache

**Files:**
- Create: `pipeline/src/http.ts`, `pipeline/src/geocode.ts`
- Modify: `pipeline/src/venues.ts` (`addCoordinates` anhängen)
- Test: `pipeline/test/http.test.ts`, `pipeline/test/geocode.test.ts`

**Step 1: Tests schreiben, `test/http.test.ts`**
```ts
import { describe, it, expect } from 'vitest';
import { createPoliteFetcher, USER_AGENT } from '../src/http';

describe('createPoliteFetcher', () => {
  it('sends user agent and waits between requests', async () => {
    const calls: { url: string; ua: string | null; at: number }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({ url, ua: new Headers(init?.headers).get('User-Agent'), at: Date.now() });
      return new Response('ok');
    }) as typeof fetch;
    const f = createPoliteFetcher(50, fake, 1);
    await f('a'); await f('b');
    expect(calls[0].ua).toBe(USER_AGENT);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(45);
  });

  it('retries on 5xx and gives up on 4xx', async () => {
    let n = 0;
    const flaky = (async () => (++n < 3 ? new Response('', { status: 503 }) : new Response('ok'))) as typeof fetch;
    expect(await (await createPoliteFetcher(0, flaky, 1)('x')).text()).toBe('ok');

    let m = 0;
    const notFound = (async () => { m++; return new Response('', { status: 404 }); }) as typeof fetch;
    await expect(createPoliteFetcher(0, notFound, 1)('x')).rejects.toThrow('HTTP 404');
    expect(m).toBe(1);
  });
});
```
`test/geocode.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { geocode } from '../src/geocode';
import { addCoordinates } from '../src/venues';
import type { Venue, VenueCache } from '../src/types';

describe('geocode', () => {
  it('queries nominatim and parses the first hit', async () => {
    let seen = '';
    const r = await geocode('Markt 44, 60311 Frankfurt am Main', async (url) => {
      seen = url;
      return new Response(JSON.stringify([{ lat: '50.1107', lon: '8.6839' }]));
    });
    expect(seen).toContain('nominatim.openstreetmap.org/search');
    expect(seen).toContain('countrycodes=de');
    expect(r).toEqual({ lat: 50.1107, lng: 8.6839 });
  });
  it('returns null when nothing found', async () => {
    expect(await geocode('x', async () => new Response('[]'))).toBeNull();
  });
});

describe('addCoordinates', () => {
  it('uses cache, geocodes new venues once and records failures', async () => {
    const venues: Record<string, Venue> = {
      cached: { id: 'cached', name: 'C', type: 'M', street: 'A 1', zip: '60311' },
      fresh: { id: 'fresh', name: 'F', type: 'G', street: 'Schaumainkai (Museumsufer) 63', zip: '60596', city: 'Frankfurt am Main' },
      noaddr: { id: 'noaddr', name: 'N', type: 'A' },
      fixed: { id: 'fixed', name: 'X', type: 'A', lat: 1, lng: 2 },
    };
    const cache: VenueCache = { cached: { lat: 50, lng: 8 } };
    const queries: string[] = [];
    const warnings = await addCoordinates(venues, cache, async (q) => { queries.push(q); return { lat: 50.1, lng: 8.6 }; }, '2026-12-05');

    expect(queries).toEqual(['Schaumainkai 63, 60596 Frankfurt am Main']);
    expect(venues.cached).toMatchObject({ lat: 50, lng: 8 });
    expect(venues.fresh).toMatchObject({ lat: 50.1, lng: 8.6 });
    expect(cache.fresh).toEqual({ lat: 50.1, lng: 8.6 });
    expect(warnings.some((w) => w.includes('noaddr'))).toBe(true);
  });

  it('does not retry failures within 30 days', async () => {
    const venues: Record<string, Venue> = { v: { id: 'v', name: 'V', type: 'G', street: 'S 1', zip: '60311' } };
    const cache: VenueCache = { v: { failed: '2026-12-01' } };
    let calls = 0;
    await addCoordinates(venues, cache, async () => { calls++; return null; }, '2026-12-05');
    expect(calls).toBe(0);
  });
});
```

**Step 2: Tests müssen fehlschlagen** → FAIL

**Step 3: `src/http.ts`**
```ts
export type Fetch = (url: string) => Promise<Response>;

export const USER_AGENT = 'Ausstellungsradar-Pipeline/1.0 (+https://ausstellungsradar.de)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sequenzieller Fetcher: min. `delayMs` zwischen Requests, 3 Versuche bei Netz-/5xx-Fehlern. */
export function createPoliteFetcher(delayMs: number, baseFetch: typeof fetch = fetch, retryDelayMs = 2000): Fetch {
  let next = 0;
  return async (url) => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const wait = next - Date.now();
      if (wait > 0) await sleep(wait);
      next = Date.now() + delayMs;
      try {
        const res = await baseFetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'de' } });
        if (res.ok) return res;
        lastError = new Error(`HTTP ${res.status} für ${url}`);
        if (res.status < 500) break;
      } catch (e) {
        lastError = e;
      }
      await sleep(retryDelayMs * attempt);
    }
    throw lastError;
  };
}
```

**Step 4: `src/geocode.ts`**
```ts
import type { Fetch } from './http';
import type { LatLng } from './types';

export async function geocode(query: string, fetchFn: Fetch): Promise<LatLng | null> {
  const url = 'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q: query, format: 'jsonv2', limit: '1', countrycodes: 'de' });
  const res = await fetchFn(url);
  const hits = (await res.json()) as { lat: string; lon: string }[];
  return hits.length > 0 ? { lat: Number(hits[0].lat), lng: Number(hits[0].lon) } : null;
}
```

**Step 5: An `src/venues.ts` anhängen**
```ts
import type { LatLng, VenueCache } from './types';

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

export async function addCoordinates(
  venues: Record<string, Venue>,
  cache: VenueCache,
  geocoder: (q: string) => Promise<LatLng | null>,
  today: string,
): Promise<string[]> {
  const warnings: string[] = [];
  for (const v of Object.values(venues)) {
    if (v.lat != null && v.lng != null) continue;
    const c = cache[v.id];
    if (c && 'lat' in c) { v.lat = c.lat; v.lng = c.lng; continue; }
    if (!v.street || !v.zip) {
      warnings.push(`Keine Adresse für "${v.name}" (${v.id}) – street/zip oder lat/lng in data/overrides.json ergänzen.`);
      continue;
    }
    if (c && 'failed' in c && daysBetween(c.failed, today) < 30) {
      warnings.push(`Geocoding für "${v.name}" (${v.id}) zuletzt fehlgeschlagen am ${c.failed} – lat/lng in data/overrides.json ergänzen.`);
      continue;
    }
    const q = `${v.street.replace(/\s*\([^)]*\)/g, '')}, ${v.zip} ${v.city ?? 'Frankfurt am Main'}`;
    const hit = await geocoder(q);
    if (hit) {
      v.lat = hit.lat; v.lng = hit.lng; cache[v.id] = hit;
    } else {
      cache[v.id] = { failed: today };
      warnings.push(`Geocoding fehlgeschlagen für "${v.name}" (${q}).`);
    }
  }
  return warnings;
}
```
Die `import`-Zeilen in `venues.ts` nach oben ziehen und zusammenführen.

**Step 6: Tests müssen bestehen**
Run: `npm test && npm run typecheck` → alle Tests grün

**Step 7: Commit**
```bash
git add -A && git commit -m "feat(pipeline): polite fetcher, nominatim geocoding with cache"
```

---

### Task 9: Bilder

**Files:**
- Create: `pipeline/src/images.ts`
- Test: `pipeline/test/images.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { mkdtemp, readdir, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ensureImages, pruneImages } from '../src/images';

describe('ensureImages', () => {
  it('downloads once and writes thumb + full jpgs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'radar-'));
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#c00' } }).png().toBuffer();
    let calls = 0;
    const fetchFn = async (url: string) => { calls++; expect(url).toContain('ImageID=4309'); return new Response(png); };

    const files = await ensureImages('kf-1', '4309', dir, fetchFn);
    expect(files).toEqual({ thumb: 'images/kf-1-4309-thumb.jpg', full: 'images/kf-1-4309-full.jpg' });
    expect(await sharp(join(dir, files.full)).metadata()).toMatchObject({ width: 1200, format: 'jpeg' });
    expect(await sharp(join(dir, files.thumb)).metadata()).toMatchObject({ width: 400, height: 300 });

    await ensureImages('kf-1', '4309', dir, fetchFn);
    expect(calls).toBe(1);
  });
});

describe('pruneImages', () => {
  it('removes files not in keep set', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'radar-'));
    await mkdir(join(dir, 'images'));
    await writeFile(join(dir, 'images', 'a.jpg'), '');
    await writeFile(join(dir, 'images', 'b.jpg'), '');
    expect(await pruneImages(dir, new Set(['images/a.jpg']))).toBe(1);
    expect(await readdir(join(dir, 'images'))).toEqual(['a.jpg']);
  });
});
```

**Step 2: Test muss fehlschlagen** → FAIL

**Step 3: `src/images.ts`**
```ts
import sharp from 'sharp';
import { access, mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Fetch } from './http';

const imageUrl = (id: string) => `https://www.kultur-frankfurt.de/Handler/ImageHandler.ashx?ImageID=${id}&MG=True`;
const exists = (p: string) => access(p).then(() => true, () => false);

export async function ensureImages(exhibitionId: string, imageId: string, siteDir: string, fetchFn: Fetch) {
  const thumb = `images/${exhibitionId}-${imageId}-thumb.jpg`;
  const full = `images/${exhibitionId}-${imageId}-full.jpg`;
  if ((await exists(join(siteDir, thumb))) && (await exists(join(siteDir, full)))) return { thumb, full };

  await mkdir(join(siteDir, 'images'), { recursive: true });
  const buf = Buffer.from(await (await fetchFn(imageUrl(imageId))).arrayBuffer());
  await sharp(buf).rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true }).toFile(join(siteDir, full));
  await sharp(buf).rotate()
    .resize({ width: 400, height: 300, fit: 'cover' })
    .jpeg({ quality: 75, mozjpeg: true }).toFile(join(siteDir, thumb));
  return { thumb, full };
}

export async function pruneImages(siteDir: string, keep: Set<string>): Promise<number> {
  const dir = join(siteDir, 'images');
  const files = await readdir(dir).catch(() => [] as string[]);
  let removed = 0;
  for (const f of files) {
    if (!keep.has(`images/${f}`)) { await unlink(join(dir, f)); removed++; }
  }
  return removed;
}
```

**Step 4: Test muss bestehen** → 2 passed

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): download and resize images"
```

---

### Task 10: Feed zusammenbauen + prüfen

**Files:**
- Create: `pipeline/src/build.ts`
- Test: `pipeline/test/build.test.ts`

**Step 1: Test schreiben**
```ts
import { describe, it, expect } from 'vitest';
import { finalizeFeed, validateFeed, sameContent, berlinToday } from '../src/build';
import type { Exhibition, Feed, Venue } from '../src/types';

const venue = (id: string): Venue => ({ id, name: id, type: 'G' });
const ex = (id: string, end: string, venueId = 'v1'): Omit<Exhibition, 'firstSeen'> =>
  ({ id, title: id, start: '2026-11-01', end, venueId, teaser: '', paragraphs: [], sourceUrl: 'u' });

describe('finalizeFeed', () => {
  const previous: Feed = {
    version: 1, generatedAt: 'old', venues: { v1: venue('v1') },
    exhibitions: [{ ...ex('a', '2026-12-31'), firstSeen: '2026-11-02' }],
  };
  const feed = finalizeFeed({
    exhibitions: [ex('b', '2026-12-10'), ex('a', '2026-12-31'), ex('old', '2026-12-01')],
    venues: { v1: venue('v1'), unused: venue('unused') },
    previous, today: '2026-12-05', now: new Date('2026-12-05T03:00:00Z'),
  });

  it('keeps firstSeen for known, sets today for new, drops past, sorts by end', () => {
    expect(feed.exhibitions.map((e) => [e.id, e.firstSeen])).toEqual([['b', '2026-12-05'], ['a', '2026-11-02']]);
  });
  it('drops unreferenced venues', () => {
    expect(Object.keys(feed.venues)).toEqual(['v1']);
  });
  it('sameContent ignores generatedAt', () => {
    expect(sameContent(feed, { ...feed, generatedAt: 'other' })).toBe(true);
  });
});

describe('validateFeed', () => {
  const make = (n: number): Feed => ({
    version: 1, generatedAt: 'x', venues: { v1: venue('v1') },
    exhibitions: Array.from({ length: n }, (_, i) => ({ ...ex(`e${i}`, '2026-12-31'), firstSeen: '2026-12-01' })),
  });
  it('accepts a healthy feed', () => expect(validateFeed(make(30), make(32))).toEqual([]));
  it('rejects too few entries', () => expect(validateFeed(make(5), null)[0]).toContain('Nur 5'));
  it('rejects big drops', () => expect(validateFeed(make(20), make(40))[0]).toContain('Vortag'));
  it('rejects missing venues and bad dates', () => {
    const f = make(20);
    f.exhibitions[0] = { ...f.exhibitions[0], venueId: 'nope' };
    f.exhibitions[1] = { ...f.exhibitions[1], start: '2027-01-01', end: '2026-12-31' };
    const errors = validateFeed(f, null);
    expect(errors.some((e) => e.includes('nope'))).toBe(true);
    expect(errors.some((e) => e.includes('e1'))).toBe(true);
  });
});

describe('berlinToday', () => {
  it('uses Europe/Berlin', () => expect(berlinToday(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-06'));
});
```

**Step 2: Test muss fehlschlagen** → FAIL

**Step 3: `src/build.ts`**
```ts
import type { Exhibition, Feed, Venue } from './types';

export const berlinToday = (now: Date): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);

export function finalizeFeed(input: {
  exhibitions: Omit<Exhibition, 'firstSeen'>[];
  venues: Record<string, Venue>;
  previous: Feed | null;
  today: string;
  now: Date;
}): Feed {
  const seen = new Map(input.previous?.exhibitions.map((e) => [e.id, e.firstSeen]) ?? []);
  const exhibitions: Exhibition[] = input.exhibitions
    .filter((e) => e.end >= input.today)
    .map((e) => ({ ...e, firstSeen: seen.get(e.id) ?? input.today }))
    .sort((a, b) => a.end.localeCompare(b.end) || a.title.localeCompare(b.title, 'de'));
  const used = new Set(exhibitions.map((e) => e.venueId));
  const venues = Object.fromEntries(
    Object.entries(input.venues).filter(([id]) => used.has(id)).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { version: 1, generatedAt: input.now.toISOString(), venues, exhibitions };
}

export function sameContent(a: Feed, b: Feed): boolean {
  return JSON.stringify({ ...a, generatedAt: '' }) === JSON.stringify({ ...b, generatedAt: '' });
}

const MIN_EXHIBITIONS = 15;
const MAX_DROP = 0.4;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateFeed(feed: Feed, previous: Feed | null): string[] {
  const errors: string[] = [];
  const n = feed.exhibitions.length;
  if (n < MIN_EXHIBITIONS) errors.push(`Nur ${n} Ausstellungen gefunden (Minimum ${MIN_EXHIBITIONS}) – Seitenstruktur geändert?`);
  const prev = previous?.exhibitions.length ?? 0;
  if (prev > 0 && n < prev * (1 - MAX_DROP)) errors.push(`${n} Ausstellungen statt ${prev} am Vortag – mehr als ${MAX_DROP * 100}% weniger.`);
  for (const e of feed.exhibitions) {
    if (!feed.venues[e.venueId]) errors.push(`Ausstellung ${e.id}: Ort ${e.venueId} fehlt.`);
    if (!DATE_RE.test(e.start) || !DATE_RE.test(e.end) || e.end < e.start) errors.push(`Ausstellung ${e.id}: ungültige Daten ${e.start} – ${e.end}.`);
  }
  return errors;
}
```

**Step 4: Test muss bestehen** → alle grün

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(pipeline): build and validate feed"
```

---

### Task 11: Hauptprogramm + erster echter Lauf

**Files:**
- Create: `pipeline/src/main.ts`
- Modify: `data/overrides.json` (nach dem ersten Lauf)
- Create (wird erzeugt): `site/exhibitions.json`, `data/venues-cache.json`

**Step 1: `src/main.ts`**
```ts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createPoliteFetcher } from './http';
import { listPageUrl, parseList } from './parseList';
import { parseTitle } from './parseTitle';
import { parseDetail } from './parseDetail';
import { CATEGORY_PAGES, parseCategoryLinks } from './parseCategories';
import { CategoryIndex } from './classify';
import { addCoordinates, mergeVenue, resolveVenue } from './venues';
import { geocode } from './geocode';
import { ensureImages, pruneImages } from './images';
import { berlinToday, finalizeFeed, sameContent, validateFeed } from './build';
import type { CategoryLink, Exhibition, ExhibitionImage, Feed, ListItem, Overrides, Venue, VenueCache } from './types';

const ROOT = resolve(import.meta.dirname, '../..');
const SITE = join(ROOT, 'site');
const FEED_FILE = join(SITE, 'exhibitions.json');
const CACHE_FILE = join(ROOT, 'data', 'venues-cache.json');
const OVERRIDES_FILE = join(ROOT, 'data', 'overrides.json');
const MAX_PAGES = 15;

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(file, 'utf8')) as T; } catch { return fallback; }
}
const warn = (m: string) => console.log(`::warning::${m}`);

async function main() {
  const now = new Date();
  const today = berlinToday(now);
  const previous = await readJson<Feed | null>(FEED_FILE, null);
  const cache = await readJson<VenueCache>(CACHE_FILE, {});
  const overrides = await readJson<Overrides>(OVERRIDES_FILE, {});
  const kf = createPoliteFetcher(1000);
  const osm = createPoliteFetcher(1100);

  // 1. Rubriken → Typ-Index
  const links: CategoryLink[] = [];
  for (const c of CATEGORY_PAGES) links.push(...parseCategoryLinks(await (await kf(c.url)).text(), c.type));
  const index = new CategoryIndex(links);
  console.log(`Rubriken: ${links.length} verlinkte Orte`);

  // 2. Listenseiten, bis keine neuen IDs mehr kommen
  const items = new Map<string, ListItem>();
  for (let n = 1; n <= MAX_PAGES; n++) {
    const url = listPageUrl(n);
    const fresh = parseList(await (await kf(url)).text(), url).filter((i) => !items.has(i.sourceId));
    if (fresh.length === 0) break;
    for (const i of fresh) items.set(i.sourceId, i);
  }
  console.log(`Liste: ${items.size} Einträge`);

  // 3. Detailseiten, Orte, Bilder
  await mkdir(join(SITE, 'images'), { recursive: true });
  const venues: Record<string, Venue> = {};
  const exhibitions: Omit<Exhibition, 'firstSeen'>[] = [];
  const keepImages = new Set<string>();

  for (const item of items.values()) {
    const parsed = parseTitle(item.rawTitle);
    if (!parsed) { console.log(`Übersprungen (kein Zeitraum): ${item.rawTitle}`); continue; }
    if (parsed.end < today) continue;

    const detail = parseDetail(await (await kf(item.detailUrl)).text());
    const { venue, warnings } = resolveVenue({ address: detail.address, titleVenueName: parsed.venueName, index, overrides });
    warnings.forEach(warn);
    venues[venue.id] = venues[venue.id] ? mergeVenue(venues[venue.id], venue) : venue;

    const id = `kf-${item.sourceId}`;
    const imageId = detail.imageId ?? item.imageId;
    let image: ExhibitionImage | undefined;
    if (imageId) {
      try {
        const files = await ensureImages(id, imageId, SITE, kf);
        keepImages.add(files.thumb); keepImages.add(files.full);
        image = { ...files, credit: detail.imageCredit };
      } catch (e) {
        warn(`Bild ${imageId} für ${id} fehlgeschlagen: ${e}`);
      }
    }

    exhibitions.push({
      id, title: parsed.title, start: parsed.start, end: parsed.end, venueId: venue.id,
      teaser: item.teaser, paragraphs: detail.paragraphs, image, sourceUrl: item.detailUrl,
    });
  }

  // 4. Koordinaten
  (await addCoordinates(venues, cache, (q) => geocode(q, osm), today)).forEach(warn);

  // 5. Feed bauen, prüfen, schreiben
  const feed = finalizeFeed({ exhibitions, venues, previous, today, now });
  const errors = validateFeed(feed, previous);
  if (errors.length > 0) {
    errors.forEach((e) => console.log(`::error::${e}`));
    process.exit(1);
  }
  const sortedCache = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(CACHE_FILE, JSON.stringify(sortedCache, null, 2) + '\n');
  if (previous && sameContent(previous, feed)) {
    console.log('Keine inhaltlichen Änderungen.');
  } else {
    await writeFile(FEED_FILE, JSON.stringify(feed, null, 2) + '\n');
  }
  const removed = await pruneImages(SITE, keepImages);
  console.log(`Fertig: ${feed.exhibitions.length} Ausstellungen, ${Object.keys(feed.venues).length} Orte, ${removed} alte Bilder entfernt.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
```

**Step 2: Typecheck + Tests**
Run: `npm run typecheck && npm test`
Expected: keine Fehler

**Step 3: Echter Lauf.** Er dauert etwa 2 Minuten, weil pro Sekunde nur eine Seite abgerufen wird.
Run: `npm run scrape`
Expected (sinngemäß):
```
Rubriken: ~45 verlinkte Orte
Liste: ~48 Einträge
Übersprungen (kein Zeitraum): Veranstaltungskalender
…
::warning::Keine Adresse für "Ausstellungsraum Becker" (ausstellungsraum-becker) – …
Fertig: ~44 Ausstellungen, ~32 Orte, 0 alte Bilder entfernt.
```
Prüfen: `site/exhibitions.json` ist plausibel (`jq '.exhibitions | length' ../site/exhibitions.json`), und `site/images/` enthält JPGs.

**Step 4: Warnungen abarbeiten.** Für jede Warnung „Typ unbekannt“ oder „Keine Adresse“ einen Eintrag in `data/overrides.json` anlegen, unter der ID aus den Klammern. Koordinaten findest du auf openstreetmap.org: Rechtsklick → „Adresse anzeigen“. Danach `npm run scrape` noch einmal ausführen. Erwartet: keine Warnungen mehr, und keine erneute Geocoding-Anfrage für bekannte Orte, weil sie im Cache stehen.

**Step 5: Commit**
```bash
cd .. && git add -A && git commit -m "feat(pipeline): main orchestration, first data snapshot"
```

---

### Task 12: GitHub Action + Pages

**Files:**
- Create: `.github/workflows/scrape.yml`

**Step 1: Workflow anlegen**
```yaml
name: scrape

on:
  schedule:
    - cron: '15 3 * * *'   # täglich 04:15 / 05:15 Uhr deutscher Zeit
  workflow_dispatch:

permissions:
  contents: write
  pages: write
  id-token: write

concurrency:
  group: scrape
  cancel-in-progress: false

jobs:
  scrape:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: pipeline/package-lock.json
      - uses: actions/cache@v4
        with:
          path: site/images
          key: images-${{ github.run_id }}
          restore-keys: images-
      - run: npm ci
        working-directory: pipeline
      - run: npm test
        working-directory: pipeline
      - run: npm run scrape
        working-directory: pipeline
      - name: Commit data
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add site/exhibitions.json data/venues-cache.json
          if ! git diff --cached --quiet; then
            git commit -m "data: $(date -u +%F)"
            git push
          fi
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: site
      - id: deploy
        uses: actions/deploy-pages@v4
```
Hinweis: Prüfe vor dem Commit, welche Major-Versionen der Actions aktuell sind, z. B. auf github.com/actions/checkout/releases.

**Step 2: Commit**
```bash
git add -A && git commit -m "ci: daily scrape and pages deploy"
```

**Step 3: Repo auf GitHub anlegen und pushen. Diesen Schritt führt der Nutzer aus, denn er veröffentlicht Code.**
```bash
gh repo create ausstellungsradar-data --public --source . --push
```
Danach: Repo → Settings → Pages → Source: **GitHub Actions**. Dann Actions → scrape → **Run workflow**.

**Step 4: Prüfen**
```bash
curl -sI https://<GITHUB_USER>.github.io/ausstellungsradar-data/exhibitions.json | grep -iE 'HTTP|etag'
```
Expected: `HTTP/2 200` und ein `etag`-Header. Mit diesem ETag `curl -sI -H 'If-None-Match: "<etag>"' …` aufrufen. Erwartet: `HTTP/2 304`.

---

## Phase 2 – iOS-App

Alle Befehle und Pfade dieser Phase beziehen sich auf `exhibitionApp/ios`. Voraussetzungen: Xcode (aktuell) und `brew install xcodegen`.

Vorarbeit (erledigt am 05.12.2026): Branch `neubau-ios`, die alte App liegt in `archiv/`, und es gibt eine `.gitignore` im Wurzelverzeichnis mit `ios/*.xcodeproj`, `ios/build/`, `.build/`, `.swiftpm/` und `xcuserdata/`.

### Task 13: RadarKit-Package + Modelle

**Files:**
- Create: `RadarKit/Package.swift`
- Create: `RadarKit/Sources/RadarKit/Models.swift`
- Create: `RadarKit/Tests/RadarKitTests/TestData.swift`, `ModelsTests.swift`

**Step 1: `Package.swift`**
```swift
// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "RadarKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "RadarKit", targets: ["RadarKit"])],
    targets: [
        .target(name: "RadarKit"),
        .testTarget(name: "RadarKitTests", dependencies: ["RadarKit"]),
    ]
)
```

**Step 2: `TestData.swift`**
```swift
import Foundation
@testable import RadarKit

enum TestData {
    static let feedJSON = """
    {"version":1,"generatedAt":"2026-12-05T03:15:00.000Z",
     "venues":{
       "stadel-museum":{"id":"stadel-museum","name":"Städel Museum","type":"M","street":"Schaumainkai (Museumsufer) 63","zip":"60596","city":"Frankfurt am Main","website":"https://www.staedelmuseum.de/","lat":50.1033,"lng":8.6742},
       "galerie-leuenroth":{"id":"galerie-leuenroth","name":"Galerie Leuenroth","type":"G"},
       "basis-e-v":{"id":"basis-e-v","name":"basis e.V.","type":"A","lat":50.106,"lng":8.668}},
     "exhibitions":[
       {"id":"kf-1","title":"Maria Magdalena","start":"2026-09-17","end":"2027-01-17","venueId":"stadel-museum","teaser":"Sin. Pray. Love.","paragraphs":["Text"],"image":{"thumb":"images/kf-1-9-thumb.jpg","full":"images/kf-1-9-full.jpg","credit":"Städel"},"sourceUrl":"https://www.kultur-frankfurt.de/x","firstSeen":"2026-09-01"},
       {"id":"kf-2","title":"Papierarbeiten","start":"2026-11-01","end":"2026-12-06","venueId":"galerie-leuenroth","teaser":"Neue Arbeiten","paragraphs":[],"sourceUrl":"https://www.kultur-frankfurt.de/y","firstSeen":"2026-12-04"},
       {"id":"kf-3","title":"Abgelaufen","start":"2026-10-01","end":"2026-12-01","venueId":"basis-e-v","teaser":"","paragraphs":[],"sourceUrl":"https://www.kultur-frankfurt.de/z","firstSeen":"2026-10-01"},
       {"id":"kf-4","title":"Junge Positionen","start":"2026-12-10","end":"2026-12-20","venueId":"basis-e-v","teaser":"Gruppenausstellung","paragraphs":[],"sourceUrl":"https://www.kultur-frankfurt.de/w","firstSeen":"2026-12-05"}
     ]}
    """
    static var feedData: Data { Data(feedJSON.utf8) }
    static var feed: Feed { try! JSONDecoder().decode(Feed.self, from: feedData) }
    static let today = LocalDate.date("2026-12-05")!
}
```

**Step 3: Test zuerst schreiben, `ModelsTests.swift`**
```swift
import Testing
@testable import RadarKit

@Test func decodesFeed() {
    let feed = TestData.feed
    #expect(feed.exhibitions.count == 4)
    #expect(feed.venues["stadel-museum"]?.type == .museum)
    #expect(feed.venues["galerie-leuenroth"]?.hasCoordinate == false)
    #expect(feed.exhibitions[0].image?.credit == "Städel")
    #expect(feed.venue(for: feed.exhibitions[1])?.name == "Galerie Leuenroth")
}
```

**Step 4: Test muss fehlschlagen**
Run: `cd RadarKit && swift test` → Build-Fehler (`Feed` unbekannt)

**Step 5: `Models.swift`**
```swift
import Foundation

public enum VenueType: String, Codable, CaseIterable, Sendable, Hashable {
    case museum = "M", gallery = "G", space = "A"

    public var label: String {
        switch self {
        case .museum: "Museen"
        case .gallery: "Galerien"
        case .space: "Ausstellungsräume"
        }
    }
}

public struct Venue: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let type: VenueType
    public let street: String?
    public let zip: String?
    public let city: String?
    public let phone: String?
    public let website: String?
    public let lat: Double?
    public let lng: Double?

    public var hasCoordinate: Bool { lat != nil && lng != nil }
    public var addressLine: String? {
        let parts = [street, [zip, city].compactMap { $0 }.joined(separator: " ")]
            .compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: ", ")
    }
}

public struct ExhibitionImage: Codable, Hashable, Sendable {
    public let thumb: String
    public let full: String
    public let credit: String?
}

public struct Exhibition: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let title: String
    public let start: String
    public let end: String
    public let venueId: String
    public let teaser: String
    public let paragraphs: [String]
    public let image: ExhibitionImage?
    public let sourceUrl: String
    public let firstSeen: String
}

public struct Feed: Codable, Sendable {
    public let version: Int
    public let generatedAt: String
    public let venues: [String: Venue]
    public let exhibitions: [Exhibition]

    public init(version: Int, generatedAt: String, venues: [String: Venue], exhibitions: [Exhibition]) {
        self.version = version; self.generatedAt = generatedAt; self.venues = venues; self.exhibitions = exhibitions
    }

    public static let empty = Feed(version: 1, generatedAt: "", venues: [:], exhibitions: [])

    public func venue(for exhibition: Exhibition) -> Venue? { venues[exhibition.venueId] }
}
```

**Step 6: `LocalDate` wird schon von TestData verwendet. Deshalb hier `Sources/RadarKit/LocalDate.swift` anlegen:**
```swift
import Foundation

public enum LocalDate {
    public static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return c
    }()

    public static func date(_ iso: String) -> Date? {
        let p = iso.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    public static func string(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    public static func days(from a: Date, to b: Date) -> Int {
        calendar.dateComponents([.day], from: calendar.startOfDay(for: a), to: calendar.startOfDay(for: b)).day ?? 0
    }

    public static func display(_ iso: String) -> String {
        guard let d = date(iso) else { return iso }
        let style = Date.FormatStyle(date: .long, time: .omitted, locale: Locale(identifier: "de_DE"),
                                     calendar: calendar, timeZone: calendar.timeZone)
        return d.formatted(style)
    }
}
```

**Step 7: Test muss bestehen** → `swift test` → 1 test passed

**Step 8: Commit**
```bash
cd .. && git add -A && git commit -m "feat(ios): RadarKit models"
```

---

### Task 14: Countdown + Datumsanzeige

**Files:**
- Create: `RadarKit/Sources/RadarKit/Countdown.swift`
- Test: `RadarKit/Tests/RadarKitTests/CountdownTests.swift`

**Step 1: Test schreiben**
```swift
import Testing
@testable import RadarKit

@Suite struct CountdownTests {
    let today = TestData.today // 2026-12-05

    @Test(arguments: [
        ("2026-12-05", "2026-12-20", "Beginnt heute"),
        ("2026-12-06", "2026-12-20", "Beginnt morgen"),
        ("2026-12-10", "2026-12-20", "Beginnt in 5 Tagen"),
        ("2026-11-01", "2026-12-05", "Letzter Tag"),
        ("2026-11-01", "2026-12-06", "Endet morgen"),
        ("2026-11-01", "2026-12-07", "Endet übermorgen"),
        ("2026-09-17", "2027-01-17", "Noch 43 Tage"),
        ("2026-09-17", "2026-12-01", "Beendet"),
    ])
    func text(start: String, end: String, expected: String) {
        #expect(Countdown.text(start: start, end: end, today: today) == expected)
    }

    @Test func displayDate() {
        #expect(LocalDate.display("2026-12-05") == "5. Dezember 2026")
    }
}
```

**Step 2: Test muss fehlschlagen** → `swift test` → Build-Fehler

**Step 3: `Countdown.swift`**
```swift
import Foundation

public enum Countdown {
    public static func text(start: String, end: String, today: Date) -> String {
        guard let s = LocalDate.date(start), let e = LocalDate.date(end) else { return "" }
        let untilStart = LocalDate.days(from: today, to: s)
        if untilStart >= 0 {
            switch untilStart {
            case 0: return "Beginnt heute"
            case 1: return "Beginnt morgen"
            default: return "Beginnt in \(untilStart) Tagen"
            }
        }
        let left = LocalDate.days(from: today, to: e)
        switch left {
        case ..<0: return "Beendet"
        case 0: return "Letzter Tag"
        case 1: return "Endet morgen"
        case 2: return "Endet übermorgen"
        default: return "Noch \(left) Tage"
        }
    }
}
```

**Step 4: Test muss bestehen** → 9 passed (inkl. Models)

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): countdown texts"
```

---

### Task 15: Filtern + Suchen

**Files:**
- Create: `RadarKit/Sources/RadarKit/FeedQuery.swift`
- Test: `RadarKit/Tests/RadarKitTests/FeedQueryTests.swift`

**Step 1: Test schreiben**
```swift
import Testing
@testable import RadarKit

@Suite struct FeedQueryTests {
    let feed = TestData.feed
    let today = TestData.today

    @Test func defaultShowsRunningSortedByEnd() {
        #expect(FeedQuery().apply(to: feed, today: today).map(\.id) == ["kf-2", "kf-4", "kf-1"])
    }
    @Test func filtersByType() {
        #expect(FeedQuery(types: [.museum]).apply(to: feed, today: today).map(\.id) == ["kf-1"])
        #expect(FeedQuery(types: []).apply(to: feed, today: today).isEmpty)
    }
    @Test func searchesTitleVenueAndTeaserIgnoringCaseAndDiacritics() {
        #expect(FeedQuery(text: "leuenroth").apply(to: feed, today: today).map(\.id) == ["kf-2"])
        #expect(FeedQuery(text: "stadel").apply(to: feed, today: today).map(\.id) == ["kf-1"])
        #expect(FeedQuery(text: "gruppen").apply(to: feed, today: today).map(\.id) == ["kf-4"])
    }
    @Test func typeStringRoundTrip() {
        #expect(FeedQuery.types(from: "MA") == [.museum, .space])
        #expect(FeedQuery.string(from: [.space, .museum]) == "MA")
    }
}
```

**Step 2: Test muss fehlschlagen** → Build-Fehler

**Step 3: `FeedQuery.swift`**
```swift
import Foundation

public struct FeedQuery: Sendable {
    public var types: Set<VenueType>
    public var text: String

    public init(types: Set<VenueType> = Set(VenueType.allCases), text: String = "") {
        self.types = types; self.text = text
    }

    public func apply(to feed: Feed, today: Date) -> [Exhibition] {
        let todayString = LocalDate.string(today)
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return feed.exhibitions
            .filter { e in
                guard e.end >= todayString, let v = feed.venues[e.venueId], types.contains(v.type) else { return false }
                guard !q.isEmpty else { return true }
                return [e.title, v.name, e.teaser].contains { $0.localizedStandardContains(q) }
            }
            .sorted { ($0.end, $0.title) < ($1.end, $1.title) }
    }

    /// Für @AppStorage: "MGA" <-> Set<VenueType>
    public static func types(from string: String) -> Set<VenueType> {
        Set(string.compactMap { VenueType(rawValue: String($0)) })
    }
    public static func string(from types: Set<VenueType>) -> String {
        VenueType.allCases.filter(types.contains).map(\.rawValue).joined()
    }
}
```

**Step 4: Test muss bestehen** → alle grün

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): feed filtering and search"
```

---

### Task 16: „NEU“-Markierung

**Files:**
- Create: `RadarKit/Sources/RadarKit/NewnessTracker.swift`
- Test: `RadarKit/Tests/RadarKitTests/NewnessTrackerTests.swift`

**Step 1: Test schreiben**
```swift
import Foundation
import Testing
@testable import RadarKit

@Suite struct NewnessTrackerTests {
    @Test func beginSessionReturnsPreviousDay() {
        let defaults = UserDefaults(suiteName: UUID().uuidString)!
        let tracker = NewnessTracker(defaults: defaults)
        #expect(tracker.beginSession(today: LocalDate.date("2026-12-04")!) == nil)
        #expect(tracker.beginSession(today: LocalDate.date("2026-12-05")!) == "2026-12-04")
    }

    @Test func isNewComparesFirstSeen() {
        let ex = TestData.feed.exhibitions[1] // firstSeen 2026-12-04
        #expect(NewnessTracker.isNew(ex, since: "2026-12-03"))
        #expect(!NewnessTracker.isNew(ex, since: "2026-12-04"))
        #expect(!NewnessTracker.isNew(ex, since: nil)) // erster Start: nichts ist "neu"
    }
}
```

**Step 2: Test muss fehlschlagen** → Build-Fehler

**Step 3: `NewnessTracker.swift`**
```swift
import Foundation

public struct NewnessTracker {
    private let defaults: UserDefaults
    private let key = "lastVisitDay"

    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    /// Liefert den Tag des vorherigen Besuchs (nil beim ersten Start) und merkt sich heute.
    public func beginSession(today: Date) -> String? {
        let previous = defaults.string(forKey: key)
        defaults.set(LocalDate.string(today), forKey: key)
        return previous
    }

    public static func isNew(_ exhibition: Exhibition, since lastVisit: String?) -> Bool {
        guard let lastVisit else { return false }
        return exhibition.firstSeen > lastVisit
    }
}
```

**Step 4: Test muss bestehen** → alle grün

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): newness tracking"
```

---

### Task 17: FeedStore (Laden mit ETag + Datei-Cache)

**Files:**
- Create: `RadarKit/Sources/RadarKit/FeedStore.swift`
- Test: `RadarKit/Tests/RadarKitTests/FeedStoreTests.swift`

**Step 1: Test schreiben**
```swift
import Foundation
import Testing
@testable import RadarKit

final class RequestLog: @unchecked Sendable { var ifNoneMatch: [String?] = [] }

struct MockHTTP: HTTPClient {
    let log: RequestLog
    let respond: @Sendable (URLRequest) throws -> (Data, Int, [String: String])
    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        log.ifNoneMatch.append(request.value(forHTTPHeaderField: "If-None-Match"))
        let (data, status, headers) = try respond(request)
        return (data, HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: headers)!)
    }
}

@MainActor @Suite struct FeedStoreTests {
    let url = URL(string: "https://example.org/ausstellungsradar/exhibitions.json")!
    func tempDir() -> URL { FileManager.default.temporaryDirectory.appending(path: UUID().uuidString) }

    @Test func usesSeedWhenNoCache() {
        let store = FeedStore(feedURL: url, cacheDir: tempDir(), seed: TestData.feedData, http: MockHTTP(log: RequestLog()) { _ in throw URLError(.notConnectedToInternet) })
        #expect(store.feed.exhibitions.count == 4)
    }

    @Test func refreshPersistsAndSendsETagNextTime() async {
        let dir = tempDir()
        let log = RequestLog()
        let http = MockHTTP(log: log) { req in
            req.value(forHTTPHeaderField: "If-None-Match") == "\"v1\"" ? (Data(), 304, [:]) : (TestData.feedData, 200, ["ETag": "\"v1\""])
        }
        let store = FeedStore(feedURL: url, cacheDir: dir, seed: nil, http: http)
        #expect(store.feed.exhibitions.isEmpty)

        await store.refresh()
        #expect(store.feed.exhibitions.count == 4)
        #expect(store.lastError == nil)

        await store.refresh()
        #expect(log.ifNoneMatch == [nil, "\"v1\""])
        #expect(store.feed.exhibitions.count == 4)

        let reopened = FeedStore(feedURL: url, cacheDir: dir, seed: nil, http: http)
        #expect(reopened.feed.exhibitions.count == 4)
    }

    @Test func errorKeepsFeed() async {
        let store = FeedStore(feedURL: url, cacheDir: tempDir(), seed: TestData.feedData, http: MockHTTP(log: RequestLog()) { _ in throw URLError(.timedOut) })
        await store.refresh()
        #expect(store.feed.exhibitions.count == 4)
        #expect(store.lastError != nil)
    }

    @Test func resolvesImageURLsRelativeToFeed() {
        let store = FeedStore(feedURL: url, cacheDir: tempDir(), seed: nil, http: MockHTTP(log: RequestLog()) { _ in throw URLError(.timedOut) })
        #expect(store.imageURL("images/a.jpg").absoluteString == "https://example.org/ausstellungsradar/images/a.jpg")
    }
}
```

**Step 2: Test muss fehlschlagen** → Build-Fehler

**Step 3: `FeedStore.swift`**
```swift
import Foundation
import Observation

public protocol HTTPClient: Sendable {
    func data(for request: URLRequest) async throws -> (Data, URLResponse)
}

public struct URLSessionClient: HTTPClient {
    public init() {}
    public func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        try await URLSession.shared.data(for: request)
    }
}

@MainActor @Observable
public final class FeedStore {
    public private(set) var feed: Feed
    public private(set) var isRefreshing = false
    public private(set) var lastError: String?

    public let feedURL: URL
    private let cacheDir: URL
    private let http: HTTPClient
    private var dataFile: URL { cacheDir.appending(path: "exhibitions.json") }
    private var etagFile: URL { cacheDir.appending(path: "exhibitions.etag") }

    public init(feedURL: URL, cacheDir: URL, seed: Data?, http: HTTPClient = URLSessionClient()) {
        self.feedURL = feedURL
        self.cacheDir = cacheDir
        self.http = http
        let decoder = JSONDecoder()
        if let cached = try? Data(contentsOf: cacheDir.appending(path: "exhibitions.json")),
           let feed = try? decoder.decode(Feed.self, from: cached) {
            self.feed = feed
        } else if let seed, let feed = try? decoder.decode(Feed.self, from: seed) {
            self.feed = feed
        } else {
            self.feed = .empty
        }
    }

    public func refresh() async {
        guard !isRefreshing else { return }
        isRefreshing = true
        defer { isRefreshing = false }

        var request = URLRequest(url: feedURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        if FileManager.default.fileExists(atPath: dataFile.path),
           let etag = try? String(contentsOf: etagFile, encoding: .utf8) {
            request.setValue(etag, forHTTPHeaderField: "If-None-Match")
        }
        do {
            let (data, response) = try await http.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            switch httpResponse.statusCode {
            case 304:
                break
            case 200:
                let newFeed = try JSONDecoder().decode(Feed.self, from: data)
                try FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)
                try data.write(to: dataFile, options: .atomic)
                if let etag = httpResponse.value(forHTTPHeaderField: "ETag") {
                    try etag.write(to: etagFile, atomically: true, encoding: .utf8)
                }
                feed = newFeed
            default:
                throw URLError(.badServerResponse)
            }
            lastError = nil
        } catch {
            lastError = "Aktualisierung fehlgeschlagen – es werden die zuletzt geladenen Daten angezeigt."
        }
    }

    public func imageURL(_ path: String) -> URL {
        URL(string: path, relativeTo: feedURL)!.absoluteURL
    }
}
```

**Step 4: Test muss bestehen** → `swift test` → alle grün

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): feed store with etag and file cache"
```

---

### Task 18: App-Gerüst (XcodeGen, Config, Seed)

**Files:**
- Create: `project.yml`
- Create: `App/AusstellungsradarApp.swift`, `App/Config.swift`, `App/Router.swift`, `App/RootView.swift`, `App/Style.swift`, `App/RemoteImage.swift`
- Create: `App/Resources/seed.json` (Kopie von `site/exhibitions.json`)
- Create: `scripts/update-seed.sh`

**Step 1: `project.yml`**
```yaml
name: Ausstellungsradar
options:
  bundleIdPrefix: de.kirchner
  deploymentTarget:
    iOS: "17.0"
packages:
  RadarKit:
    path: RadarKit
targets:
  Ausstellungsradar:
    type: application
    platform: iOS
    sources: [App]
    dependencies:
      - package: RadarKit
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: de.kirchner.exhibition   # MUSS der Bundle-ID in App Store Connect entsprechen (siehe Hinweis unten)
        DEVELOPMENT_TEAM: SBF286BH4M                         # Team der alten App
        MARKETING_VERSION: "2.0.0"                           # > 1.2.2 (letzte veröffentlichte Version)
        CURRENT_PROJECT_VERSION: "1"
        SWIFT_VERSION: "5.0"
        SWIFT_STRICT_CONCURRENCY: complete
        GENERATE_INFOPLIST_FILE: YES
        INFOPLIST_KEY_CFBundleDisplayName: Ausstellungsradar
        INFOPLIST_KEY_UILaunchScreen_Generation: YES
        INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone: UIInterfaceOrientationPortrait
        INFOPLIST_KEY_NSLocationWhenInUseUsageDescription: "Zeigt Ihren Standort auf der Karte, damit Sie Ausstellungen in der Nähe finden."
        TARGETED_DEVICE_FAMILY: "1"
```
**Bestehender App-Store-Eintrag:** Die App existiert in App Store Connect (App-ID `1062666187`, Team `SBF286BH4M`, letzte Version 1.2.2). Am 05.12.2026 war sie im deutschen Store nicht verfügbar. Die neue App wird als Version 2.0.0 auf **denselben Eintrag** hochgeladen. Dafür muss die Bundle-ID exakt übereinstimmen.
- Im alten Repo stehen zwei Kandidaten: `de.kirchner.exhibition` (letzter iOS-Build in `platforms/ios`) und `de.kirchner.ausstellungsradar` (Commit `3a1699f`, 2016).
- **Vor diesem Task** prüft der Nutzer in App Store Connect unter App-Informationen → Bundle-ID, welche richtig ist, und trägt sie in `project.yml` ein.

**Step 2: `App/Config.swift`.** `<GITHUB_USER>` durch den Namen aus Task 12 ersetzen.
```swift
import Foundation

enum Config {
    static let feedURL = URL(string: "https://<GITHUB_USER>.github.io/ausstellungsradar-data/exhibitions.json")!
    static let contactMail = "hallo@ausstellungsradar.de"
}
```

**Step 3: `App/Router.swift`**
```swift
import Observation

@MainActor @Observable
final class Router {
    enum Tab: Hashable { case list, map, info }
    var tab: Tab = .list
    var focusedVenueId: String?

    func showOnMap(_ venueId: String) {
        focusedVenueId = venueId
        tab = .map
    }
}
```

**Step 4: `App/Style.swift`**
```swift
import SwiftUI
import RadarKit

extension VenueType {
    var color: Color {
        switch self {
        case .museum: .red
        case .gallery: .blue
        case .space: .orange
        }
    }
    var symbol: String {
        switch self {
        case .museum: "building.columns"
        case .gallery: "photo.artframe"
        case .space: "square.on.square.dashed"
        }
    }
}
```

**Step 5: `App/RemoteImage.swift`.** Der Bild-Cache funktioniert auch offline. Die Dateinamen ändern sich nie (die ImageID steckt im Namen), deshalb ist `returnCacheDataElseLoad` hier richtig.
```swift
import SwiftUI
import RadarKit

struct RemoteImage: View {
    let url: URL?
    var contentMode: ContentMode = .fill
    var placeholderType: VenueType = .space
    @State private var image: UIImage?

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().aspectRatio(contentMode: contentMode)
            } else {
                Rectangle().fill(placeholderType.color.opacity(0.15))
                    .overlay(Image(systemName: placeholderType.symbol).foregroundStyle(placeholderType.color))
            }
        }
        .task(id: url) {
            guard let url else { return }
            let request = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad)
            if let (data, _) = try? await URLSession.shared.data(for: request), let img = UIImage(data: data) {
                image = img
            }
        }
    }
}
```

**Step 6: `App/AusstellungsradarApp.swift`**
```swift
import SwiftUI
import RadarKit

@main
struct AusstellungsradarApp: App {
    @State private var store: FeedStore
    @State private var router = Router()
    @State private var lastVisit: String?
    @Environment(\.scenePhase) private var scenePhase

    init() {
        URLCache.shared = URLCache(memoryCapacity: 20_000_000, diskCapacity: 200_000_000)
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let seed = Bundle.main.url(forResource: "seed", withExtension: "json").flatMap { try? Data(contentsOf: $0) }
        _store = State(initialValue: FeedStore(feedURL: Config.feedURL, cacheDir: support, seed: seed))
        _lastVisit = State(initialValue: NewnessTracker().beginSession(today: .now))
    }

    var body: some Scene {
        WindowGroup {
            RootView(lastVisit: lastVisit)
                .environment(store)
                .environment(router)
                .onChange(of: scenePhase, initial: true) { _, phase in
                    if phase == .active { Task { await store.refresh() } }
                }
        }
    }
}
```

**Step 7: `App/RootView.swift`.** Die drei Tabs sind vorerst Platzhalter, die Tasks 19 bis 22 ersetzen sie.
```swift
import SwiftUI
import RadarKit

struct RootView: View {
    let lastVisit: String?
    @Environment(FeedStore.self) private var store
    @Environment(Router.self) private var router

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.tab) {
            Text("Liste").tabItem { Label("Ausstellungen", systemImage: "list.bullet") }
                .badge(newCount).tag(Router.Tab.list)
            Text("Karte").tabItem { Label("Karte", systemImage: "map") }.tag(Router.Tab.map)
            Text("Info").tabItem { Label("Info", systemImage: "info.circle") }.tag(Router.Tab.info)
        }
    }

    private var newCount: Int {
        store.feed.exhibitions.filter { NewnessTracker.isNew($0, since: lastVisit) }.count
    }
}
```

**Step 8: Seed + Skript**
```bash
mkdir -p App/Resources scripts
cp ../../ausstellungsradar-data/site/exhibitions.json App/Resources/seed.json
cat > scripts/update-seed.sh <<'EOF'
#!/bin/sh
# Vor jedem App-Store-Release: aktuellen Feed als Startbestand ins Bundle legen.
set -e
cd "$(dirname "$0")/.."
URL=$(grep -o 'https://[^"]*exhibitions.json' App/Config.swift)
curl -fsSL "$URL" -o App/Resources/seed.json
echo "seed.json aktualisiert: $(grep -c '"id": "kf-' App/Resources/seed.json) Ausstellungen"
EOF
chmod +x scripts/update-seed.sh
```

**Step 9: Projekt erzeugen + bauen**
```bash
xcodegen generate
xcrun simctl list devices available | grep iPhone   # einen Namen wählen, z. B. "iPhone 16"
xcodebuild -project Ausstellungsradar.xcodeproj -scheme Ausstellungsradar \
  -destination 'platform=iOS Simulator,name=iPhone 16' build | tail -3
```
Expected: `** BUILD SUCCEEDED **`

**Step 10: Commit**
```bash
git add -A && git commit -m "feat(ios): app shell with xcodegen, store, router, seed"
```

---

### Task 19: Liste

**Files:**
- Create: `App/ExhibitionListView.swift`, `App/ExhibitionRow.swift`
- Modify: `App/RootView.swift` (Platzhalter `Text("Liste")` ersetzen)

**Step 1: `ExhibitionRow.swift`**
```swift
import SwiftUI
import RadarKit

struct ExhibitionRow: View {
    let exhibition: Exhibition
    let venue: Venue?
    let isNew: Bool
    @Environment(FeedStore.self) private var store

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            RemoteImage(url: exhibition.image.map { store.imageURL($0.thumb) }, placeholderType: venue?.type ?? .space)
                .frame(width: 88, height: 66)
                .clipShape(RoundedRectangle(cornerRadius: 6))
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(Countdown.text(start: exhibition.start, end: exhibition.end, today: .now))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    if isNew {
                        Text("NEU").font(.caption2.bold())
                            .padding(.horizontal, 5).padding(.vertical, 1)
                            .background(.red, in: Capsule()).foregroundStyle(.white)
                    }
                }
                Text(exhibition.title).font(.headline).lineLimit(2)
                if let venue {
                    Text(venue.name).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
        .padding(.vertical, 2)
    }
}
```

**Step 2: `ExhibitionListView.swift`**
```swift
import SwiftUI
import RadarKit

struct ExhibitionListView: View {
    let lastVisit: String?
    @Environment(FeedStore.self) private var store
    @AppStorage("typeFilter") private var typeFilter = "MGA"
    @State private var searchText = ""

    private var types: Set<VenueType> { FeedQuery.types(from: typeFilter) }

    var body: some View {
        NavigationStack {
            let items = FeedQuery(types: types, text: searchText).apply(to: store.feed, today: .now)
            List {
                if let error = store.lastError {
                    Label(error, systemImage: "wifi.slash").font(.footnote).foregroundStyle(.secondary)
                }
                ForEach(items) { exhibition in
                    NavigationLink(value: exhibition) {
                        ExhibitionRow(exhibition: exhibition,
                                      venue: store.feed.venue(for: exhibition),
                                      isNew: NewnessTracker.isNew(exhibition, since: lastVisit))
                    }
                }
            }
            .listStyle(.plain)
            .overlay {
                if items.isEmpty {
                    if searchText.isEmpty {
                        ContentUnavailableView("Keine Ausstellungen", systemImage: "photo.on.rectangle.angled",
                                               description: Text("Filter prüfen oder nach unten ziehen zum Aktualisieren."))
                    } else {
                        ContentUnavailableView.search(text: searchText)
                    }
                }
            }
            .navigationTitle("Ausstellungen")
            .navigationDestination(for: Exhibition.self) { ExhibitionDetailView(exhibition: $0) }
            .searchable(text: $searchText, prompt: "Titel, Ort, Stichwort")
            .refreshable { await store.refresh() }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        ForEach(VenueType.allCases, id: \.self) { type in
                            Toggle(type.label, isOn: binding(for: type))
                        }
                    } label: {
                        Label("Filter", systemImage: types.count == VenueType.allCases.count
                              ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
                    }
                }
            }
        }
    }

    private func binding(for type: VenueType) -> Binding<Bool> {
        Binding(
            get: { types.contains(type) },
            set: { isOn in
                var s = types
                if isOn { s.insert(type) } else { s.remove(type) }
                typeFilter = FeedQuery.string(from: s)
            }
        )
    }
}
```
Damit das Projekt baut, bevor es Task 20 gibt, als Zwischenstand eine minimale `App/ExhibitionDetailView.swift` anlegen:
```swift
import SwiftUI
import RadarKit

struct ExhibitionDetailView: View {
    let exhibition: Exhibition
    var showsMapButton = true
    var body: some View { Text(exhibition.title) }
}
```

**Step 3: In `RootView.swift` ersetzen**
```swift
            ExhibitionListView(lastVisit: lastVisit).tabItem { Label("Ausstellungen", systemImage: "list.bullet") }
                .badge(newCount).tag(Router.Tab.list)
```

**Step 4: Bauen + im Simulator prüfen**
```bash
xcodegen generate && xcodebuild -project Ausstellungsradar.xcodeproj -scheme Ausstellungsradar \
  -destination 'platform=iOS Simulator,name=iPhone 16' build | tail -1
```
Expected: `** BUILD SUCCEEDED **`. Dann in Xcode starten (`open Ausstellungsradar.xcodeproj`, ⌘R) und prüfen:
- Die Liste erscheint sofort aus `seed.json`.
- Die Sortierung läuft nach Ende.
- Countdown-Texte stimmen.
- Suche nach „städel“ und „stadel“ funktioniert.
- Filter-Menü schaltet die Typen. Die Auswahl bleibt nach einem Neustart erhalten.
- Herunterziehen lädt neu.

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): exhibition list with search and filter"
```

---

### Task 20: Detailseite + Kalender

**Files:**
- Modify: `App/ExhibitionDetailView.swift` (komplett ersetzen)
- Create: `App/CalendarEventSheet.swift`

**Step 1: `CalendarEventSheet.swift`.** Ab iOS 17 braucht `EKEventEditViewController` **keine** Kalender-Berechtigung. Er läuft in einem eigenen Prozess, und der Nutzer bestätigt dort selbst.
```swift
import SwiftUI
import EventKit
import EventKitUI
import RadarKit

struct CalendarEventSheet: UIViewControllerRepresentable {
    let exhibition: Exhibition
    let venue: Venue?
    @Environment(\.dismiss) private var dismiss

    func makeCoordinator() -> Coordinator { Coordinator(dismiss: dismiss) }

    func makeUIViewController(context: Context) -> EKEventEditViewController {
        let store = EKEventStore()
        let event = EKEvent(eventStore: store)
        event.title = exhibition.title
        event.location = [venue?.name, venue?.addressLine].compactMap { $0 }.joined(separator: ", ")
        event.notes = [exhibition.teaser, exhibition.sourceUrl].filter { !$0.isEmpty }.joined(separator: "\n\n")
        event.isAllDay = true
        let day = Calendar.current.startOfDay(for: .now)
        event.startDate = day
        event.endDate = day
        if let website = venue?.website { event.url = URL(string: website) }

        let controller = EKEventEditViewController()
        controller.eventStore = store
        controller.event = event
        controller.editViewDelegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: EKEventEditViewController, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, EKEventEditViewDelegate {
        let dismiss: DismissAction
        init(dismiss: DismissAction) { self.dismiss = dismiss }
        func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
            dismiss()
        }
    }
}
```

**Step 2: `ExhibitionDetailView.swift`**
```swift
import SwiftUI
import RadarKit

struct ExhibitionDetailView: View {
    let exhibition: Exhibition
    var showsMapButton = true
    @Environment(FeedStore.self) private var store
    @Environment(Router.self) private var router
    @State private var showCalendar = false

    private var venue: Venue? { store.feed.venue(for: exhibition) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let image = exhibition.image {
                    VStack(alignment: .leading, spacing: 4) {
                        RemoteImage(url: store.imageURL(image.full), contentMode: .fit, placeholderType: venue?.type ?? .space)
                            .frame(maxWidth: .infinity, minHeight: 200)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        if let credit = image.credit {
                            Text("Foto: \(credit)").font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(Countdown.text(start: exhibition.start, end: exhibition.end, today: .now))
                        .font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                    Text(exhibition.title).font(.title2.bold())
                    Text("\(LocalDate.display(exhibition.start)) – \(LocalDate.display(exhibition.end))")
                        .font(.subheadline)
                }

                ForEach(Array(exhibition.paragraphs.enumerated()), id: \.offset) { _, paragraph in
                    Text(paragraph)
                }

                if let venue { venueCard(venue) }

                HStack {
                    Button { showCalendar = true } label: { Label("Kalender", systemImage: "calendar.badge.plus") }
                    if showsMapButton, let venue, venue.hasCoordinate {
                        Button { router.showOnMap(venue.id) } label: { Label("Karte", systemImage: "map") }
                    }
                    if let website = venue?.website, let url = URL(string: website) {
                        Link(destination: url) { Label("Website", systemImage: "safari") }
                    }
                }
                .buttonStyle(.bordered)

                if let source = URL(string: exhibition.sourceUrl) {
                    Link("Quelle: kultur-frankfurt.de", destination: source).font(.footnote)
                }
            }
            .padding()
        }
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showCalendar) { CalendarEventSheet(exhibition: exhibition, venue: venue) }
    }

    private func venueCard(_ venue: Venue) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Label(venue.name, systemImage: venue.type.symbol).font(.headline).foregroundStyle(venue.type.color)
            if let line = venue.addressLine { Text(line) }
            if let phone = venue.phone, let tel = URL(string: "tel:\(phone.filter { "+0123456789".contains($0) })") {
                Link(phone, destination: tel)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 8))
    }
}
```

**Step 3: Bauen + prüfen**
Wie in Task 19 bauen. Dann im Simulator prüfen:
- Bild und Bildnachweis erscheinen.
- Texte und Datum stimmen („18. November 2026 – 6. Dezember 2026“).
- „Kalender“ öffnet die System-Ansicht für den Termin, vorbefüllt als ganztägig.
- „Website“ öffnet Safari.

**Step 4: Commit**
```bash
git add -A && git commit -m "feat(ios): exhibition detail with calendar sheet"
```

---

### Task 21: Karte

**Files:**
- Create: `App/VenueMapView.swift`, `App/VenueSheet.swift`
- Modify: `App/RootView.swift` (Platzhalter `Text("Karte")` ersetzen)

**Step 1: `VenueSheet.swift`**
```swift
import SwiftUI
import RadarKit

struct VenueSheet: View {
    let venue: Venue
    let exhibitions: [Exhibition]

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if let line = venue.addressLine { Text(line) }
                    if let website = venue.website, let url = URL(string: website) { Link("Website", destination: url) }
                }
                Section("Ausstellungen") {
                    ForEach(exhibitions) { exhibition in
                        NavigationLink(value: exhibition) {
                            VStack(alignment: .leading) {
                                Text(exhibition.title).font(.headline)
                                Text(Countdown.text(start: exhibition.start, end: exhibition.end, today: .now))
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle(venue.name)
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: Exhibition.self) { ExhibitionDetailView(exhibition: $0, showsMapButton: false) }
        }
    }
}
```

**Step 2: `VenueMapView.swift`**
```swift
import SwiftUI
import MapKit
import RadarKit

struct VenueMapView: View {
    @Environment(FeedStore.self) private var store
    @Environment(Router.self) private var router
    @AppStorage("typeFilter") private var typeFilter = "MGA"
    @State private var position: MapCameraPosition = .region(
        MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: 50.1109, longitude: 8.6821),
                           latitudinalMeters: 6000, longitudinalMeters: 6000))
    @State private var selected: Venue?

    private struct Pin: Identifiable {
        let venue: Venue
        let exhibitions: [Exhibition]
        var id: String { venue.id }
        var coordinate: CLLocationCoordinate2D { .init(latitude: venue.lat!, longitude: venue.lng!) }
    }

    private var pins: [Pin] {
        let items = FeedQuery(types: FeedQuery.types(from: typeFilter)).apply(to: store.feed, today: .now)
        return Dictionary(grouping: items, by: \.venueId)
            .compactMap { id, exhibitions in
                guard let venue = store.feed.venues[id], venue.hasCoordinate else { return nil }
                return Pin(venue: venue, exhibitions: exhibitions)
            }
            .sorted { $0.venue.name < $1.venue.name }
    }

    var body: some View {
        NavigationStack {
            Map(position: $position) {
                ForEach(pins) { pin in
                    Annotation(pin.venue.name, coordinate: pin.coordinate) {
                        Button { selected = pin.venue } label: {
                            Image(systemName: pin.venue.type.symbol)
                                .font(.caption.bold())
                                .padding(7)
                                .background(pin.venue.type.color, in: Circle())
                                .foregroundStyle(.white)
                        }
                    }
                }
                UserAnnotation()
            }
            .mapControls { MapUserLocationButton(); MapCompass() }
            .navigationTitle("Karte")
            .navigationBarTitleDisplayMode(.inline)
            .sheet(item: $selected) { venue in
                VenueSheet(venue: venue, exhibitions: pins.first { $0.id == venue.id }?.exhibitions ?? [])
                    .presentationDetents([.medium, .large])
            }
            .onChange(of: router.focusedVenueId, initial: true) { _, id in focus(on: id) }
        }
    }

    private func focus(on venueId: String?) {
        guard let venueId, let venue = store.feed.venues[venueId], let lat = venue.lat, let lng = venue.lng else { return }
        withAnimation {
            position = .region(MKCoordinateRegion(center: .init(latitude: lat, longitude: lng),
                                                  latitudinalMeters: 800, longitudinalMeters: 800))
        }
        selected = venue
        router.focusedVenueId = nil
    }
}
```

**Step 3: In `RootView.swift` ersetzen**
```swift
            VenueMapView().tabItem { Label("Karte", systemImage: "map") }.tag(Router.Tab.map)
```

**Step 4: Bauen + prüfen**
Bauen wie in Task 19. Im Simulator prüfen:
- Marker in den Farben rot, blau und orange.
- Tippen öffnet das Sheet mit den Ausstellungen, von dort geht es zur Detailseite.
- Der Filter aus der Liste wirkt auch auf der Karte.
- In der Detailseite springt „Karte“ zum Ort und öffnet das Sheet.
- Der Standort-Button fragt nach der Berechtigung.

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): venue map"
```

---

### Task 22: Info-Seite

**Files:**
- Create: `App/InfoView.swift`
- Modify: `App/RootView.swift` (Platzhalter `Text("Info")` ersetzen)
- Referenz: `exhibitionApp/archiv/www/templates/tab-imprint.html` (Impressumstext übernehmen)

**Step 1: `InfoView.swift`**
```swift
import SwiftUI
import RadarKit

struct InfoView: View {
    @Environment(FeedStore.self) private var store

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Mit dem Ausstellungsradar verpassen Sie keine Ausstellung in Frankfurts Museen, Galerien und Ausstellungsräumen – sortiert nach Ablaufdatum.")
                    Text("Die Daten werden täglich aktualisiert und sind auch offline verfügbar.")
                }
                Section("Daten") {
                    LabeledContent("Ausstellungen", value: "\(store.feed.exhibitions.count)")
                    if let date = ISO8601DateFormatter.withFractionalSeconds.date(from: store.feed.generatedAt) {
                        LabeledContent("Stand", value: date.formatted(date: .abbreviated, time: .shortened))
                    }
                    Link("Quelle: KulturPortal Frankfurt", destination: URL(string: "https://www.kultur-frankfurt.de")!)
                    Text("Koordinaten: © OpenStreetMap-Mitwirkende").font(.footnote).foregroundStyle(.secondary)
                }
                Section {
                    Link("Fehler melden / Ausstellung fehlt",
                         destination: URL(string: "mailto:\(Config.contactMail)?subject=Ausstellungsradar")!)
                }
                Section("Impressum") {
                    Text("""
                    <Impressumstext aus exhibitionApp/archiv/www/templates/tab-imprint.html hier einfügen>
                    """)
                    .font(.footnote)
                }
                Section {
                    LabeledContent("Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "–")
                }
            }
            .navigationTitle("Info")
        }
    }
}

private extension ISO8601DateFormatter {
    static let withFractionalSeconds: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
}
```

**Step 2: Impressum einfügen.** `exhibitionApp/archiv/www/templates/tab-imprint.html` lesen, den reinen Text ohne HTML-Tags übernehmen und den Platzhalter ersetzen. Mit dem Nutzer klären, ob die Angaben noch stimmen.

**Step 3: In `RootView.swift` ersetzen**
```swift
            InfoView().tabItem { Label("Info", systemImage: "info.circle") }.tag(Router.Tab.info)
```

**Step 4: Bauen + prüfen**
Bauen wie in Task 19. Im Simulator prüfen: Der Stand wird angezeigt, und der Mail-Link öffnet Mail. Im Simulator geht das nur mit eingerichtetem Mail-Konto, auf dem Gerät immer.

**Step 5: Commit**
```bash
git add -A && git commit -m "feat(ios): info screen"
```

---

### Task 23: Gesamttest + Release-Vorbereitung

**Step 1: Alle Tests**
```bash
(cd ../../ausstellungsradar-data/pipeline && npm test && npm run typecheck)
(cd RadarKit && swift test)
```
Expected: alles grün

**Step 2: Echte Daten prüfen**
- `Config.feedURL` zeigt auf die echte Pages-URL.
- `scripts/update-seed.sh` ausführen.
- App neu installieren (vorher im Simulator löschen).

**Step 3: Offline prüfen**
- Simulator → Netzwerk aus (macOS-WLAN aus oder Network Link Conditioner „100% Loss“). Die App startet trotzdem mit Daten, die Hinweiszeile „Aktualisierung fehlgeschlagen …“ erscheint, und schon geladene Bilder sind sichtbar.
- Netzwerk wieder an und die App in den Vordergrund holen: Der Hinweis verschwindet.

**Step 4: App-Icon.** Ein 1024×1024-Icon in `App/Assets.xcassets/AppIcon.appiconset` ablegen. Vorlage: `exhibitionApp/archiv/resources/ios/icon/` bzw. `archiv/resources/icon.psd`. `ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon` in `project.yml` ergänzen und `xcodegen generate` ausführen.

**Step 5: Commit**
```bash
git add -A && git commit -m "chore: release prep 2.0.0"
```

**Step 6 (Nutzer): Auf den bestehenden App-Store-Eintrag hochladen**
- In Xcode als Mitglied von Team `SBF286BH4M` anmelden. Product → Archive → Distribute App → App Store Connect.
- In App Store Connect beim bestehenden Eintrag eine neue Version **2.0.0** anlegen und den Build zuordnen.
- Folgendes aktualisieren: Screenshots (aktuelle iPhone-Größen), Beschreibung, Support- und Datenschutz-URL sowie die **App-Datenschutzangaben** („Keine Daten erfasst“ trifft zu: kein Login, keine Analyse, der Standort bleibt auf dem Gerät).
- Prüfen, wo die App verfügbar ist (Preise und Verfügbarkeit → Deutschland). Danach zur Prüfung einreichen.

---

## Bewusst nicht enthalten (YAGNI)

- Login, Bearbeiten durch Nutzer, Clearing
- Push-Nachrichten
- Weitere Datenquellen neben kultur-frankfurt.de. Später möglich: weitere Scraper liefern ebenfalls `Omit<Exhibition,'firstSeen'>`.
- Kacheln für eine Offline-Karte. MapKit cached selbst, und ohne Netz bleiben Liste und Detailseite voll nutzbar.
- Android. Das JSON-Format ist so gewählt, dass eine spätere Android-App es unverändert nutzen kann.
