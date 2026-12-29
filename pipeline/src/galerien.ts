import * as cheerio from 'cheerio';
import { berlinDay } from './dates';
import { clean, normName } from './text';
import type { Address } from './types';

// Kalender der Frankfurter Galerien (frankfurtexperience.art, Squarespace): die Liste gibt es auch als JSON.
export const GF_BASE = 'https://www.frankfurtexperience.art';
export const GF_FEED = `${GF_BASE}/kalender?format=json`;

export interface GfItem {
  id: string;
  title: string;
  start: string;
  end: string;
  address: Address;
  paragraphs: string[];
  imageUrl?: string;
  sourceUrl: string;
}

interface RawEvent {
  id?: string;
  title?: string;
  body?: string;
  fullUrl?: string;
  assetUrl?: string;
  startDate?: number;
  endDate?: number;
  location?: { addressTitle?: string; addressLine1?: string; addressLine2?: string };
}

const plain = (html: string): string => clean(cheerio.load(`<div>${html}</div>`).text());

const STARTS_WITH_DATE = /^\d{1,2}\.\s*(?:\d{1,2}\.|[A-Za-zÄÖÜäöü]{3,})/;
const CONTACT = /(?:E-Mail|Telefon|Tel\.)\s*:|^Kontakt\b/i;
const POSTAL = /\b\d{5}\s+[A-ZÄÖÜ]/;
const GENERIC_TITLE = /^(group (show|exhibition)|gruppenausstellung)$/i;

/** „123 Grüneburgweg“ → „Grüneburgweg 123“ (der Kalender nennt die Hausnummer oft zuerst). */
const street = (line: string): string => line.replace(/^(\d+(?:\s?[A-Za-z])?(?:\s?-\s?\d+)?)\s+(\D.*)$/, '$2 $1');

function address(loc: NonNullable<RawEvent['location']>): Address {
  const parts = plain(loc.addressLine2 ?? '').split(',').map((s) => s.trim());
  return {
    name: plain(loc.addressTitle ?? ''),
    street: loc.addressLine1 ? street(plain(loc.addressLine1)) : undefined,
    zip: parts.find((p) => /^\d{5}$/.test(p)),
    city: parts[0] && !/^\d/.test(parts[0]) ? parts[0] : undefined,
  };
}

/**
 * Der Text beginnt meist mit „Ausstellungstitel“ und „Zeitraum · Künstler · Galerie“, endet mit Anschrift und Kontakt.
 * Zurück kommen der Ausstellungstitel (falls genannt) und die Absätze dazwischen.
 */
function body(html: string): { showTitle?: string; paragraphs: string[] } {
  const $ = cheerio.load(`<div>${html}</div>`);
  $('br').replaceWith(' ');
  const all = $('p, h1, h2, h3, h4').map((_, p) => clean($(p).text())).get().filter(Boolean);
  const head = all.slice(0, 2).findIndex((p) => STARTS_WITH_DATE.test(p));
  const showTitle = head === 1 && all[0].length <= 80 ? all[0] : undefined;
  const paragraphs = all.slice(head + 1)
    .filter((p) => !/^(DE|EN)$/.test(p) && !CONTACT.test(p) && !(p.length <= 200 && POSTAL.test(p)));
  return { showTitle, paragraphs };
}

/** Der Kalender führt als Titel meist nur die Künstler; der Ausstellungstitel steht im Text. */
function title(artists: string, showTitle?: string): string {
  if (!showTitle) return artists;
  const a = normName(artists), s = normName(showTitle);
  if (a.includes(s)) return artists;
  if (s.includes(a) || GENERIC_TITLE.test(artists) || artists.length > 60) return showTitle;
  return `${artists} – ${showTitle}`;
}

/** Laufende und kommende Ausstellungen aus dem Kalender-JSON. */
export function parseGalerien(json: unknown): GfItem[] {
  const upcoming = (json as { upcoming?: RawEvent[] } | null)?.upcoming;
  if (!Array.isArray(upcoming)) throw new Error('Galerien-Kalender: Feld "upcoming" fehlt – Format geändert?');
  const items: GfItem[] = [];
  for (const e of upcoming) {
    const artists = plain(e.title ?? '').replace(/\s*\(Kopie\)$/i, '');
    if (!e.id || !artists || typeof e.startDate !== 'number' || typeof e.endDate !== 'number' || !e.location?.addressTitle) continue;
    const text = body(e.body ?? '');
    items.push({
      id: e.id,
      title: title(artists, text.showTitle),
      start: berlinDay(e.startDate),
      end: berlinDay(e.endDate),
      address: address(e.location),
      paragraphs: text.paragraphs,
      imageUrl: e.assetUrl ? `${e.assetUrl}?format=1500w` : undefined,
      sourceUrl: new URL(e.fullUrl ?? '/kalender', GF_BASE).href,
    });
  }
  return items;
}
