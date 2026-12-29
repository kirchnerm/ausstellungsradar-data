// Weiche Trennzeichen und unsichtbare Breite-null-Zeichen entfernen, Leerraum zusammenfassen.
export const clean = (s: string): string =>
  s.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();

export const normName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const slug = (s: string): string => normName(s).replace(/ /g, '-');

/** Kurztext aus dem ersten Absatz, an einer Wortgrenze gekürzt. */
export function teaserFrom(paragraphs: string[], max = 250): string {
  const first = paragraphs[0] ?? '';
  if (first.length <= max) return first;
  const cut = first.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)).replace(/[\s,;:–-]+$/, '') + ' …';
}
