import * as cheerio from 'cheerio';
import { parseDateRange } from './dates';
import { clean } from './text';
import type { Address } from './types';

export const MU_BASE = 'https://www.museumsufer.de';
export const MU_LIST_PAGES = [
  `${MU_BASE}/de/ausstellungen-und-veranstaltungen/aktuelle-ausstellungen/`,
  `${MU_BASE}/de/ausstellungen-und-veranstaltungen/vorschau-ausstellungen/`,
];
const DETAIL_PATH = /^\/de\/ausstellungen-und-veranstaltungen\/ausstellungen\/([^/]+)\/?$/;

export interface MuListItem { slug: string; detailUrl: string }

export interface MuDetail {
  title: string;
  start: string;
  end: string;
  paragraphs: string[];
  address?: Address;
  imageUrl?: string;
  imageCredit?: string;
  /** Öffnungszeiten im OSM-Format; fehlt, wenn die Angabe nicht eindeutig lesbar ist. */
  hours?: string;
}

/** Ausstellungen einer Übersichtsseite (laufende oder Vorschau). */
export function parseMuList(html: string, pageUrl: string): MuListItem[] {
  const $ = cheerio.load(html);
  const items = new Map<string, MuListItem>();
  $('a[href]').each((_, a) => {
    if ($(a).find('.teaserBox').length === 0) return;
    const url = new URL($(a).attr('href') ?? '', pageUrl);
    const slug = url.pathname.match(DETAIL_PATH)?.[1];
    if (slug && !items.has(slug)) items.set(slug, { slug, detailUrl: url.href });
  });
  return [...items.values()];
}

const BR = ' @@BR@@ ';

function parseAddress($: cheerio.CheerioAPI): Address | undefined {
  const box = $('address').first();
  if (box.length === 0) return undefined;
  const phone = clean(box.find('a[href^="tel:"]').first().text()) || undefined;
  const website = box.find('a.externelLink').map((_, a) => $(a).attr('href')?.trim()).get()
    .find((h) => /^https?:/.test(h) && !/google\.[a-z]+\/maps/.test(h));

  const copy = box.clone();
  copy.find('a, .muMarker, .weekDay, .hour').remove();
  copy.find('br').replaceWith(BR);
  const lines = copy.text().split(BR.trim()).map(clean).filter(Boolean);
  const zipAt = lines.findIndex((l, i) => i > 0 && /^\d{5}\s+\S/.test(l));
  if (zipAt < 1) return undefined;
  const between = lines.slice(1, zipAt);
  const street = (between.find((l) => /\d/.test(l)) ?? between[0])?.split(' / ')[0];
  const city = lines[zipAt].slice(6).trim();
  return {
    name: lines[0],
    street,
    zip: lines[zipAt].slice(0, 5),
    city: city === 'Frankfurt' ? 'Frankfurt am Main' : city,
    phone,
    website,
  };
}

const DAY: Record<string, string> = { MO: 'Mo', DI: 'Tu', MI: 'We', DO: 'Th', FR: 'Fr', SA: 'Sa', SO: 'Su' };
const ORDER = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const TIME = /^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?\s*Uhr$/;
const hhmm = (h: string, m?: string) => `${h.padStart(2, '0')}:${m ?? '00'}`;

/**
 * Zeilen wie ["DI-SO", "11-18 Uhr"], ["DO", "11-21 Uhr"] → "Tu-Su 11:00-18:00; Th 11:00-21:00".
 * Eine spätere Zeile darf einen Tag nur verlängern (Abendöffnung). Alles andere – Zusätze wie „(Neubau)“,
 * zwei Häuser mit eigenen Zeiten – gilt als nicht eindeutig: dann lieber keine Zeit als eine falsche.
 */
export function muHours(rows: [string, string][]): string | undefined {
  const set = new Map<number, [string, string]>();
  const rules: string[] = [];
  for (const [dayText, timeText] of rows) {
    const t = TIME.exec(clean(timeText).replace(/[–—]/g, '-'));
    if (!t) return undefined;
    const span: [string, string] = [hhmm(t[1], t[2]), hhmm(t[3], t[4])];
    const sel: string[] = [];
    const indices: number[] = [];
    for (const part of clean(dayText).toUpperCase().replace(/[–—]/g, '-').replace(/\s+UND\s+/g, ',').split(',').map((s) => s.trim())) {
      if (/^FEIERTAGE?N?$/.test(part)) { sel.push('PH'); continue; }
      const [a, b, more] = part.split('-').map((s) => DAY[s.trim()]);
      if (!a || more !== undefined || (part.includes('-') && !b)) return undefined;
      sel.push(b ? `${a}-${b}` : a);
      for (let k = ORDER.indexOf(a); ; k = (k + 1) % 7) { indices.push(k); if (!b || k === ORDER.indexOf(b)) break; }
    }
    if (indices.length === 0) return undefined;
    for (const k of indices) {
      const prev = set.get(k);
      if (prev && !(span[0] <= prev[0] && span[1] >= prev[1])) return undefined;
      set.set(k, span);
    }
    rules.push(`${sel.join(',')} ${span[0]}-${span[1]}`);
  }
  return rules.length > 0 ? rules.join('; ') : undefined;
}

/** Detailseite einer Ausstellung; null, wenn Titel oder Zeitraum fehlen (z. B. Dauerausstellung). */
export function parseMuDetail(html: string, pageUrl: string): MuDetail | null {
  const $ = cheerio.load(html);
  const head = $('.bildArtikelTextContainer').first();
  const title = clean(head.find('h1').first().text());
  const range = parseDateRange(clean(head.find('.teaserText').text()));
  if (!title || !range) return null;

  const paragraphs = $('#pageContent .textPanel').find('p, li')
    .map((_, p) => clean($(p).text())).get().filter((t) => t.length > 0);

  const img = $('.imageContainer').first();
  const src = img.find('a[data-toggle="lightbox"]').attr('href') ?? img.find('img').attr('src');
  const rows = $('address .weekDay').map((_, d) => [[$(d).text(), $(d).next('.hour').text()] as [string, string]]).get();

  return {
    title,
    ...range,
    paragraphs,
    address: parseAddress($),
    imageUrl: src ? new URL(src, pageUrl).href : undefined,
    imageCredit: clean(img.find('.imgDesc').text()) || undefined,
    hours: muHours(rows),
  };
}
