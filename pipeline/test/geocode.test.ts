import { describe, it, expect } from 'vitest';
import { geocode } from '../src/geocode';
import { addCoordinates } from '../src/venues';
import type { Venue, VenueCache } from '../src/types';

describe('geocode', () => {
  it('queries nominatim and parses the first hit', async () => {
    let seen = '';
    const r = await geocode('Markt 44, 60311 Frankfurt am Main', async (url) => {
      seen = url;
      return new Response(JSON.stringify([{ lat: '50.1107', lon: '8.6839' }]));
    });
    expect(seen).toContain('nominatim.openstreetmap.org/search');
    expect(seen).toContain('countrycodes=de');
    expect(r).toEqual({ lat: 50.1107, lng: 8.6839 });
  });
  it('returns null when nothing found', async () => {
    expect(await geocode('x', async () => new Response('[]'))).toBeNull();
  });
});

describe('addCoordinates', () => {
  it('uses cache, geocodes new venues once and records failures', async () => {
    const venues: Record<string, Venue> = {
      cached: { id: 'cached', name: 'C', type: 'M', street: 'A 1', zip: '60311' },
      fresh: { id: 'fresh', name: 'F', type: 'G', street: 'Schaumainkai (Museumsufer) 63', zip: '60596', city: 'Frankfurt am Main' },
      noaddr: { id: 'noaddr', name: 'N', type: 'A' },
      fixed: { id: 'fixed', name: 'X', type: 'A', lat: 1, lng: 2 },
    };
    const cache: VenueCache = { cached: { lat: 50, lng: 8 } };
    const queries: string[] = [];
    const warnings = await addCoordinates(venues, cache, async (q) => { queries.push(q); return { lat: 50.1, lng: 8.6 }; }, '2026-12-05');

    expect(queries).toEqual(['Schaumainkai 63, 60596 Frankfurt am Main']);
    expect(venues.cached).toMatchObject({ lat: 50, lng: 8 });
    expect(venues.fresh).toMatchObject({ lat: 50.1, lng: 8.6 });
    expect(cache.fresh).toEqual({ lat: 50.1, lng: 8.6 });
    expect(warnings.some((w) => w.includes('noaddr'))).toBe(true);
  });

  it('does not retry failures within 30 days', async () => {
    const venues: Record<string, Venue> = { v: { id: 'v', name: 'V', type: 'G', street: 'S 1', zip: '60311' } };
    const cache: VenueCache = { v: { failed: '2026-12-01' } };
    let calls = 0;
    await addCoordinates(venues, cache, async () => { calls++; return null; }, '2026-12-05');
    expect(calls).toBe(0);
  });
});
