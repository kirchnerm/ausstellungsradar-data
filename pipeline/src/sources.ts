import { CategoryIndex } from './classify';
import type { Fetch } from './http';
import { listPageUrl, parseList } from './parseList';
import { parseTitle } from './parseTitle';
import { parseDetail } from './parseDetail';
import { MU_LIST_PAGES, parseMuDetail, parseMuList, type MuListItem } from './museumsufer';
import { GF_FEED, parseGalerien } from './galerien';
import { kfImage, urlImage } from './images';
import { teaserFrom } from './text';
import { mergeVenue, resolveVenue } from './venues';
import type { Address, Candidate, Feed, ListItem, Overrides, SourceId, SourceResult, Venue, VenueType } from './types';

export interface Source {
  id: SourceId;
  /** Name für Meldungen, z. B. die Domain. */
  name: string;
  scrape: (ctx: SourceContext) => Promise<SourceResult>;
}

export interface SourceContext {
  today: string;
  fetch: Fetch;
  overrides: Overrides;
  /** Rubriken von kultur-frankfurt.de (Museum, Galerie, Kunstraum); null, wenn nicht abrufbar. */
  index: CategoryIndex | null;
  /** Bekannte Orts-IDs; jede Quelle ergänzt ihre eigenen. */
  known: Set<string>;
  log: (m: string) => void;
  warn: (m: string) => void;
}

const MAX_PAGES = 15;

/** Sammelt die Orte einer Quelle und löst Namen in Orts-IDs auf. */
function venueBook(ctx: SourceContext, index: CategoryIndex, defaultType?: VenueType) {
  const venues: Record<string, Venue> = {};
  return {
    venues,
    add(address: Address | undefined, fallbackName: string): string {
      const { venue, warnings } = resolveVenue({ address, titleVenueName: fallbackName, index, overrides: ctx.overrides, known: ctx.known, defaultType });
      warnings.forEach(ctx.warn);
      venues[venue.id] = venues[venue.id] ? mergeVenue(venues[venue.id], venue) : venue;
      ctx.known.add(venue.id);
      return venue.id;
    },
  };
}

export async function scrapeKulturFrankfurt(ctx: SourceContext): Promise<SourceResult> {
  if (!ctx.index) throw new Error('Rubriken nicht abrufbar');
  const items = new Map<string, ListItem>();
  for (let n = 1; n <= MAX_PAGES; n++) {
    const url = listPageUrl(n);
    const fresh = parseList(await (await ctx.fetch(url)).text(), url).filter((i) => !items.has(i.sourceId));
    if (fresh.length === 0) break;
    for (const i of fresh) items.set(i.sourceId, i);
  }
  ctx.log(`kultur-frankfurt.de: ${items.size} Einträge`);

  const book = venueBook(ctx, ctx.index);
  const candidates: Candidate[] = [];
  for (const item of items.values()) {
    const parsed = parseTitle(item.rawTitle);
    if (!parsed) { ctx.log(`Übersprungen (kein Zeitraum): ${item.rawTitle}`); continue; }
    if (parsed.end < ctx.today) continue;

    const detail = parseDetail(await (await ctx.fetch(item.detailUrl)).text());
    const imageId = detail.imageId ?? item.imageId;
    candidates.push({
      source: 'kf', id: `kf-${item.sourceId}`, title: parsed.title, start: parsed.start, end: parsed.end,
      venueId: book.add(detail.address, parsed.venueName),
      teaser: item.teaser, paragraphs: detail.paragraphs, sourceUrl: item.detailUrl,
      imageSrc: imageId ? kfImage(imageId, detail.imageCredit) : undefined,
    });
  }
  return { candidates, venues: book.venues, hours: {} };
}

