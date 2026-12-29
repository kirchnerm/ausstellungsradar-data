import { daysBetween } from './dates';
import type { Fetch } from './http';
import type { HoursCache, Overrides, Venue, Week } from './types';

// Öffnungszeiten im OSM-Format (opening_hours) → feste Wochentabelle, Montag zuerst.
// Unterstützt wird die übliche Teilmenge: Wochentage und -bereiche, Zeitspannen, „off“/„closed“.
// Feiertags- und Datumsausnahmen (PH, „Dec 24 off“) werden übergangen – die Apps weisen darauf hin.
// Alles andere (Kommentare, „sunrise“, Monatsregeln mit Zeiten …) gilt als unbekannt: lieber keine Zeit als eine falsche.

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const D = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)';
const T = '\\d{1,2}:\\d{2}\\s*-\\s*\\d{1,2}:\\d{2}\\+?';
const RULE = new RegExp(`(${D}(?:\\s*-\\s*${D})?(?:\\s*,\\s*${D}(?:\\s*-\\s*${D})?)*)\\s*(${T}(?:\\s*,\\s*${T})*|off|closed)`, 'g');
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
const DATE_EXCEPTION = new RegExp(`${MONTH}\\s+\\d{1,2}(?:\\s*-\\s*(?:${MONTH}\\s+)?\\d{1,2})?\\s+(?:off|closed)`, 'g');
const TIMES_ONLY = new RegExp(`^\\s*(${T}(?:\\s*,\\s*${T})*)\\s*$`);

const pad = (t: string) => t.trim().replace(/^(\d):/, '0$1:');

function spans(times: string): [string, string][] {
  return times.split(',').map((s) => {
    const [a, b] = s.replace('+', '').split('-').map(pad);
    return [a, b] as [string, string];
  });
}

function days(sel: string): number[] {
  const out: number[] = [];
  for (const part of sel.split(',').map((s) => s.trim())) {
    const [a, b] = part.split('-').map((s) => s.trim());
    if (a === 'PH') continue;
    const i = DAYS.indexOf(a);
    if (!b) { out.push(i); continue; }
    const j = DAYS.indexOf(b);
    if (j < 0) continue;
    for (let k = i; ; k = (k + 1) % 7) { out.push(k); if (k === j) break; }
  }
  return out;
}

export function parseOpeningHours(raw: string): Week | null {
  const s = raw.replace(/[–—]/g, '-').trim();
  if (!s || s.includes('"')) return null;
  const only = TIMES_ONLY.exec(s);
  if (only) return Array.from({ length: 7 }, () => spans(only[1]));

  const week: Week = Array.from({ length: 7 }, () => []);
  let any = false;
  let rest = s.replace(DATE_EXCEPTION, ' ');
  rest = rest.replace(RULE, (_, sel: string, what: string) => {
    const open = what === 'off' || what === 'closed' ? [] : spans(what);
    for (const d of days(sel)) { week[d] = open; any = true; }
    return ' ';
  });
  if (rest.replace(/[;,\s]/g, '') !== '' || !any) return null;
  for (const day of week) {
    for (const [a, b] of day) if (!/^\d\d:\d\d$/.test(a) || !/^\d\d:\d\d$/.test(b) || a >= b) return null;
  }
  return week;
}

/** Holt opening_hours für die OSM-Objekte (z. B. "node/144346893"), die älter als `maxAgeDays` sind. */
export async function refreshOsmHours(ids: string[], cache: HoursCache, fetchFn: Fetch, today: string, maxAgeDays = 7): Promise<string[]> {
  const stale = ids.filter((id) => !cache[id] || daysBetween(cache[id].fetched, today) >= maxAgeDays);
  if (stale.length === 0) return [];
  const byType: Record<string, string[]> = {};
  for (const id of stale) {
    const [type, num] = id.split('/');
    if (!['node', 'way', 'relation'].includes(type) || !/^\d+$/.test(num ?? '')) return [`Ungültige OSM-ID "${id}" in data/overrides.json.`];
    (byType[type] ??= []).push(num);
  }
  const q = `[out:json][timeout:30];(${Object.entries(byType).map(([t, n]) => `${t}(id:${n.join(',')});`).join('')});out tags;`;
  try {
    const res = await fetchFn('https://overpass-api.de/api/interpreter?' + new URLSearchParams({ data: q }));
    const els = ((await res.json()) as { elements: { type: string; id: number; tags?: Record<string, string> }[] }).elements;
    const found = new Map(els.map((e) => [`${e.type}/${e.id}`, e.tags?.opening_hours]));
    const warnings: string[] = [];
    for (const id of stale) {
      const oh = found.get(id);
      cache[id] = { fetched: today, ...(oh ? { opening_hours: oh } : {}) };
      if (!oh) warnings.push(`OSM-Objekt ${id} hat keine Öffnungszeiten (mehr).`);
    }
    return warnings;
  } catch (e) {
    return [`Öffnungszeiten von OpenStreetMap nicht abrufbar (${e}) – nutze den Cache.`];
  }
}

/** Trägt die Öffnungszeiten in die Orte ein: overrides (`hours` vor `osm`), sonst die Angabe der Quelle. */
export function addHours(venues: Record<string, Venue>, overrides: Overrides, cache: HoursCache, fromSource: Record<string, string> = {}): string[] {
  const warnings: string[] = [];
  for (const v of Object.values(venues)) {
    const ov = overrides.venues?.[v.id];
    const raw = ov?.hours ?? (ov?.osm ? cache[ov.osm]?.opening_hours : undefined) ?? fromSource[v.id];
    if (!raw) continue;
    const week = parseOpeningHours(raw);
    if (week) v.hours = week;
    else warnings.push(`Öffnungszeiten für "${v.name}" (${v.id}) nicht lesbar: ${raw}`);
  }
  return warnings;
}
