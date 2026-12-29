import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createPoliteFetcher, type BaseFetch } from './http';
import { createBrowserFetch } from './browser';
import { CATEGORY_PAGES, parseCategoryLinks } from './parseCategories';
import { CategoryIndex } from './classify';
import { addCoordinates, distanceMeters } from './venues';
import { geocode } from './geocode';
import { addHours, refreshOsmHours } from './hours';
import { ensureImages, pruneImages } from './images';
import { dedupe } from './dedupe';
import { collect, scrapeGalerien, scrapeKulturFrankfurt, scrapeMuseumsufer, type Source } from './sources';
import { berlinToday, finalizeFeed, sameContent, validateFeed } from './build';
import type { CategoryLink, Exhibition, Feed, HoursCache, Overrides, VenueCache } from './types';

const ROOT = resolve(import.meta.dirname, '../..');
const SITE = join(ROOT, 'site');
const FEED_FILE = join(SITE, 'exhibitions.json');
const CACHE_FILE = join(ROOT, 'data', 'venues-cache.json');
const OVERRIDES_FILE = join(ROOT, 'data', 'overrides.json');
const HOURS_FILE = join(ROOT, 'data', 'hours-cache.json');

// Reihenfolge = Rangfolge: Steht eine Ausstellung in mehreren Quellen, kommt der Inhalt aus der ersten.
const SOURCES: Source[] = [
  { id: 'kf', name: 'kultur-frankfurt.de', scrape: scrapeKulturFrankfurt },
  { id: 'mu', name: 'museumsufer.de', scrape: scrapeMuseumsufer },
  { id: 'gf', name: 'frankfurtexperience.art', scrape: scrapeGalerien },
];
/** Zwei Orts-IDs näher als so viele Meter können derselbe Ort sein. */
const SAME_PLACE_METERS = 150;
/** Hosts hinter Cloudflare-Prüfung, die mit RADAR_BROWSER=1 über Chromium geladen werden. */
const BROWSER_HOSTS = ['kultur-frankfurt.de', 'museumsufer.de'];

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(file, 'utf8')) as T; } catch { return fallback; }
}
const log = (m: string) => console.log(m);
const warn = (m: string) => console.log(`::warning::${m}`);

async function main() {
  const browser = process.env.RADAR_BROWSER ? await createBrowserFetch(BROWSER_HOSTS) : null;
  try {
    await run(browser?.fetch ?? fetch);
  } finally {
    await browser?.close();
  }
}

async function run(baseFetch: BaseFetch) {
  const now = new Date();
  const today = berlinToday(now);
  const previous = await readJson<Feed | null>(FEED_FILE, null);
  const cache = await readJson<VenueCache>(CACHE_FILE, {});
  const overrides = await readJson<Overrides>(OVERRIDES_FILE, {});
  const hoursCache = await readJson<HoursCache>(HOURS_FILE, {});
  const osm = createPoliteFetcher(1100);

  // 1. Rubriken von kultur-frankfurt.de → Typ-Index (Museum, Galerie, Kunstraum) für alle Quellen
  let index: CategoryIndex | null = null;
  try {
    const links: CategoryLink[] = [];
    const kf = createPoliteFetcher(1000, baseFetch);
    for (const c of CATEGORY_PAGES) links.push(...parseCategoryLinks(await (await kf(c.url)).text(), c.type));
    index = new CategoryIndex(links);
    log(`Rubriken: ${links.length} verlinkte Orte`);
  } catch (e) {
    warn(`Rubriken von kultur-frankfurt.de nicht abrufbar (${e}).`);
  }

  // 2. Quellen abfragen
  const known = new Set([...Object.keys(overrides.venues ?? {}), ...Object.keys(cache), ...Object.keys(previous?.venues ?? {})]);
  const { candidates, venues, hours: sourceHours } = await collect(SOURCES, previous,
    () => ({ today, fetch: createPoliteFetcher(1000, baseFetch), overrides, index, known, log, warn }));

  // 3. Koordinaten
  (await addCoordinates(venues, cache, (q) => geocode(q, osm), today)).forEach(warn);

  // 4. Dubletten zwischen den Quellen zusammenführen
  const near = (a: string, b: string) => (distanceMeters(venues[a], venues[b]) ?? Infinity) <= SAME_PLACE_METERS;
  const merged = dedupe(candidates, { priority: SOURCES.map((s) => s.id), previousIds: new Set(previous?.exhibitions.map((e) => e.id)), near });
  merged.warnings.forEach(warn);
  log(`Abgleich: ${candidates.length} Einträge aus ${SOURCES.length} Quellen → ${merged.exhibitions.length} Ausstellungen`);

  // 5. Bilder
  await mkdir(join(SITE, 'images'), { recursive: true });
  const images = createPoliteFetcher(1000, baseFetch);
  const keepImages = new Set<string>();
  const exhibitions: Omit<Exhibition, 'firstSeen'>[] = [];
  for (const { source: _source, imageSrc, image: ready, id, title, start, end, venueId, teaser, paragraphs, sourceUrl } of merged.exhibitions) {
    let image = ready;
    if (!image && imageSrc) {
      try {
        image = { ...(await ensureImages(id, imageSrc, SITE, images)), credit: imageSrc.credit };
      } catch (e) {
        warn(`Bild für ${id} fehlgeschlagen (${imageSrc.url}): ${e}`);
      }
    }
    if (image) { keepImages.add(image.thumb); keepImages.add(image.full); }
    exhibitions.push({ id, title, start, end, venueId, teaser, paragraphs, image, sourceUrl });
  }

  // 6. Öffnungszeiten: manuelle aus overrides.json, sonst OpenStreetMap (wöchentlich aufgefrischt), sonst die Angabe der Quelle
  const osmIds = [...new Set(Object.values(overrides.venues ?? {}).flatMap((o) => (o.osm && !o.hours ? [o.osm] : [])))];
  (await refreshOsmHours(osmIds, hoursCache, osm, today)).forEach(warn);
  addHours(venues, overrides, hoursCache, sourceHours).forEach(warn);

  // 7. Feed bauen, prüfen, schreiben
  const feed = finalizeFeed({ exhibitions, venues, previous, today, now });
  const errors = validateFeed(feed, previous);
  if (errors.length > 0) {
    errors.forEach((e) => console.log(`::error::${e}`));
    process.exitCode = 1;
    return;
  }
  const sortedCache = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(CACHE_FILE, JSON.stringify(sortedCache, null, 2) + '\n');
  const sortedHours = Object.fromEntries(Object.entries(hoursCache).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(HOURS_FILE, JSON.stringify(sortedHours, null, 2) + '\n');
  if (previous && sameContent(previous, feed)) {
    log('Keine inhaltlichen Änderungen.');
  } else {
    await writeFile(FEED_FILE, JSON.stringify(feed, null, 2) + '\n');
  }
  const removed = await pruneImages(SITE, keepImages);
  log(`Fertig: ${feed.exhibitions.length} Ausstellungen, ${Object.keys(feed.venues).length} Orte, ${removed} alte Bilder entfernt.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