export async function scrapeMuseumsufer(ctx: SourceContext): Promise<SourceResult> {
  const items = new Map<string, MuListItem>();
  for (const url of MU_LIST_PAGES) {
    for (const i of parseMuList(await (await ctx.fetch(url)).text(), url)) if (!items.has(i.slug)) items.set(i.slug, i);
  }
  ctx.log(`museumsufer.de: ${items.size} Einträge`);

  const book = venueBook(ctx, ctx.index ?? new CategoryIndex([]), 'M');
  const candidates: Candidate[] = [];
  const hours: Record<string, string> = {};
  for (const item of items.values()) {
    const d = parseMuDetail(await (await ctx.fetch(item.detailUrl)).text(), item.detailUrl);
    if (!d) { ctx.log(`Übersprungen (kein Zeitraum): ${item.detailUrl}`); continue; }
    if (d.end < ctx.today) continue;
    if (!d.address || d.end < d.start) { ctx.warn(`museumsufer.de: Adresse oder Zeitraum unbrauchbar auf ${item.detailUrl}`); continue; }

    const venueId = book.add(d.address, d.address.name);
    if (d.hours) hours[venueId] ??= d.hours;
    candidates.push({
      source: 'mu', id: `mu-${item.slug}`, title: d.title, start: d.start, end: d.end, venueId,
      teaser: teaserFrom(d.paragraphs), paragraphs: d.paragraphs, sourceUrl: item.detailUrl,
      imageSrc: d.imageUrl ? urlImage(d.imageUrl, d.imageCredit) : undefined,
    });
  }
  return { candidates, venues: book.venues, hours };
}

export async function scrapeGalerien(ctx: SourceContext): Promise<SourceResult> {
  const items = parseGalerien(await (await ctx.fetch(GF_FEED)).json());
  ctx.log(`frankfurtexperience.art: ${items.length} Einträge`);

  const book = venueBook(ctx, ctx.index ?? new CategoryIndex([]), 'G');
  const candidates: Candidate[] = [];
  for (const it of items) {
    if (it.end < ctx.today) continue;
    if (it.end < it.start) { ctx.warn(`frankfurtexperience.art: Zeitraum unbrauchbar bei "${it.title}" (${it.sourceUrl})`); continue; }
    candidates.push({
      source: 'gf', id: `gf-${it.id}`, title: it.title, start: it.start, end: it.end,
      venueId: book.add(it.address, it.address.name),
      teaser: teaserFrom(it.paragraphs), paragraphs: it.paragraphs, sourceUrl: it.sourceUrl,
      imageSrc: it.imageUrl ? urlImage(it.imageUrl) : undefined,
    });
  }
  return { candidates, venues: book.venues, hours: {} };
}

/** Noch laufende Einträge einer Quelle aus dem Feed vom Vortag – Ersatz, wenn die Quelle heute ausfällt. */
export function carryOver(previous: Feed | null, source: SourceId, today: string): SourceResult {
  const venues: Record<string, Venue> = {};
  const candidates: Candidate[] = [];
  for (const { firstSeen: _firstSeen, ...e } of previous?.exhibitions ?? []) {
    const venue = previous?.venues[e.venueId];
    if (!e.id.startsWith(`${source}-`) || e.end < today || !venue) continue;
    venues[venue.id] = venue;
    candidates.push({ ...e, source });
  }
  return { candidates, venues, hours: {} };
}

/** Ab so vielen Einträgen am Vortag gilt eine leere Quelle als kaputt statt als leer. */
const EMPTY_IS_FAILURE = 3;

/**
 * Fragt die Quellen der Reihe nach ab (Reihenfolge = Rangfolge) und legt Einträge, Orte und Öffnungszeiten zusammen.
 * Fällt eine Quelle aus – Fehler oder plötzlich keine Einträge mehr –, bleiben ihre Einträge vom Vortag stehen
 * und die anderen laufen weiter. Die Warnung „Quelle … fehlgeschlagen“ wertet scripts/daily.sh aus.
 */
export async function collect(sources: Source[], previous: Feed | null, ctx: (source: Source) => SourceContext): Promise<SourceResult> {
  const all: SourceResult = { candidates: [], venues: {}, hours: {} };
  for (const source of sources) {
    const c = ctx(source);
    const yesterday = carryOver(previous, source.id, c.today);
    let result: SourceResult;
    try {
      result = await source.scrape(c);
      if (result.candidates.length === 0 && yesterday.candidates.length >= EMPTY_IS_FAILURE) throw new Error('keine Einträge gefunden – Seitenstruktur geändert?');
    } catch (e) {
      c.warn(`Quelle ${source.name} fehlgeschlagen (${e instanceof Error ? e.message : e}) – ${yesterday.candidates.length} Einträge vom Vortag übernommen.`);
      result = yesterday;
    }
    all.candidates.push(...result.candidates);
    for (const v of Object.values(result.venues)) all.venues[v.id] = all.venues[v.id] ? mergeVenue(all.venues[v.id], v) : v;
    for (const [id, raw] of Object.entries(result.hours)) all.hours[id] ??= raw;
  }
  return all;
}
