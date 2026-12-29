import { describe, it, expect } from 'vitest';
import { addHours, parseOpeningHours, refreshOsmHours } from '../src/hours';
import type { HoursCache, Venue } from '../src/types';

const closed: [string, string][] = [];

describe('parseOpeningHours', () => {
  it('reads day ranges and lists', () => {
    expect(parseOpeningHours('Tu,We,Fr 15:00-19:00; Sa-Su 12:00-18:00; Th 15:00-21:00')).toEqual([
      closed, [['15:00', '19:00']], [['15:00', '19:00']], [['15:00', '21:00']], [['15:00', '19:00']], [['12:00', '18:00']], [['12:00', '18:00']],
    ]);
  });
  it('later rules override earlier ones, off closes a day', () => {
    const w = parseOpeningHours('Tu,We,Fr-Su 10:00-18:00; Th 10:00-21:00; Mo off')!;
    expect(w[0]).toEqual([]);
    expect(w[3]).toEqual([['10:00', '21:00']]);
    expect(w[6]).toEqual([['10:00', '18:00']]);
  });
  it('handles comma-separated rules, PH and lunch breaks', () => {
    expect(parseOpeningHours('Mo off, We 10:00-20:00, Tu,Th-Su,PH 10:00-18:00')![2]).toEqual([['10:00', '20:00']]);
    expect(parseOpeningHours('Tu-Fr 10:00-13:00,14:00-18:00; Sa 10:00-14:00')![1]).toEqual([['10:00', '13:00'], ['14:00', '18:00']]);
    expect(parseOpeningHours('Mo off; PH,Tu-Su 11:00-19:00')![6]).toEqual([['11:00', '19:00']]);
  });
  it('skips holiday and date exceptions', () => {
    const w = parseOpeningHours('Mo-Fr 10:00-19:00; Sa 11:00-17:00; PH off; Dec 24 off; Dec 30-Dec 31 off')!;
    expect(w[0]).toEqual([['10:00', '19:00']]);
    expect(w[6]).toEqual([]);
  });
  it('accepts times without days and single-digit hours', () => {
    expect(parseOpeningHours('9:00-17:00')![4]).toEqual([['09:00', '17:00']]);
  });
  it('returns null for anything it cannot read', () => {
    expect(parseOpeningHours('"nach Terminvereinbarung"')).toBeNull();
    expect(parseOpeningHours('closed "Wegen Sanierung vorübergehender Umzug"')).toBeNull();
    expect(parseOpeningHours('sunrise-sunset')).toBeNull();
    expect(parseOpeningHours('Mo-Fr 10:00-18:00; Jan-Mar Sa 10:00-14:00')).toBeNull();
    expect(parseOpeningHours('Mo 18:00-10:00')).toBeNull();
    expect(parseOpeningHours('')).toBeNull();
  });
});

describe('refreshOsmHours', () => {
  it('fetches stale ids in one query and caches them', async () => {
    const cache: HoursCache = { 'node/1': { fetched: '2026-12-05', opening_hours: 'Mo 10:00-12:00' } };
    let url = '';
    const w = await refreshOsmHours(['node/1', 'way/2', 'node/3'], cache, async (u) => {
      url = u;
      return new Response(JSON.stringify({ elements: [{ type: 'way', id: 2, tags: { opening_hours: 'Tu-Su 11:00-18:00' } }, { type: 'node', id: 3, tags: {} }] }));
    }, '2026-12-06');
    expect(decodeURIComponent(url)).toContain('way(id:2);node(id:3);');
    expect(cache['way/2']).toEqual({ fetched: '2026-12-06', opening_hours: 'Tu-Su 11:00-18:00' });
    expect(cache['node/1'].fetched).toBe('2026-12-05');
    expect(w).toEqual(['OSM-Objekt node/3 hat keine Öffnungszeiten (mehr).']);
  });
  it('keeps the cache when Overpass fails', async () => {
    const cache: HoursCache = {};
    const w = await refreshOsmHours(['node/1'], cache, async () => { throw new Error('502'); }, '2026-12-06');
    expect(cache).toEqual({});
    expect(w[0]).toContain('nicht abrufbar');
  });
});

describe('addHours', () => {
  it('prefers manual hours over OSM and warns on unreadable ones', () => {
    const venues: Record<string, Venue> = {
      a: { id: 'a', name: 'A', type: 'M' }, b: { id: 'b', name: 'B', type: 'G' }, c: { id: 'c', name: 'C', type: 'A' }, d: { id: 'd', name: 'D', type: 'A' },
    };
    const w = addHours(venues, { venues: {
      a: { osm: 'node/1' }, b: { osm: 'node/1', hours: 'We 14:00-18:00' }, c: { hours: 'nach Vereinbarung' },
    } }, { 'node/1': { fetched: '2026-12-06', opening_hours: 'Tu-Su 11:00-18:00' } });
    expect(venues.a.hours?.[1]).toEqual([['11:00', '18:00']]);
    expect(venues.b.hours?.[1]).toEqual([]);
    expect(venues.c.hours).toBeUndefined();
    expect(venues.d.hours).toBeUndefined();
    expect(w).toHaveLength(1);
  });

  it('falls back to the hours a source provides', () => {
    const venues: Record<string, Venue> = {
      a: { id: 'a', name: 'A', type: 'M' }, b: { id: 'b', name: 'B', type: 'M' }, c: { id: 'c', name: 'C', type: 'M' },
    };
    const w = addHours(venues, { venues: { a: { hours: 'We 14:00-18:00' }, c: { osm: 'node/9' } } }, {}, { a: 'Tu-Su 10:00-18:00', b: 'Tu-Su 10:00-18:00', c: 'Mo 09:00-17:00' });
    expect(venues.a.hours?.[1]).toEqual([]);
    expect(venues.b.hours?.[1]).toEqual([['10:00', '18:00']]);
    expect(venues.c.hours?.[0]).toEqual([['09:00', '17:00']]);
    expect(w).toEqual([]);
  });
});
