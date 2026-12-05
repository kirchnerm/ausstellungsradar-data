import type { Fetch } from './http';
import type { LatLng } from './types';

export async function geocode(query: string, fetchFn: Fetch): Promise<LatLng | null> {
  const url = 'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q: query, format: 'jsonv2', limit: '1', countrycodes: 'de' });
  const res = await fetchFn(url);
  const hits = (await res.json()) as { lat: string; lon: string }[];
  return hits.length > 0 ? { lat: Number(hits[0].lat), lng: Number(hits[0].lon) } : null;
}
