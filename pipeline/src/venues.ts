import { classify, type CategoryIndex } from './classify';
import { slug } from './text';
import type { Address, LatLng, Overrides, Venue, VenueCache, VenueType } from './types';
import { daysBetween } from './dates';

const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

const GENERIC = new Set(['galerie', 'gallery', 'gmbh']);

/** Vergleichsschlüssel einer Orts-ID ohne „Galerie“, „GmbH“, „e. V.“: „jacky-strenz-galerie“ und „jacky-strenz“ sind derselbe Ort. */
export function venueKey(id: string): string {
  return id.replace(/-e-v$/, '').split('-').filter((t) => !GENERIC.has(t)).join('-');
}

/**
 * ID eines Orts: Alias aus overrides, sonst der Name als Slug. Ist der Slug unbekannt, aber genau eine bekannte ID
 * hat denselben Vergleichsschlüssel, gilt diese – so finden die Quellen trotz abweichender Schreibweise zusammen.
 */
export function venueId(name: string, overrides: Overrides, known?: ReadonlySet<string>): string {
  const rawId = slug(name);
  const alias = overrides.aliases?.[rawId];
  if (alias) return alias;
  if (!known || known.has(rawId)) return rawId;
  const key = venueKey(rawId);
  const same = key ? [...known].filter((id) => venueKey(id) === key) : [];
  return same.length === 1 ? same[0] : rawId;
}

export function resolveVenue(input: {
  address?: Address;
  titleVenueName: string;
  index: CategoryIndex;
  overrides: Overrides;
  /** Bereits bekannte Orts-IDs (overrides, Cache, Vortag, andere Quellen). */
  known?: ReadonlySet<string>;
  /** Typ, wenn weder overrides noch Rubriken ihn kennen (ohne Warnung). */
  defaultType?: VenueType;
}): { venue: Venue; warnings: string[] } {
  const a = input.address;
  const name = a?.name ?? input.titleVenueName;
  const id = venueId(name, input.overrides, input.known);
  const { osm: _osm, hours: _hours, ...ov } = input.overrides.venues?.[id] ?? {};
  const type = ov.type ?? classify(name, a?.website, input.index) ?? input.defaultType;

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

/** Luftlinie in Metern; undefined, wenn einem der Orte die Koordinaten fehlen. */
export function distanceMeters(a: Venue | undefined, b: Venue | undefined): number | undefined {
  if (a?.lat == null || a.lng == null || b?.lat == null || b.lng == null) return undefined;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
