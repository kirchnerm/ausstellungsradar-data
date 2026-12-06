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
import { addHours, refreshOsmHours } from './hours';
import { ensureImages, pruneImages } from './images';
import { berlinToday, finalizeFeed, sameContent, validateFeed } from './build';
import type { CategoryLink, Exhibition, ExhibitionImage, Feed, HoursCache, ListItem, Overrides, Venue, VenueCache } from './types';

const ROOT = resolve(import.meta.dirname, '../..');
const SITE = join(ROOT, 'site');
const FEED_FILE = join(SITE, 'exhibitions.json');
const CACHE_FILE = join(ROOT, 'data', 'venues-cache.json');
const OVERRIDES_FILE = join(ROOT, 'data', 'overrides.json');
const HOURS_FILE = join(ROOT, 'data', 'hours-cache.json');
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
  const hoursCache = await readJson<HoursCache>(HOURS_FILE, {});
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

  // 5. Öffnungszeiten (OpenStreetMap, wöchentlich aufgefrischt; manuelle in overrides.json gehen vor)
  const osmIds = [...new Set(Object.values(overrides.venues ?? {}).flatMap((o) => (o.osm && !o.hours ? [o.osm] : [])))];
  (await refreshOsmHours(osmIds, hoursCache, osm, today)).forEach(warn);
  addHours(venues, overrides, hoursCache).forEach(warn);

  // 6. Feed bauen, prüfen, schreiben
  const feed = finalizeFeed({ exhibitions, venues, previous, today, now });
  const errors = validateFeed(feed, previous);
  if (errors.length > 0) {
    errors.forEach((e) => console.log(`::error::${e}`));
    process.exit(1);
  }
  const sortedCache = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(CACHE_FILE, JSON.stringify(sortedCache, null, 2) + '\n');
  const sortedHours = Object.fromEntries(Object.entries(hoursCache).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(HOURS_FILE, JSON.stringify(sortedHours, null, 2) + '\n');
  if (previous && sameContent(previous, feed)) {
    console.log('Keine inhaltlichen Änderungen.');
  } else {
    await writeFile(FEED_FILE, JSON.stringify(feed, null, 2) + '\n');
  }
  const removed = await pruneImages(SITE, keepImages);
  console.log(`Fertig: ${feed.exhibitions.length} Ausstellungen, ${Object.keys(feed.venues).length} Orte, ${removed} alte Bilder entfernt.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
