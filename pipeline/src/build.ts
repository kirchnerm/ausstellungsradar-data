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
