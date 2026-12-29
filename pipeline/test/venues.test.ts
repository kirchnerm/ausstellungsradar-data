import { describe, it, expect } from 'vitest';
import { distanceMeters, resolveVenue, mergeVenue, venueId, venueKey } from '../src/venues';
import { CategoryIndex } from '../src/classify';

const index = new CategoryIndex([{ url: 'https://www.staedelmuseum.de/', name: 'Städel Museum', type: 'M' }]);

describe('resolveVenue', () => {
  it('builds a venue from the address block', () => {
    const { venue, warnings } = resolveVenue({
      address: { name: 'Städel Museum', street: 'Schaumainkai 63', zip: '60596', city: 'Frankfurt am Main', website: 'https://staedelmuseum.de' },
      titleVenueName: 'Städel',
      index,
      overrides: {},
    });
    expect(venue).toMatchObject({ id: 'stadel-museum', name: 'Städel Museum', type: 'M', zip: '60596' });
    expect(warnings).toEqual([]);
  });

  it('falls back to the title venue name and warns when type unknown', () => {
    const { venue, warnings } = resolveVenue({ titleVenueName: 'Zentralbibliothek', index, overrides: {} });
    expect(venue).toMatchObject({ id: 'zentralbibliothek', type: 'A' });
    expect(warnings[0]).toContain('Typ unbekannt');
  });

  it('applies overrides and aliases', () => {
    const { venue, warnings } = resolveVenue({
      titleVenueName: 'Ausstellungsraum Becker',
      index,
      overrides: {
        aliases: { 'ausstellungsraum-becker': 'becker' },
        venues: { becker: { name: 'Ausstellungsraum Becker', type: 'A', lat: 50.1, lng: 8.7 } },
      },
    });
    expect(venue).toMatchObject({ id: 'becker', type: 'A', lat: 50.1, lng: 8.7 });
    expect(warnings).toEqual([]);
  });
});

describe('mergeVenue', () => {
  it('keeps existing values and fills gaps', () => {
    expect(mergeVenue({ id: 'x', name: 'X', type: 'G' }, { id: 'x', name: 'X 2', type: 'G', street: 'S 1' }))
      .toEqual({ id: 'x', name: 'X', type: 'G', street: 'S 1' });
  });
});

describe('venueId', () => {
  const known = new Set(['jacky-strenz-galerie', 'schierke-seinecke', 'die-galerie', 'museum-mmk', 'tower-mmk']);

  it('prefers aliases, then the plain slug', () => {
    expect(venueId('MGGU – Museum Giersch', { aliases: { 'mggu-museum-giersch': 'museum-giersch' } }, known)).toBe('museum-giersch');
    expect(venueId('DIE GALERIE', {}, known)).toBe('die-galerie');
    expect(venueId('Jacky Strenz', {})).toBe('jacky-strenz');
  });

  it('finds a known venue that differs only by "Galerie", "GmbH" or "e. V."', () => {
    expect(venueKey('bernhard-knaus-fine-art-gmbh')).toBe('bernhard-knaus-fine-art');
    expect(venueKey('basis-e-v')).toBe('basis');
    expect(venueId('Jacky Strenz', {}, known)).toBe('jacky-strenz-galerie');
    expect(venueId('Galerie Schierke Seinecke', {}, known)).toBe('schierke-seinecke');
  });

  it('keeps the slug when nothing or more than one venue matches', () => {
    expect(venueId('Galerie Maurer', {}, known)).toBe('galerie-maurer');
    expect(venueId('ZOLLAMT MMK', {}, known)).toBe('zollamt-mmk');
    expect(venueId('Galerie', {}, known)).toBe('galerie');
    expect(venueId('X', {}, new Set(['galerie-x', 'x-gmbh']))).toBe('x');
  });
});

describe('resolveVenue with several sources', () => {
  it('uses the default type without a warning', () => {
    const { venue, warnings } = resolveVenue({ titleVenueName: 'Galerie Maurer', address: { name: 'Bode', street: 'Gutleutstraße 16' }, index, overrides: {}, defaultType: 'M' });
    expect(venue).toMatchObject({ id: 'bode', type: 'M', street: 'Gutleutstraße 16' });
    expect(warnings).toEqual([]);
  });

  it('applies overrides of the known venue', () => {
    const { venue } = resolveVenue({
      titleVenueName: 'Jacky Strenz', index, defaultType: 'G', known: new Set(['jacky-strenz-galerie']),
      overrides: { venues: { 'jacky-strenz-galerie': { type: 'A', hours: 'We-Fr 14:00-18:00' } } },
    });
    expect(venue).toEqual({ id: 'jacky-strenz-galerie', name: 'Jacky Strenz', type: 'A' });
  });
});

describe('distanceMeters', () => {
  it('measures the distance, undefined without coordinates', () => {
    const a = { id: 'a', name: 'A', type: 'G' as const, lat: 50.1109, lng: 8.6821 };
    expect(distanceMeters(a, { ...a, lat: 50.1118 })).toBeCloseTo(100, -1);
    expect(distanceMeters(a, { id: 'b', name: 'B', type: 'G' })).toBeUndefined();
    expect(distanceMeters(a, undefined)).toBeUndefined();
  });
});
