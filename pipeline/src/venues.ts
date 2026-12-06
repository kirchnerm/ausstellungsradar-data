import { classify, type CategoryIndex } from './classify';
import { slug } from './text';
import type { Address, LatLng, Overrides, Venue, VenueCache } from './types';

const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export function resolveVenue(input: {
  address?: Address;
  titleVenueName: string;
  index: CategoryIndex;
  overrides: Overrides;
}): { venue: Venue; warnings: string[] } {
  const a = input.address;
  const name = a?.name ?? input.titleVenueName;
  const rawId = slug(name);
  const id = input.overrides.aliases?.[rawId] ?? rawId;
  const { osm: _osm, hours: _hours, ...ov } = input.overrides.venues?.[id] ?? {};
  const type = ov.type ?? classify(name, a?.website, input.index);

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

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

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
