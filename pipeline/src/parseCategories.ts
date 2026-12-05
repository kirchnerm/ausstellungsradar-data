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
